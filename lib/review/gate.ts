import type { VerdictRecord } from "@/lib/domain/schemas";

/** Minimum length of a written override justification. */
export const MIN_JUSTIFICATION = 20;

export type GateResult = { ok: true; unresolved: number; override: string | null } | { ok: false; unresolved: number; error: string };

/**
 * The approval gate (pure): approval is blocked while any claim is CLARIFY or ESCALATE, unless the reviewer writes an
 * override justification of at least MIN_JUSTIFICATION characters (which is then logged in the audit record).
 */
export function approvalGate(verdicts: Pick<VerdictRecord, "result">[], justification: string | null | undefined): GateResult {
  const unresolved = verdicts.filter((v) => v.result !== "PASS").length;
  const text = justification?.trim() || null;
  if (unresolved === 0) return { ok: true, unresolved, override: null };
  if (!text || text.length < MIN_JUSTIFICATION) {
    return {
      ok: false,
      unresolved,
      error: `${unresolved} claim(s) still need clarification or escalation. Resolve them, or override with a written justification (at least ${MIN_JUSTIFICATION} characters).`,
    };
  }
  return { ok: true, unresolved, override: text };
}
