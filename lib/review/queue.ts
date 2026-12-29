import { checkEmail } from "@/lib/pipeline";
import { campaignKey, resultDigest } from "./hash";
import { findCheck } from "./gate";
import { openQuestions, secondReaderNotes } from "@/lib/second-reader/notes";
import { getBrand, getProperty, type Registry } from "@/lib/domain/registry";
import type { AiStep, Property } from "@/lib/domain/schemas";
import { submittedResults, type CheckRecord, type SubmissionRecord } from "@/lib/runtime/types";
import type { Persona } from "@/data/personas";

export type RiskTier = "critical" | "warning" | "clean" | "actioned";

export interface QueueItem {
  submission: SubmissionRecord;
  property: Property | undefined;
  brandName: string;
  passCount: number;
  clarifyCount: number;
  escalateCount: number;
  missingElements: number;
  /** The second reader's questions nobody has answered; each blocks approval (0 when it did not run). */
  openQuestions: number;
  /** AI steps that failed at the newest AI check of this text (empty when none did). Informs; doesn't block approval. */
  incomplete: AiStep[];
  claimsCount: number;
  drift: boolean;
  checkMissing: boolean;
  staleSources: boolean;
  riskScore: number;
  riskTier: RiskTier;
  riskLabel: string;
}

/**
 * Derives actionable review risk server-side from deterministic checks against the current registry.
 * Pending items with legal issues/escalations rank highest, followed by clarifications, drift warnings,
 * clean pending items, and actioned (returned/approved) items.
 */
export function canViewSubmission(persona: Persona, submission: SubmissionRecord): boolean {
  return persona.kind === "reviewer" || (
    persona.kind === "marketer" &&
    persona.id === submission.submitterId &&
    Boolean(persona.propertyIds?.includes(submission.campaign.propertyId))
  );
}

export function buildQueueItems(submissions: SubmissionRecord[], registry: Registry, checks: CheckRecord[] = []): QueueItem[] {
  const items = submissions.map((sub): QueueItem => {
    let prop: Property | undefined;
    try {
      prop = getProperty(sub.campaign.propertyId, registry);
    } catch {
      prop = undefined;
    }
    const brandName = prop ? getBrand(prop.brandId, registry).name : sub.campaign.brandId;

    // Reuse the submitted check's LLM-found claims when present; the verifier itself remains deterministic. The submitted
    // check is the one whose digest the submission recorded (B8); a newer check of the same text (another mode, another
    // persona) would show other results. If that check has been evicted, fall back to the newest one, so the item still
    // shows results and the digest comparison below flags any difference as drift.
    const key = campaignKey(sub.campaign);
    const issued = findCheck(checks, sub.textHash, key, sub.checkDigest) ?? checks.find((c) => c.hash === sub.textHash && c.campaignKey === key);
    const checkMissing = !issued;
    const checkResult = checkEmail(sub.draft, sub.campaign, registry, issued?.llmClaims ?? [], { links: issued?.links });
    const passCount = checkResult.verdicts.filter((v) => v.result === "PASS").length;
    const clarifyCount = checkResult.verdicts.filter((v) => v.result === "CLARIFY").length;
    const escalateCount = checkResult.verdicts.filter((v) => v.result === "ESCALATE").length;
    const missingElements = checkResult.emailChecks.filter((c) => c.status === "fail").length;
    const claimsCount = checkResult.claims.length;
    // Questions come from the newest reading of the text: a later check, the reviewer's own included, takes over the
    // submitted check's and may have asked more.
    const read = checks.find((c) => c.hash === sub.textHash && c.campaignKey === key && c.secondReader);
    const readResult = read && read !== issued ? checkEmail(sub.draft, sub.campaign, registry, read.llmClaims, { links: read.links }) : checkResult;
    const questions = openQuestions(secondReaderNotes(readResult.claims, readResult.verdicts, read?.secondReader)).length;

    // A rules-only check asks for no AI step, so it can't stand in for a failed one; a later AI check can.
    const incomplete = checks.find((c) => c.hash === sub.textHash && c.campaignKey === key && (c.mode === "llm" || c.incomplete))?.incomplete ?? [];

    const drift = !checkMissing && resultDigest(checkResult.claims, checkResult.verdicts, checkResult.emailChecks) !== submittedResults(sub);
    const staleSources = checkResult.verdicts.some((v) => v.reasonCode === "STALE_SOURCE");

    let riskTier: RiskTier;
    let riskLabel: string;
    let riskScore: number;

    if (sub.status === "approved") {
      riskTier = "actioned";
      riskLabel = "Approved";
      riskScore = 0;
    } else if (sub.status === "returned") {
      riskTier = "actioned";
      riskLabel = "Returned to marketer";
      riskScore = 10;
    } else {
      // Pending
      if (escalateCount > 0 || missingElements > 0) {
        riskTier = "critical";
        riskLabel = "High risk \u00b7 Escalations or required email checks";
        riskScore = 1000 + escalateCount * 100 + missingElements * 100 + clarifyCount * 10;
      } else if (clarifyCount > 0) {
        riskTier = "warning";
        riskLabel = "Moderate risk \u00b7 Clarifications";
        riskScore = 500 + (clarifyCount + questions) * 10;
      } else if (questions > 0) {
        riskTier = "warning";
        riskLabel = "Moderate risk \u00b7 Second-reader questions";
        riskScore = 500 + questions * 10;
      } else if (checkMissing) {
        riskTier = "warning";
        riskLabel = "Check record unavailable · re-check required";
        riskScore = 300;
      } else if (drift || staleSources) {
        riskTier = "warning";
        riskLabel = drift ? "Drifted vs submission" : "Stale source detected";
        riskScore = 200;
      } else if (incomplete.length) {
        riskTier = "warning";
        riskLabel = "Rules passed · AI steps incomplete";
        riskScore = 150;
      } else {
        riskTier = "clean";
        riskLabel = "Clean \u00b7 Ready to approve";
        riskScore = 100;
      }
    }

    return {
      submission: sub,
      property: prop,
      brandName,
      passCount,
      clarifyCount,
      escalateCount,
      missingElements,
      openQuestions: questions,
      incomplete,
      claimsCount,
      drift,
      checkMissing,
      staleSources,
      riskScore,
      riskTier,
      riskLabel,
    };
  });

  return items.sort((a, b) => {
    if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
    return new Date(b.submission.submittedAt).getTime() - new Date(a.submission.submittedAt).getTime();
  });
}
