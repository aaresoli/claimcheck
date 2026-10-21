import { formatDate, formatWindow, type Coverage } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import { defaultOwnerFor, findProperty, getOwner, staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Campaign, Check, Claim, Source, SourceOf, SuggestedFix, VerdictRecord } from "@/lib/domain/schemas";
import { assessSource, type SourceAssessment } from "@/lib/scope/assess";
import { findCandidates, mandatoryFee, type Candidate, type VerifyContext } from "./candidates";
import { decide, NO_FLAGS, type DecisionFlags } from "./decision-table";
import { suggestFix } from "./fix";

export type { VerifyContext } from "./candidates";

/** Internal result before it is turned into a VerdictRecord. */
export interface Analysis {
  flags: DecisionFlags;
  /** Sources the verdict is based on, most relevant first. */
  matched: Candidate[];
  /** The source whose checks are displayed (first matched), if any. */
  focus?: Candidate;
  feeSource?: SourceOf<"fee">;
  legalSource?: Source;
  conflictValues?: string[];
  legalReason?: "requires_review" | "no_substantiation";
}

const PRICE_ROLES = new Set(["rate", "package"]);

function isPriceClaim(claim: Claim): boolean {
  return claim.value.kind === "money" && PRICE_ROLES.has(claim.value.role);
}

function validLegalRules(ctx: VerifyContext): Array<SourceOf<"legal_rule">> {
  return ctx.registry.sources.filter(
    (s): s is SourceOf<"legal_rule"> => s.claimType === "legal_rule" && assessSource(s, ctx.campaign).valid,
  );
}

/** Nights a price claim covers: explicit in the claim, else from a linked package, else one night. */
function nightsFor(claim: Claim, ctx: VerifyContext): number {
  if (claim.value.kind !== "money") return 1;
  if (claim.value.nights) return claim.value.nights;
  if (claim.value.per === "night") return 1;
  for (const id of claim.subjectRefs) {
    const s = ctx.registry.sources.find((x) => x.id === id);
    if (s?.claimType === "offer" && s.value.packagePrice) return s.value.packagePrice.nights;
  }
  return 1;
}

/** Does the email state a total price (including the mandatory fee) for this price claim? */
function statesTotal(claim: Claim, ctx: VerifyContext, feePerNight: number): boolean {
  if (claim.value.kind !== "money") return true;
  if (claim.value.qualifier === "total") return true;
  const expected = claim.value.amount + feePerNight * nightsFor(claim, ctx);
  return ctx.claims.some(
    (c) =>
      c.id !== claim.id &&
      c.value.kind === "money" &&
      PRICE_ROLES.has(c.value.role) &&
      c.value.qualifier === "total" &&
      Math.abs(c.value.amount - expected) < 0.005,
  );
}

function rankForFallback(c: Candidate): number {
  const a = c.assessment;
  return (a.inScope ? 8 : 0) + (a.stayOverlaps ? 4 : 0) + (c.relation === "match" ? 2 : 0) + (a.approved ? 1 : 0);
}

export function analyzeClaim(claim: Claim, ctx: VerifyContext): Analysis {
  const flags: DecisionFlags = { ...NO_FLAGS };

  /* Rule 1 — restricted phrases (superlatives, guarantees, comparisons) */
  if (claim.value.kind === "restricted_phrase") {
    const category = claim.value.category;
    const rules = validLegalRules(ctx).filter(
      (s) => s.value.ruleKind === "claim_restriction" && s.value.categories.includes(category),
    );
    const text = claim.text.toLowerCase();
    const substantiations = ctx.registry.sources
      .filter(
        (s) =>
          s.claimType === "legal_rule" &&
          s.value.ruleKind === "substantiation" &&
          s.value.category === category &&
          s.matchTerms.some((t) => text.includes(t.toLowerCase())),
      )
      .map((s) => ({ source: s, assessment: assessSource(s, ctx.campaign), relation: "match" as const, sourceValue: s.title }));
    const validSubst = substantiations.filter((c) => c.assessment.valid);
    const reviewRule = rules.find((r) => r.value.ruleKind === "claim_restriction" && r.value.requiresLegalReview);
    if (reviewRule) {
      flags.legalRule = true;
      const c = { source: reviewRule, assessment: assessSource(reviewRule, ctx.campaign), relation: "mismatch" as const, sourceValue: reviewRule.title };
      return { flags, matched: [c], focus: c, legalSource: reviewRule, legalReason: "requires_review" };
    }
    if (validSubst.length) {
      flags.verified = true;
      const ruleCands = rules.map((r) => ({ source: r, assessment: assessSource(r, ctx.campaign), relation: "match" as const, sourceValue: r.title }));
      return { flags, matched: [...validSubst, ...ruleCands], focus: validSubst[0] };
    }
    if (rules.length) {
      flags.legalRule = true;
      const c = { source: rules[0], assessment: assessSource(rules[0], ctx.campaign), relation: "mismatch" as const, sourceValue: rules[0].title };
      return { flags, matched: [c], focus: c, legalSource: rules[0], legalReason: "no_substantiation" };
    }
    if (substantiations.length) {
      const best = substantiations[0];
      flags.expired = best.assessment.expired;
      flags.notYetValid = best.assessment.notYetValid;
      flags.outOfScope = !best.assessment.inScope;
      flags.partialCoverage = best.assessment.partial;
      return { flags, matched: [best], focus: best };
    }
    flags.noSource = true;
    return { flags, matched: [] };
  }

  const candidates = findCandidates(claim, ctx);
  const valid = candidates.filter((c) => c.assessment.valid);
  const support = valid.filter((c) => c.relation === "match");
  const contra = valid.filter((c) => c.relation === "mismatch");

  /* Rule 2 — total price with mandatory fees */
  let feeSource: SourceOf<"fee"> | undefined;
  let legalSource: Source | undefined;
  if (isPriceClaim(claim)) {
    const fee = mandatoryFee(ctx);
    const ftc = validLegalRules(ctx).find((s) => s.value.ruleKind === "total_price_disclosure");
    if (fee && ftc && claim.value.kind === "money" && claim.value.currency === fee.value.currency) {
      feeSource = fee;
      legalSource = ftc;
      if (!statesTotal(claim, ctx, fee.value.amount)) flags.feeDisclosure = true;
    }
  }

  /* Rule 3 — approved sources disagree */
  const groups = new Map<string, Candidate[]>();
  for (const c of valid) {
    if (c.compareKey === undefined) continue;
    const g = groups.get(c.source.subjectKey) ?? [];
    g.push(c);
    groups.set(c.source.subjectKey, g);
  }
  let conflictGroup: Candidate[] | undefined;
  for (const g of groups.values()) {
    if (new Set(g.map((c) => c.compareKey)).size > 1) conflictGroup = g;
  }
  if (conflictGroup) flags.sourceConflict = true;

  /* Rules 4 and 10 */
  if (support.length) flags.verified = true;
  else if (contra.length) flags.contradictsSource = true;

  let matched: Candidate[];
  if (conflictGroup) matched = conflictGroup;
  else if (support.length) matched = support;
  else if (contra.length) matched = contra;
  else if (candidates.length) {
    /* Rules 5–8: the most relevant non-valid source explains why the claim cannot pass yet */
    const primary = [...candidates].sort((a, b) => rankForFallback(b) - rankForFallback(a))[0];
    matched = [primary];
    const a = primary.assessment;
    flags.expired = a.expired;
    flags.notYetValid = a.notYetValid;
    flags.outOfScope = !a.inScope;
    flags.partialCoverage = a.partial;
  } else {
    matched = [];
    flags.noSource = true;
  }

  return {
    flags,
    matched,
    focus: matched[0],
    feeSource,
    legalSource,
    conflictValues: conflictGroup?.map((c) => c.sourceValue),
  };
}

/* ------------------------------------------------------------------ */
/* Checks and explanations                                             */
/* ------------------------------------------------------------------ */

/** Drop a trailing period so a value can be embedded mid-sentence. */
const bare = (s: string) => s.replace(/\.+$/, "");

const COVERAGE_TEXT: Record<Coverage, string> = {
  covers: "covers the campaign dates",
  partial: "covers only part of the campaign dates",
  ended: "ended before the campaign dates",
  not_started: "starts after the campaign dates",
  unbound: "not date-bound",
};

function windowCheck(
  id: "publish_window" | "booking_window" | "stay_window",
  label: string,
  dimension: string,
  cov: Coverage,
  sourceWindow: { start: string; end: string } | undefined,
  campaignText: string,
): Check {
  const status = cov === "covers" ? "pass" : cov === "unbound" ? "na" : "fail";
  const detail = sourceWindow
    ? `Source ${formatWindow(sourceWindow)} ${COVERAGE_TEXT[cov]} (${campaignText}).`
    : `Source is not bound to ${dimension} dates.`;
  return { id, label, status, detail };
}

function buildChecks(claim: Claim, analysis: Analysis, campaign: Campaign, reg: Registry): Check[] {
  const c = analysis.focus;
  const property = findProperty(campaign.propertyId, reg);
  const checks: Check[] = [];
  if (!c) {
    checks.push({ id: "approved", label: "Approved source", status: "fail", detail: "No source in the registry mentions this claim." });
    for (const [id, label] of [
      ["property_scope", "Applies to this hotel"],
      ["region_scope", "Applies to this region"],
      ["publish_window", "Publish window covers send date"],
      ["booking_window", "Booking window covers campaign"],
      ["stay_window", "Stay window covers campaign"],
      ["value_match", "Value matches"],
    ] as const) {
      checks.push({ id, label, status: "na", detail: "No source to check against." });
    }
  } else {
    const a: SourceAssessment = c.assessment;
    const s = c.source;
    checks.push({
      id: "approved",
      label: "Approved source",
      status: a.approved ? "pass" : "fail",
      detail: `${s.id} ${s.version} is ${s.status}.`,
    });
    checks.push({
      id: "property_scope",
      label: "Applies to this hotel",
      status: a.brandInScope && a.propertyInScope ? "pass" : "fail",
      detail:
        a.brandInScope && a.propertyInScope
          ? `Applies to ${property?.name ?? campaign.propertyId}.`
          : `Scoped to ${describeScope(s, reg)}, not ${property?.name ?? campaign.propertyId}.`,
    });
    checks.push({
      id: "region_scope",
      label: "Applies to this region",
      status: a.regionInScope ? "pass" : "fail",
      detail: a.regionInScope
        ? `Valid in ${campaign.region}${s.scope.regions.length ? "" : " (all regions)"}.`
        : `Valid only in ${s.scope.regions.join(", ")}, not ${campaign.region}.`,
    });
    checks.push(windowCheck("publish_window", "Publish window covers send date", "publish", a.publish, s.publishWindow, `send ${formatDate(campaign.sendDate)}`));
    checks.push(windowCheck("booking_window", "Booking window covers campaign", "booking", a.booking, s.bookingWindow, `booking ${formatWindow(campaign.bookingWindow)}`));
    checks.push(windowCheck("stay_window", "Stay window covers campaign", "stay", a.stay, s.stayWindow, `stay ${formatWindow(campaign.stayWindow)}`));
    const isLegal = claim.value.kind === "restricted_phrase";
    checks.push({
      id: "value_match",
      label: "Value matches",
      status: isLegal ? "na" : c.relation === "match" ? "pass" : "fail",
      detail: isLegal ? "Not a value claim." : `Source says: ${bare(c.sourceValue)}.`,
    });
  }
  if (claim.value.kind === "restricted_phrase") {
    checks.push({
      id: "legal",
      label: "Legal rule for region",
      status: analysis.flags.legalRule ? "fail" : "pass",
      detail: analysis.flags.legalRule
        ? analysis.legalReason === "requires_review"
          ? `Legal review is required for ${claim.value.category} claims in ${campaign.region}.`
          : `No approved substantiation for this ${claim.value.category} claim in ${campaign.region}.`
        : "An approved substantiation covers this phrase in this region.",
    });
  }
  if (analysis.feeSource) {
    const f = analysis.feeSource.value;
    checks.push({
      id: "fee_disclosure",
      label: "Total price incl. mandatory fee shown",
      status: analysis.flags.feeDisclosure ? "fail" : "pass",
      detail: analysis.flags.feeDisclosure
        ? `No total price including the ${formatMoney(f.amount, f.currency)}/night ${f.feeName} appears in the email.`
        : `Total price including the ${formatMoney(f.amount, f.currency)}/night ${f.feeName} is stated.`,
    });
  }
  return checks;
}

function describeScope(s: Source, reg: Registry): string {
  const parts: string[] = [];
  if (s.scope.propertyIds.length) parts.push(s.scope.propertyIds.map((id) => findProperty(id, reg)?.name ?? id).join(", "));
  else if (s.scope.brandIds.length) parts.push(s.scope.brandIds.map((b) => reg.brands.find((x) => x.id === b)?.name ?? b).join(", "));
  else parts.push("all properties");
  if (s.scope.regions.length) parts.push(`(${s.scope.regions.join(", ")})`);
  return parts.join(" ");
}

function temporalProblem(a: SourceAssessment, s: Source, campaign: Campaign): string {
  const bits: string[] = [];
  const dims: Array<[Coverage, { start: string; end: string } | undefined, string, string]> = [
    [a.publish, s.publishWindow, "publish window", `send date ${formatDate(campaign.sendDate)}`],
    [a.booking, s.bookingWindow, "booking window", `booking ${formatWindow(campaign.bookingWindow)}`],
    [a.stay, s.stayWindow, "stay window", `stay ${formatWindow(campaign.stayWindow)}`],
  ];
  for (const [cov, w, name, against] of dims) {
    if (w && cov !== "covers" && cov !== "unbound") bits.push(`its ${name} (${formatWindow(w)}) ${COVERAGE_TEXT[cov]} — ${against}`);
  }
  return bits.join("; ");
}

function explain(claim: Claim, analysis: Analysis, reasonCode: VerdictRecord["reasonCode"], ctx: VerifyContext): string {
  const { campaign } = ctx;
  const reg = ctx.registry;
  const property = findProperty(campaign.propertyId, reg);
  const c = analysis.focus;
  const s = c?.source;
  const label = CLAIM_TYPE_LABEL[claim.claimType].toLowerCase();
  switch (reasonCode) {
    case "VERIFIED":
      return `Matches "${s!.title}" (${s!.version}): ${bare(c!.sourceValue)}. Approved, applies to ${property?.name}, and valid for the send, booking and stay dates.`;
    case "LEGAL_RULE": {
      const rule = analysis.legalSource;
      const summary = rule?.claimType === "legal_rule" && "summary" in rule.value ? rule.value.summary : "";
      return analysis.legalReason === "requires_review"
        ? `"${claim.text}" is restricted language in ${campaign.region}. ${summary} A person in Legal & Compliance must decide.`
        : `"${claim.text}" needs substantiation in ${campaign.region} and no approved substantiating source exists. ${summary}`;
    }
    case "FEE_DISCLOSURE": {
      const f = analysis.feeSource!.value;
      return `${property?.name} charges a mandatory ${formatMoney(f.amount, f.currency)}/night ${f.feeName}. Under the US FTC fee rule an ad that shows a price must show the total price including mandatory fees — this email shows "${claim.text}" without a total.`;
    }
    case "SOURCE_CONFLICT":
      return `Approved, current sources disagree: ${(analysis.conflictValues ?? []).join(" vs. ")}. ClaimCheck will not pick one — the owner must reconcile the sources.`;
    case "CONTRADICTS_SOURCE":
      return `The email says "${claim.text}", but the approved source "${s!.title}" says: ${bare(c!.sourceValue)}.`;
    case "EXPIRED":
      return s!.status === "retired"
        ? `"${s!.title}" was retired (${s!.provenance.kind === "SAMPLE" ? bare(s!.provenance.note) : "no longer approved"}). It can't back this claim.`
        : `"${s!.title}" is no longer valid: ${temporalProblem(c!.assessment, s!, campaign)}.`;
    case "NOT_YET_VALID":
      return s!.status === "draft"
        ? `"${s!.title}" is still a draft and not approved for use${s!.provenance.kind === "SAMPLE" ? ` (${bare(s!.provenance.note)})` : ""}.`
        : `"${s!.title}" is not valid yet: ${temporalProblem(c!.assessment, s!, campaign)}.`;
    case "OUT_OF_SCOPE":
      return `"${s!.title}" applies to ${describeScope(s!, reg)}, not ${property?.name} (${campaign.region}).`;
    case "PARTIAL_COVERAGE":
      return `"${s!.title}" covers only part of the campaign dates: ${temporalProblem(c!.assessment, s!, campaign)}.`;
    case "NO_SOURCE":
      if (claim.value.kind === "feature" && claim.value.unreviewed)
        return `Unreviewed sentence: it uses claim-like language (a price, "free/included", a superlative, a guarantee or one of "our" facilities) that ClaimCheck could not map to a known claim, so nothing here was checked against the registry. ${getOwner(defaultOwnerFor(claim.claimType, property?.operatingModel), reg).role} must confirm it or it must be removed.`;
      return `No source in the authority registry backs this ${label} claim. ClaimCheck never invents facts — ${getOwner(defaultOwnerFor(claim.claimType, property?.operatingModel), reg).role} must confirm it or it must be removed.`;
  }
}

export function verifyClaim(claim: Claim, ctx: VerifyContext): VerdictRecord {
  const analysis = analyzeClaim(claim, ctx);
  const decision = decide(analysis.flags);
  const reg = ctx.registry;

  const model = findProperty(ctx.campaign.propertyId, reg)?.operatingModel;
  let ownerId: string;
  if (decision.reasonCode === "LEGAL_RULE" || decision.reasonCode === "FEE_DISCLOSURE") {
    ownerId = analysis.legalSource?.ownerId ?? defaultOwnerFor("legal_rule", model);
  } else {
    ownerId = analysis.focus?.source.ownerId ?? defaultOwnerFor(claim.claimType, model);
  }

  const matchedSourceIds = [
    ...analysis.matched.map((m) => m.source.id),
    ...(analysis.feeSource ? [analysis.feeSource.id] : []),
    ...(analysis.legalSource && decision.reasonCode !== "VERIFIED" ? [analysis.legalSource.id] : []),
  ].filter((id, i, arr) => arr.indexOf(id) === i);

  return {
    claimId: claim.id,
    result: decision.result,
    reasonCode: decision.reasonCode,
    explanation: explain(claim, analysis, decision.reasonCode, ctx),
    matchedSourceIds,
    ownerId,
    checks: buildChecks(claim, analysis, ctx.campaign, reg),
    fix: suggestFix(claim, analysis, decision.reasonCode, ctx) satisfies SuggestedFix,
  };
}

/**
 * Verify every claim of one email. Two passes: dates are verified after the other claims, so a date
 * ("book by Dec 15") is checked against the sources matched by the claims in its own sentence.
 */
export function verifyClaims(claims: Claim[], campaign: Campaign, registry: Registry = staticRegistry): VerdictRecord[] {
  const ctx: VerifyContext = { campaign, registry, claims };
  const out = new Map<string, VerdictRecord>();
  const sentenceSources = new Map<string, string[]>();
  for (const c of claims) {
    if (c.value.kind === "date_range") continue;
    const v = verifyClaim(c, ctx);
    out.set(c.id, v);
    const datable = v.matchedSourceIds.filter((id) => {
      const t = registry.sources.find((s) => s.id === id)?.claimType;
      return t === "offer" || t === "loyalty_perk" || t === "rate";
    });
    sentenceSources.set(c.sentenceId, [...new Set([...(sentenceSources.get(c.sentenceId) ?? []), ...datable])]);
  }
  const ctx2: VerifyContext = { ...ctx, sentenceSources };
  for (const c of claims) if (c.value.kind === "date_range") out.set(c.id, verifyClaim(c, ctx2));
  return claims.map((c) => out.get(c.id)!);
}
