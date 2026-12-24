import type { Claim, SecondReaderDismissal, SecondReaderReport, SecondReading, VerdictRecord } from "@/lib/domain/schemas";

/**
 * What the second reader's reports mean next to the rules' verdicts. This is where its trust rule is enforced: the model
 * may only ADD scrutiny. The function below takes the claims and verdicts and returns notes; it has no way to return a
 * verdict, so nothing the model says can pass, clear, change or remove one.
 *
 * - A report on text the rules already flagged is an agreement, attached to that claim. It asks for nothing more.
 * - A report on text the rules passed, or never examined, is a question for a person. The passed verdict stays as it is
 *   and stays visible; the question stands beside it and, like a CLARIFY result, blocks approval until a person answers it
 *   (fixes the text, dismisses it with a reason, or overrides with a justification).
 * - A report on text that covers both is both: which of the claims it meant is not for this code to guess.
 *
 * Pure and deterministic: the stored reports are replayed here at approval, in the queue and in the audit record, and the
 * model is not asked again. No Node modules, so the review screen can import it.
 */

export interface SecondReaderNote extends SecondReaderReport {
  /** Stable for the same words, problem and record text (reportIds). */
  id: string;
  kind: "agrees" | "question";
  /** The flagged claims it agrees with, or the passed claims it questions (none: no claim was found in that text). */
  claimIds: string[];
  /** Set when a person dismissed the question. */
  dismissal?: SecondReaderDismissal;
  /** An open question a person dismissed before the text or a cited record changed. */
  earlierAnswer?: SecondReaderDismissal;
  /** Asked at an earlier check of the same text and not repeated by this one's reading (lib/second-reader/carry.ts). */
  carried?: true;
}

/** Two reports on the same words of one text, naming the same problem. */
export const samePlace = (a: SecondReaderReport, b: SecondReaderReport): boolean => a.part === b.part && a.start === b.start && a.end === b.end && a.problem === b.problem;

/** Small non-cryptographic hash (cyrb53): ids only have to differ within one email. */
function shortHash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/**
 * One id per report, in order. It covers the quoted words, their sentence, the problem and the text of the records cited
 * (their status and dates included), so a person's answer lapses when any of them changes, and only then.
 */
export function reportIds(reports: SecondReaderReport[]): string[] {
  const seen = new Map<string, number>();
  return reports.map((r) => {
    const base = `sr-${shortHash(JSON.stringify([r.part, r.sentence, r.text, r.problem, r.records.map((x) => x.text)]))}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

/** The notes for one check. `claims` and `verdicts` are index-aligned, as `checkEmail` returns them, and only read. */
export function secondReaderNotes(claims: readonly Claim[], verdicts: ReadonlyArray<Pick<VerdictRecord, "result">>, reading: SecondReading | null | undefined): SecondReaderNote[] {
  if (!reading) return [];
  const ids = reportIds(reading.reports);
  return reading.reports.flatMap((report, i): SecondReaderNote[] => {
    const id = ids[i];
    const touched = claims.flatMap((c, j) => (c.part === report.part && c.start < report.end && report.start < c.end ? [{ id: c.id, flagged: verdicts[j].result !== "PASS" }] : []));
    const flagged = touched.filter((c) => c.flagged).map((c) => c.id);
    const passed = touched.filter((c) => !c.flagged).map((c) => c.id);
    const shared = { ...report, ...(reading.carried?.includes(id) ? { carried: true as const } : {}) };
    const agreement = (own: string): SecondReaderNote => ({ ...shared, id: own, kind: "agrees", claimIds: flagged });
    if (flagged.length && !passed.length) return [agreement(id)];
    const dismissal = reading.dismissals.find((d) => d.noteId === id);
    const earlierAnswer = dismissal ? undefined : reading.earlierAnswers?.find((d) => d.noteId === id);
    const question: SecondReaderNote = { ...shared, id, kind: "question", claimIds: passed, ...(dismissal ? { dismissal } : {}), ...(earlierAnswer ? { earlierAnswer } : {}) };
    return flagged.length ? [agreement(`${id}-agrees`), question] : [question];
  });
}

/** Questions no person has answered yet; each blocks approval as a CLARIFY claim does. */
export function openQuestions(notes: readonly SecondReaderNote[]): SecondReaderNote[] {
  return notes.filter((n) => n.kind === "question" && !n.dismissal);
}
