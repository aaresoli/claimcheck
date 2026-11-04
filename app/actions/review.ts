"use server";

import { z } from "zod";
import { Campaign, Claim, ClaimType, EmailDraft, ReasonCode, Verdict } from "@/lib/domain/schemas";
import { selectSources } from "@/lib/scope/assess";
import { generateDraft, RISKS, type GeneratedDraft, type RiskKind } from "@/lib/generate/template";
import { checkEmail } from "@/lib/pipeline";
import { scoreVoice } from "@/lib/voice/heuristic";
import { effectiveRegistry, logActivity, newId, readState, updateState } from "@/lib/runtime/store";
import { buildAuditRecord, auditToMarkdown, emailToHtml } from "@/lib/review/audit";
import type { CheckResponse, ScopeResponse } from "@/lib/review/types";
import type { AuditRecord, Ticket } from "@/lib/runtime/types";
import { getOwner } from "@/lib/domain/registry";
import { llmConfigured } from "@/lib/llm/config";
import { llmExtractClaims, llmGenerateDraft, llmScoreVoice } from "@/lib/llm/client";
import { approvalGate, hashLock, resultsLock } from "@/lib/review/gate";
import { addBusinessHours, autoEscalate, demoNow } from "@/lib/runtime/sla";
import { campaignKey, resultDigest, textHash } from "@/lib/review/hash";
import { draftAcceptance } from "@/lib/generate/accept";
import { sendWindowReport, sendWindowSummary } from "@/lib/temporal/send-window";
import { GENESIS, sealAudit } from "@/lib/review/chain";
import { isCurrentStudyToolTask, recordStudyCheck } from "@/lib/eval/study-store";
import { currentPersona } from "@/lib/auth/session";
import { can, PermissionDeniedError } from "@/lib/auth/permissions";

/**
 * Server actions for the review workspace. Every input is validated; verdicts are always recomputed on the
 * server from the text (never accepted from the client).
 */

export async function scopeAction(input: unknown): Promise<ScopeResponse> {
  const campaign = Campaign.parse(input);
  const persona = await currentPersona();
  const perm = can(persona, "scope", { propertyId: campaign.propertyId, campaign });
  if (!perm.ok) throw new PermissionDeniedError(perm.reason, perm.requiredRole, perm.suggestPersonaId);
  const state = readState();
  const registry = effectiveRegistry(state);
  const { included, excluded } = selectSources(campaign, registry.sources);
  return { included, excluded, overriddenIds: Object.keys(state.overrides) };
}

const GenerateInput = z.object({
  campaign: Campaign,
  risk: z.enum(Object.keys(RISKS) as [RiskKind, ...RiskKind[]]).nullable(),
  useLlm: z.boolean().default(true),
});

export async function generateAction(input: unknown): Promise<GeneratedDraft & { modeNote?: string }> {
  const { campaign, risk, useLlm } = GenerateInput.parse(input);
  const persona = await currentPersona();
  const perm = can(persona, "draft", { propertyId: campaign.propertyId, campaign });
  if (!perm.ok) throw new PermissionDeniedError(perm.reason, perm.requiredRole, perm.suggestPersonaId);
  const registry = effectiveRegistry();
  if (useLlm && llmConfigured() && !risk) {
    const res = await llmGenerateDraft(campaign, registry);
    if (res.ok) {
      // Defense in depth: the LLM draft must pass the deterministic verifier (placeholders aside), or it is not offered.
      const { verdicts } = checkEmail(res.value.draft, campaign, registry);
      const accept = draftAcceptance(verdicts);
      if (accept.ok) {
        return accept.placeholders
          ? { ...res.value, modeNote: `The LLM left ${accept.placeholders} [NEEDS SOURCE] placeholder(s) instead of guessing; each needs an owner's answer before approval.` }
          : res.value;
      }
      return {
        ...generateDraft(campaign, { risk, registry }),
        modeNote: `The LLM draft had ${accept.unsupported} claim(s) without a valid approved source, so it was discarded; used the template generator.`,
      };
    }
    return { ...generateDraft(campaign, { risk, registry }), modeNote: `LLM drafting unavailable (${res.error}); used the template generator.` };
  }
  return generateDraft(campaign, { risk, registry });
}

const CheckInput = z.object({
  campaign: Campaign,
  draft: EmailDraft,
  useLlm: z.boolean().default(true),
  study: z.object({ sessionId: z.string().uuid(), emailId: z.string().min(1) }).optional(),
});

export async function checkAction(input: unknown): Promise<CheckResponse> {
  const { campaign, draft, useLlm, study } = CheckInput.parse(input);
  // Human-study participants are not personas: a check of a participant's current tool task, on exactly the assigned
  // email, skips the marketer-scope rule. Every other check needs a persona allowed to check this hotel.
  if (!(study && isCurrentStudyToolTask(study.sessionId, study.emailId, textHash(draft), campaignKey(campaign)))) {
    const persona = await currentPersona();
    const perm = can(persona, "check", { propertyId: campaign.propertyId, campaign });
    if (!perm.ok) throw new PermissionDeniedError(perm.reason, perm.requiredRole, perm.suggestPersonaId);
  }
  const registry = effectiveRegistry();
  let extra: Claim[] = [];
  let mode: "mock" | "llm" = "mock";
  let modeNote: string | undefined;
  let voice = scoreVoice(draft, campaign.brandId, registry);
  if (useLlm && llmConfigured()) {
    const [ex, vs] = await Promise.all([llmExtractClaims(draft, campaign, registry), llmScoreVoice(draft, campaign.brandId, registry)]);
    if (ex.ok) {
      extra = ex.value;
      mode = "llm";
    } else modeNote = `LLM extraction unavailable (${ex.error}); rule-based extraction only.`;
    if (vs.ok) voice = vs.value;
  }
  const { claims, verdicts, emailChecks } = checkEmail(draft, campaign, registry, extra);
  const sources: CheckResponse["sources"] = {};
  const owners: CheckResponse["owners"] = {};
  for (const v of [...verdicts, ...emailChecks.map((c) => ({ matchedSourceIds: c.sourceIds, ownerId: c.ownerId }))]) {
    for (const id of v.matchedSourceIds) {
      const s = registry.sources.find((x) => x.id === id);
      if (s) sources[id] = s;
    }
    owners[v.ownerId] = getOwner(v.ownerId, registry);
  }
  // Record the check (hash of the exact text + campaign) so approval can insist on a check of the same text (F14), with
  // the LLM-found claims and a fingerprint of the results shown, so approval approves exactly these results.
  const hash = textHash(draft);
  const checkedAt = new Date().toISOString();
  const digest = resultDigest(claims, verdicts, emailChecks);
  const record = { hash, campaignKey: campaignKey(campaign), at: checkedAt, mode, llmClaims: extra, resultDigest: digest };
  await updateState((state) => {
    state.checks = [record, ...state.checks].slice(0, 200);
  });
  if (study) {
    // Counts as the study task's check only if this is the assigned email's exact text (see recordStudyCheck).
    await recordStudyCheck(study.sessionId, study.emailId, digest, hash, campaignKey(campaign));
  }
  return {
    claims,
    verdicts,
    emailChecks,
    sources,
    owners,
    voice,
    mode,
    modeNote,
    llmClaims: claims.filter((c) => c.extractor === "llm").length,
    checkedAt,
    draft,
    campaign,
    textHash: hash,
    // The same claims (rules + any LLM-found ones), judged on every candidate send date.
    sendWindow: sendWindowReport(claims, campaign, registry),
  };
}

const TicketInput = z.object({
  kind: z.enum(["clarification", "escalation"]),
  campaign: Campaign,
  claimText: z.string().min(1).max(500),
  claimType: ClaimType,
  result: Verdict,
  reasonCode: ReasonCode,
  explanation: z.string().max(2000),
  sourceIds: z.array(z.string()).max(20),
  ownerId: z.string(),
  note: z.string().max(2000),
  requestedBy: z.string().max(120).optional(),
});

export async function createTicketAction(input: unknown): Promise<Ticket> {
  const t = TicketInput.parse(input);
  const persona = await currentPersona();
  const perm = can(persona, "requestOwner", { propertyId: t.campaign.propertyId, campaign: t.campaign });
  if (!perm.ok) throw new PermissionDeniedError(perm.reason, perm.requiredRole, perm.suggestPersonaId);
  const registry = effectiveRegistry();
  const owner = getOwner(t.ownerId, registry);
  return updateState((state) => {
    const now = demoNow(state);
    const ticket: Ticket = {
      id: newId(t.kind === "clarification" ? "CLR" : "ESC"),
      kind: t.kind,
      status: "open",
      createdAt: new Date(now).toISOString(),
      dueAt: new Date(addBusinessHours(now, owner.slaHours)).toISOString(),
      ownerId: owner.id,
      claimText: t.claimText,
      claimType: t.claimType,
      result: t.result,
      reasonCode: t.reasonCode,
      explanation: t.explanation,
      sourceIds: t.sourceIds,
      campaign: t.campaign,
      requestNote: t.note,
      requestedBy: persona.label,
      requestedById: persona.id,
    };
    state.tickets.unshift(ticket);
    logActivity(
      state,
      t.kind,
      `${persona.label} requested ${t.kind === "clarification" ? "clarification" : "escalation"}: "${t.claimText}" → ${owner.role} (due within ${owner.slaHours} business hours)`,
    );
    for (const e of autoEscalate(state, now, registry.owners)) logActivity(state, "sla", `SLA passed for ${e.id}: auto-escalated to ${e.escalation!.to}`);
    return ticket;
  });
}

const ApproveInput = z.object({
  campaign: Campaign,
  draft: EmailDraft,
  reviewer: z.string().trim().max(120).optional(),
  overrideJustification: z.string().trim().max(2000).nullable(),
  startedAt: z.number().int().positive().nullable(),
  /** The hash the reviewer's last check returned; approval is refused unless it matches the text being approved. */
  checkedHash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
});

export type ApproveResult =
  | { ok: true; audit: AuditRecord; markdown: string; html: string }
  | { ok: false; error: string; requiredRole?: string; suggestPersonaId?: string };

export async function approveAction(input: unknown): Promise<ApproveResult> {
  const a = ApproveInput.parse(input);
  const persona = await currentPersona();
  const perm = can(persona, "approve", { propertyId: a.campaign.propertyId, campaign: a.campaign });
  if (!perm.ok) {
    return {
      ok: false,
      error: perm.reason,
      requiredRole: perm.requiredRole,
      suggestPersonaId: perm.suggestPersonaId,
    };
  }
  // Without a recipient segment, member- and tier-limited perks aren't checked against who receives the email (E10).
  if (!a.campaign.audienceSegment) {
    return { ok: false, error: "Choose an audience segment in Step 1 and re-check before approving: without one, member and elite-tier perks aren't checked against who receives the email." };
  }
  // Hash lock (F14): approve only the exact text and campaign that were checked.
  const currentHash = textHash(a.draft);
  const key = campaignKey(a.campaign);
  const issued = readState().checks.find((c) => c.hash === currentHash && c.campaignKey === key);
  const lock = hashLock({ checkedHash: a.checkedHash, currentHash, issued: Boolean(issued) });
  if (!lock.ok || !issued) return { ok: false, error: lock.ok ? "There is no check on record for this exact text and campaign. Re-check before approving." : lock.error };
  const registry = effectiveRegistry();
  // Re-verify the claims the reviewer saw: rules re-extract the same text, and the LLM-found claims come from the check
  // record. The LLM is not called again, so a model that fails or answers differently can't change what is approved;
  // if the registry changed since the check, the results lock asks for a re-check instead.
  const mode = issued.mode ?? "mock";
  const { claims, verdicts, emailChecks } = checkEmail(a.draft, a.campaign, registry, issued.llmClaims);
  const results = resultsLock({ checked: issued.resultDigest, current: resultDigest(claims, verdicts, emailChecks) });
  if (!results.ok) return { ok: false, error: results.error };
  const gate = approvalGate(verdicts, a.overrideJustification, emailChecks);
  if (!gate.ok) return { ok: false, error: gate.error };
  const { unresolved } = gate;
  const justification = gate.override;
  const durationMs = a.startedAt ? Math.max(0, Date.now() - a.startedAt) : null;
  const audit = buildAuditRecord({
    id: newId("AUD"),
    reviewer: persona.label,
    approvedBy: { personaId: persona.id, label: persona.label, kind: persona.kind },
    campaign: a.campaign,
    draft: a.draft,
    claims,
    verdicts,
    emailChecks,
    overrideJustification: unresolved > 0 ? justification : null,
    reviewDurationMs: durationMs,
    mode,
    registry,
    textHash: currentHash,
    checkedAt: issued?.at,
    sendWindow: sendWindowSummary(sendWindowReport(claims, a.campaign, registry)),
  });
  // Seal the record onto the audit chain inside the same state update, so two approvals can't link to one head.
  const sealed = await updateState((state) => {
    const record = sealAudit(audit, state.audits.find((x) => x.recordHash)?.recordHash ?? GENESIS);
    state.audits.unshift(record);
    if (durationMs != null) {
      state.sessions.unshift({
        id: audit.id,
        startedAt: new Date(a.startedAt!).toISOString(),
        endedAt: audit.approvedAt,
        durationMs,
        brandId: a.campaign.brandId,
        claims: claims.length,
        overridden: unresolved > 0,
      });
    }
    logActivity(
      state,
      "approval",
      `${persona.label} approved for send: "${a.draft.subject}" (text SHA-256 ${currentHash.slice(0, 12)}…)${unresolved ? ` (override: ${unresolved} unresolved)` : ""}`,
    );
    return record;
  });
  return { ok: true, audit: sealed, markdown: auditToMarkdown(sealed), html: emailToHtml(sealed) };
}

const RateInput = z.object({ score: z.number().int().min(1).max(5), comment: z.string().max(2000), auditId: z.string().optional() });

export async function rateAction(input: unknown): Promise<{ ok: true }> {
  const r = RateInput.parse(input);
  const persona = await currentPersona();
  await updateState((state) => {
    state.ratings.unshift({ id: newId("RAT"), at: new Date().toISOString(), score: r.score, comment: r.comment, auditId: r.auditId });
    logActivity(state, "rating", `${persona.label} rated usefulness ${r.score}/5`);
  });
  return { ok: true };
}
