import type { VerdictRecord } from "@/lib/domain/schemas";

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
