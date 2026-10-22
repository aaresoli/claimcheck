import type { VerdictRecord } from "@/lib/domain/schemas";
import type { EmailCheck } from "@/lib/verify/email-checks";

/** Minimum length of a written override justification. */
export const MIN_JUSTIFICATION = 20;

export type GateResult = { ok: true; unresolved: number; override: string | null } | { ok: false; unresolved: number; error: string };

/**
 * The approval gate (pure): approval is blocked while any claim is CLARIFY or ESCALATE, or any email-level check fails
 * (e.g., no opt-out link), unless the reviewer writes an override justification of at least MIN_JUSTIFICATION
 * characters (which is then logged in the audit record).
 */
export function approvalGate(
  verdicts: Pick<VerdictRecord, "result">[],
  justification: string | null | undefined,
  emailChecks: Array<Pick<EmailCheck, "status">> = [],
): GateResult {
  const claims = verdicts.filter((v) => v.result !== "PASS").length;
  const missing = emailChecks.filter((c) => c.status === "fail").length;
  const unresolved = claims + missing;
  const text = justification?.trim() || null;
  if (unresolved === 0) return { ok: true, unresolved, override: null };
  if (!text || text.length < MIN_JUSTIFICATION) {
    const what = [claims && `${claims} claim(s) still need clarification or escalation`, missing && `${missing} required email element(s) are missing`].filter(Boolean).join(" and ");
    return {
      ok: false,
      unresolved,
      error: `${what[0].toUpperCase()}${what.slice(1)}. Resolve them, or override with a written justification (at least ${MIN_JUSTIFICATION} characters).`,
    };
  }
  return { ok: true, unresolved, override: text };
}

/**
 * The hash lock (pure, F14): approve only the exact text that was checked. `checkedHash` is the hash the reviewer's last
 * check returned; `currentHash` is the hash of the text being approved; `issued` says whether the server recorded a
 * check of this exact text and campaign.
 */
export function hashLock(input: { checkedHash: string | null; currentHash: string; issued: boolean }): { ok: true } | { ok: false; error: string } {
  if (!input.checkedHash) return { ok: false, error: "This text has not been checked yet. Run the check before approving." };
  if (input.checkedHash !== input.currentHash) {
    return { ok: false, error: "The text changed after the last check (its SHA-256 hash no longer matches). Re-check before approving." };
  }
  if (!input.issued) return { ok: false, error: "There is no check on record for this exact text and campaign. Re-check before approving." };
  return { ok: true };
}
