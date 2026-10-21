import type { Campaign, Claim, ClaimCategory, Region, Source, SourceOf } from "@/lib/domain/schemas";
import type { Registry } from "@/lib/domain/registry";
import { assessSource, type SourceAssessment } from "@/lib/scope/assess";
import { mandatoryFee, type VerifyContext } from "./candidates";

/**
 * Regional legal rules (sponsor feedback F11). The campaign's region tag selects a legal rule set, and the verifier
 * evaluates these rules before anything else; a legal result overrides every other check (decision-table rows 1–2).
 */

/** Pure: the legal rule set for a region tag — approved legal rules in force on the send date and scoped to that region. */
export function legalRuleSet(region: Region, campaign: Pick<Campaign, "sendDate" | "brandId" | "propertyId" | "bookingWindow" | "stayWindow">, registry: Registry): Array<SourceOf<"legal_rule">> {
  const c: Campaign = { ...campaign, region, audience: "", offerIntent: "" };
  return registry.sources.filter(
    (s): s is SourceOf<"legal_rule"> => s.claimType === "legal_rule" && s.value.ruleKind !== "substantiation" && assessSource(s, c, registry.participation).valid,
  );
}

type Cand = { source: Source; assessment: SourceAssessment; relation: "match" | "mismatch"; sourceValue: string };

export type LegalOutcome =
  | { kind: "none" }
  /** Superlative / guarantee / comparison language. */
  | {
      kind: "restricted";
      category: ClaimCategory;
      /** A rule requiring Legal review in this region (e.g., EU): escalates even with substantiation. */
      reviewRule?: SourceOf<"legal_rule">;
      /** Rules requiring substantiation in this region. */
      rules: Array<SourceOf<"legal_rule">>;
      substantiations: Cand[];
    }
  /** A price at a hotel with a mandatory fee, in a region whose rule set requires the total price. */
  | { kind: "fee"; fee: SourceOf<"fee">; rule: SourceOf<"legal_rule">; disclosed: boolean };

const PRICE_ROLES = new Set(["rate", "package"]);

/** Nights a price claim covers: explicit in the claim, else from a linked package, else one night. */
export function nightsFor(claim: Claim, ctx: VerifyContext): number {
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

/** Step 1 of every check: apply the region's legal rule set to this claim. */
export function evaluateLegal(claim: Claim, ctx: VerifyContext): LegalOutcome {
  const ruleSet = legalRuleSet(ctx.campaign.region, ctx.campaign, ctx.registry);
  const v = claim.value;
  if (v.kind === "restricted_phrase") {
    const rules = ruleSet.filter((s) => s.value.ruleKind === "claim_restriction" && s.value.categories.includes(v.category));
    const text = claim.text.toLowerCase();
    const substantiations = ctx.registry.sources
      .filter(
        (s) =>
          s.claimType === "legal_rule" &&
          s.value.ruleKind === "substantiation" &&
          s.value.category === v.category &&
          s.matchTerms.some((t) => text.includes(t.toLowerCase())),
      )
      .map((s) => ({ source: s, assessment: assessSource(s, ctx.campaign, ctx.registry.participation), relation: "match" as const, sourceValue: s.title }));
    const reviewRule = rules.find((r) => r.value.ruleKind === "claim_restriction" && r.value.requiresLegalReview);
    return { kind: "restricted", category: v.category, reviewRule, rules, substantiations };
  }
  if (v.kind === "money" && PRICE_ROLES.has(v.role)) {
    const fee = mandatoryFee(ctx);
    const rule = ruleSet.find((s) => s.value.ruleKind === "total_price_disclosure");
    if (fee && rule && v.currency === fee.value.currency) return { kind: "fee", fee, rule, disclosed: statesTotal(claim, ctx, fee.value.amount) };
  }
  return { kind: "none" };
}
