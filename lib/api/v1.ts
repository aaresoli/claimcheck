import { z } from "zod";
import { getOwner, type Registry } from "@/lib/domain/registry";
import { Campaign, ClaimType, DateWindow, EmailPart, ISODate, ReasonCode, SourceStatus, Verdict } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { verifyChain } from "@/lib/review/chain";
import { driftReport } from "@/lib/review/drift";
import { approvalGate } from "@/lib/review/gate";
import { textHash } from "@/lib/review/hash";
import type { AuditRecord } from "@/lib/runtime/types";
import { exclusionReasons, selectSources } from "@/lib/scope/assess";
import { sendWindowReport } from "@/lib/temporal/send-window";
import { freshnessPolicy, isStaleOn } from "@/lib/temporal/staleness";

/**
 * Integration API, version 1: ClaimCheck as a pre-send gate another system can call (an email platform's pre-send hook,
 * a local-marketing approval workflow). Dry-run only: it never writes state, never approves and never sends — approval
 * stays a human action in the review workspace, where the hash lock applies. The same Zod schemas validate requests and
 * describe them in the OpenAPI document (lib/api/openapi.ts), and a test parses real responses with the response schemas.
 */

export const API_VERSION = "1";

/** Bounded text fields: a promotional email, not a document. */
const DraftIn = z.object({
  subject: z.string().max(500),
  preheader: z.string().max(500),
  body: z.string().max(20_000),
});

export const CheckRequest = z.object({
  campaign: Campaign,
  draft: DraftIn,
  options: z
    .object({
      /** Include the send-window analysis (default true). */
      sendWindow: z.boolean().default(true),
    })
    .default({ sendWindow: true }),
});
export type CheckRequest = z.infer<typeof CheckRequest>;

export const ScopeRequest = z.object({ campaign: Campaign });

const SourceRef = z.object({ id: z.string(), title: z.string(), version: z.string(), status: SourceStatus });

export const CheckResponse = z.object({
  apiVersion: z.literal(API_VERSION),
  checkedAt: z.string(),
  /** SHA-256 of [subject, preheader, body]: the same hash the review workspace locks approval to. */
  textSha256: z.string().regex(/^[0-9a-f]{64}$/),
  extraction: z.literal("rules"),
  summary: z.object({
    claims: z.number().int(),
    pass: z.number().int(),
    clarify: z.number().int(),
    escalate: z.number().int(),
    emailChecksFailing: z.number().int(),
    /** True when nothing blocks approval (no unresolved claim, no missing required element). A person still approves. */
    approvable: z.boolean(),
  }),
  claims: z.array(
    z.object({
      id: z.string(),
      part: EmailPart,
      start: z.number().int(),
      end: z.number().int(),
      text: z.string(),
      type: ClaimType,
      verdict: Verdict,
      reason: ReasonCode,
      explanation: z.string(),
      sources: z.array(SourceRef),
      owner: z.object({ id: z.string(), role: z.string() }),
      nextStep: z.string().optional(),
      fix: z.object({ kind: z.enum(["replace", "replace_sentence", "remove_sentence", "none"]), description: z.string(), replacement: z.string().optional() }),
    }),
  ),
  emailChecks: z.array(z.object({ id: z.string(), label: z.string(), status: z.enum(["pass", "fail"]), basis: z.enum(["legal", "brand"]), detail: z.string() })),
  sendWindow: z
    .object({
      planned: ISODate,
      range: DateWindow,
      window: DateWindow.nullable(),
      nearest: DateWindow.nullable(),
      persistentClaimIds: z.array(z.string()),
    })
    .optional(),
});
export type CheckResponse = z.infer<typeof CheckResponse>;

export const ScopeResponse = z.object({
  apiVersion: z.literal(API_VERSION),
  included: z.array(SourceRef.extend({ claimType: ClaimType, ownerRole: z.string() })),
  excluded: z.array(SourceRef.extend({ claimType: ClaimType, reasons: z.array(z.string()) })),
});
export type ScopeResponse = z.infer<typeof ScopeResponse>;

/**
 * The last-mile question an email platform asks right before sending: is this exact text approved, and does the
 * approval still hold? Sendable only when an approval exists for this SHA-256, its stored text still hashes to it, the
 * audit chain verifies, and no claim has drifted since approval. A person approved it; ClaimCheck still doesn't send it.
 */
export const ApprovalStatus = z.object({
  apiVersion: z.literal(API_VERSION),
  textSha256: z.string(),
  approved: z.literal(true),
  sendable: z.boolean(),
  auditId: z.string(),
  approvedAt: z.string(),
  reviewer: z.string(),
  propertyName: z.string(),
  plannedSendDate: ISODate,
  override: z.boolean(),
  drift: z.object({ status: z.enum(["current", "drifted", "improved"]), claimsNoLongerPassing: z.number().int(), claimsNowPassing: z.number().int() }),
  textIntact: z.boolean(),
  auditChainIntact: z.boolean(),
  sendWindow: z.object({ window: DateWindow.nullable(), nearest: DateWindow.nullable() }),
  /** Why it isn't sendable, in plain language (empty when it is). */
  blockers: z.array(z.string()),
});
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;

export const ApiError = z.object({
  error: z.enum(["invalid_json", "invalid_request", "unknown_reference", "too_large", "not_found"]),
  message: z.string(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ApiError = z.infer<typeof ApiError>;

export function invalidRequest(err: z.ZodError): ApiError {
  return { error: "invalid_request", message: "The request does not match the schema.", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
}

/** The campaign must name a registered brand and one of that brand's hotels (schema-valid ids can still be unknown). */
export function unknownReferences(campaign: z.infer<typeof Campaign>, registry: Registry): ApiError | null {
  const issues: Array<{ path: string; message: string }> = [];
  if (!registry.brands.some((b) => b.id === campaign.brandId)) issues.push({ path: "campaign.brandId", message: `Unknown brand. Registered: ${registry.brands.map((b) => b.id).join(", ")}.` });
  const property = registry.properties.find((p) => p.id === campaign.propertyId);
  if (!property) issues.push({ path: "campaign.propertyId", message: "Unknown hotel." });
  else if (property.brandId !== campaign.brandId) issues.push({ path: "campaign.propertyId", message: `This hotel belongs to ${property.brandId}, not ${campaign.brandId}.` });
  return issues.length ? { error: "unknown_reference", message: "The campaign names a brand or hotel the registry doesn't know.", issues } : null;
}

/**
 * Records behind the approved text's passing claims that are too old to rely on (E12): records a person re-attests, as
 * of the send date; records a system keeps current (rate feed, link checker), as of `today` — the day the gate is asked.
 */
function staleBlockers(audit: AuditRecord, registry: Registry, sendDate: string, today: string | undefined): string[] {
  const { verdicts } = checkEmail(audit.draft, audit.campaign, registry);
  const ids = new Set(verdicts.filter((v) => v.result === "PASS").flatMap((v) => v.matchedSourceIds));
  const out: string[] = [];
  for (const s of registry.sources.filter((x) => ids.has(x.id))) {
    const policy = freshnessPolicy(s);
    const asOf = policy?.maintainedBy === "system" ? today : sendDate;
    if (!policy || !asOf || !isStaleOn(s, asOf)) continue;
    const when = policy.maintainedBy === "system" ? "today" : `on ${asOf}`;
    out.push(`"${s.title}" was last verified on ${s.lastVerified} and must be re-verified every ${policy.maxAgeDays} day(s), so it is too old to rely on ${when}. Ask ${getOwner(s.ownerId, registry).role} to re-verify it before sending.`);
  }
  return out;
}

/**
 * The newest approval of this exact text (by SHA-256), checked against the current registry; null if never approved.
 * With `sendDate`, the date the platform intends to send on must also fall inside the email's send window.
 */
export function approvalStatus(hash: string, audits: AuditRecord[], registry: Registry, sendDate?: string, today?: string): ApprovalStatus | null {
  const audit = audits.find((a) => a.textHash === hash);
  if (!audit) return null;
  const drift = driftReport(audit, registry);
  const chain = verifyChain(audits);
  const w = drift.sendWindow.window;
  const outside = sendDate && !(w && w.start <= sendDate && sendDate <= w.end);
  const blockers = [
    drift.status === "drifted" ? `${drift.worse} claim(s) no longer pass against the current registry — re-check and re-approve.` : null,
    drift.textIntact ? null : "The stored text no longer matches the approved SHA-256.",
    chain.ok ? null : "The audit trail does not verify, so this record can't be trusted.",
    outside ? `${sendDate} is outside the email's send window (${w ? `${w.start} to ${w.end}` : "no workable send date around the planned one"}).` : null,
    ...staleBlockers(audit, registry, sendDate ?? audit.campaign.sendDate, today),
  ].filter((x): x is string => x !== null);
  return {
    apiVersion: API_VERSION,
    textSha256: hash,
    approved: true,
    sendable: blockers.length === 0,
    auditId: audit.id,
    approvedAt: audit.approvedAt,
    reviewer: audit.reviewer,
    propertyName: audit.propertyName,
    plannedSendDate: audit.campaign.sendDate,
    override: Boolean(audit.overrideJustification),
    drift: { status: drift.status, claimsNoLongerPassing: drift.worse, claimsNowPassing: drift.better },
    textIntact: drift.textIntact,
    auditChainIntact: chain.ok,
    sendWindow: { window: drift.sendWindow.window, nearest: drift.sendWindow.nearest },
    blockers,
  };
}

const ref = (registry: Registry, id: string) => {
  const s = registry.sources.find((x) => x.id === id);
  return s ? { id: s.id, title: s.title, version: s.version, status: s.status } : null;
};

/** Run the deterministic check and shape it as the v1 response. Pure given the registry (no state is read or written). */
export function apiCheck(req: CheckRequest, registry: Registry, now: Date = new Date()): CheckResponse {
  const { claims, verdicts, emailChecks } = checkEmail(req.draft, req.campaign, registry);
  const count = (v: z.infer<typeof Verdict>) => verdicts.filter((x) => x.result === v).length;
  const sw = req.options.sendWindow ? sendWindowReport(claims, req.campaign, registry) : null;
  return {
    apiVersion: API_VERSION,
    checkedAt: now.toISOString(),
    textSha256: textHash(req.draft),
    extraction: "rules",
    summary: {
      claims: claims.length,
      pass: count("PASS"),
      clarify: count("CLARIFY"),
      escalate: count("ESCALATE"),
      emailChecksFailing: emailChecks.filter((c) => c.status === "fail").length,
      approvable: approvalGate(verdicts, null, emailChecks).ok,
    },
    claims: claims.map((c, i) => {
      const v = verdicts[i];
      const owner = getOwner(v.ownerId, registry);
      return {
        id: c.id,
        part: c.part,
        start: c.start,
        end: c.end,
        text: c.text,
        type: c.claimType,
        verdict: v.result,
        reason: v.reasonCode,
        explanation: v.explanation,
        sources: v.matchedSourceIds.map((id) => ref(registry, id)).filter((x): x is NonNullable<typeof x> => x !== null),
        owner: { id: owner.id, role: owner.role },
        ...(v.nextSteps ? { nextStep: v.nextSteps.action } : {}),
        fix: { kind: v.fix.kind, description: v.fix.description, ...("replacement" in v.fix ? { replacement: v.fix.replacement } : {}) },
      };
    }),
    emailChecks: emailChecks.map(({ id, label, status, basis, detail }) => ({ id, label, status, basis, detail })),
    ...(sw ? { sendWindow: { planned: sw.planned, range: sw.range, window: sw.window, nearest: sw.nearest, persistentClaimIds: sw.persistent.map((p) => p.claimId) } } : {}),
  };
}

/** Step 2 of the review flow as an API: the sources that apply to this campaign, and why the others don't. */
export function apiScope(campaign: z.infer<typeof Campaign>, registry: Registry): ScopeResponse {
  const { included, excluded } = selectSources(campaign, registry.sources, registry.participation);
  return {
    apiVersion: API_VERSION,
    included: included.map(({ source: s }) => ({ id: s.id, title: s.title, version: s.version, status: s.status, claimType: s.claimType, ownerRole: getOwner(s.ownerId, registry).role })),
    excluded: excluded
      .filter(({ assessment }) => assessment.brandInScope)
      .map(({ source: s, assessment }) => ({ id: s.id, title: s.title, version: s.version, status: s.status, claimType: s.claimType, reasons: exclusionReasons(assessment, s) })),
  };
}
