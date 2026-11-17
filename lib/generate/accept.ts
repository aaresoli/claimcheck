import type { Claim, EmailDraft, VerdictRecord } from "@/lib/domain/schemas";

export interface DraftAcceptance {
  ok: boolean;
  /** Claims the verifier could not back (anything non-PASS except a placeholder). */
  unsupported: number;
  /** [NEEDS SOURCE: …] placeholders — the drafter refusing to guess, which is the behavior we ask for. */
  placeholders: number;
}

/**
 * Pure: may an LLM draft be shown to the marketer? Only if the independent verifier backs every claim, apart from
 * placeholders the model wrote instead of guessing (sponsor feedback F6a). Anything else means the model invented
 * something, and the draft is discarded.
 */
export function draftAcceptance(verdicts: Pick<VerdictRecord, "result" | "reasonCode">[]): DraftAcceptance {
  const placeholders = verdicts.filter((v) => v.reasonCode === "UNRESOLVED_PLACEHOLDER").length;
  const unsupported = verdicts.filter((v) => v.result !== "PASS" && v.reasonCode !== "UNRESOLVED_PLACEHOLDER").length;
  return { ok: unsupported === 0, unsupported, placeholders };
}

/**
 * Pure: what the check refused in a discarded draft, in words the drafter can act on (each unsupported claim with the
 * verifier's explanation, then the draft itself). A Regenerate click sends it back with the next try. The verifier
 * still judges that next draft from scratch, so this steers the drafter and never relaxes the gate.
 */
export function rejectionBrief(draft: EmailDraft, claims: Pick<Claim, "text">[], verdicts: Pick<VerdictRecord, "result" | "reasonCode" | "explanation">[], max = 8): string {
  const refused = claims
    .map((claim, i) => ({ claim, verdict: verdicts[i] }))
    .filter(({ verdict }) => verdict.result !== "PASS" && verdict.reasonCode !== "UNRESOLVED_PLACEHOLDER");
  return `${refused.slice(0, max).map(({ claim, verdict }) => `- "${claim.text}": ${verdict.explanation}`).join("\n")}\nPrevious draft body:\n${draft.body}`;
}
