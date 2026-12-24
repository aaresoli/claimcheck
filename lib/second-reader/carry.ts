import type { Claim, SecondReaderRecord, SecondReaderReport, SecondReading, VerdictRecord } from "@/lib/domain/schemas";
import { openQuestions, reportIds, samePlace, secondReaderNotes, type SecondReaderNote } from "./notes";

/**
 * What a new check takes over from the second readings before it. A second reading can come back different, or not at all
 * (the server is down, the check ran without AI), so without this a re-check of the same text could drop a question nobody
 * answered.
 *
 * - The same text for the same campaign: every question asked at its newest earlier check stays, with its answer if it has
 *   one, unless this reading reports the same thing itself. So does an agreement with a flag that still stands: should the
 *   claim it agreed with be gone from this check, the objection isn't.
 * - An edited text: nothing stays, and a question asked again is open again, because an edit elsewhere can take away what
 *   the answer relied on. The earlier answer is offered as a starting point.
 *
 * Pure, like the notes themselves.
 */

/** A stored check (lib/runtime/types.ts CheckRecord), as far as this step reads it. */
export interface ReadCheck {
  hash: string;
  campaignKey: string;
  secondReader?: SecondReading;
}

/** The same records, in the same words. */
const sameWords = (a: SecondReaderReport, b: SecondReaderReport) => JSON.stringify(a.records.map((r) => r.text)) === JSON.stringify(b.records.map((r) => r.text));

/** One question in two checks of the same text: an answer to one answers the other. */
export const sameQuestion = (a: SecondReaderReport, b: SecondReaderReport): boolean => samePlace(a, b) && sameWords(a, b);

/** A stored report with its records in today's words, so an answer lapses with the record it was about. */
function refreshed(report: SecondReaderReport, today: readonly SecondReaderRecord[]): SecondReaderReport {
  const records = report.records.map((r) => {
    if (today.some((t) => t.text === r.text)) return r;
    const now = today.filter((t) => t.sourceId && t.sourceId === r.sourceId);
    return now.length === 1 ? { key: now[0].key, sourceId: now[0].sourceId, text: now[0].text } : r;
  });
  return { ...report, records };
}

export function carryForward<T extends ReadCheck>(input: {
  /** This check's own reading; undefined when the second reader did not run or did not answer. */
  fresh: SecondReading | undefined;
  hash: string;
  campaignKey: string;
  /** The stored checks, newest first. */
  checks: readonly T[];
  claims: readonly Claim[];
  verdicts: ReadonlyArray<Pick<VerdictRecord, "result">>;
  /** A stored check's notes, judged against today's records. */
  notesOf: (check: T) => SecondReaderNote[];
  /** Today's records, as the second reader would be given them. */
  records: readonly SecondReaderRecord[];
}): SecondReading | undefined {
  const read = input.checks.filter((c): c is T & { secondReader: SecondReading } => c.campaignKey === input.campaignKey && Boolean(c.secondReader));
  const before = read.find((c) => c.hash === input.hash);

  const kept: SecondReaderReport[] = [];
  /** Reports that were questions at some check of this text: they stay questions whenever their claim passes. */
  const askedBefore: SecondReaderReport[] = [];
  if (before) {
    const { reports, asked } = before.secondReader;
    const agreements = input.notesOf(before).filter((n) => n.kind === "agrees");
    reportIds(reports).forEach((id, i) => {
      const wasAsked = !asked || asked.includes(id);
      if (wasAsked) askedBefore.push(reports[i]);
      // An agreement whose claim passes today was settled by the record, not left unanswered.
      const stands = wasAsked || agreements.some((n) => samePlace(n, reports[i]));
      if (stands && !input.fresh?.reports.some((r) => samePlace(r, reports[i]))) kept.push(refreshed(reports[i], input.records));
    });
  }
  if (!input.fresh && !kept.length) return undefined;

  const reports = [...(input.fresh?.reports ?? []), ...kept];
  const ids = reportIds(reports);
  const reading: SecondReading = {
    model: input.fresh?.model ?? before!.secondReader.model,
    reports,
    unusable: input.fresh?.unusable ?? 0,
    dismissals: [],
    ...(kept.length ? { carried: ids.slice(ids.length - kept.length) } : {}),
    ...(input.fresh ? {} : { unanswered: true as const }),
  };

  const earlierAnswers: SecondReading["dismissals"] = [];
  reports.forEach((report, i) => {
    /** This question in a stored check: by place in the same text, by its words in another. */
    const find = (c: T & { secondReader: SecondReading }) => {
      const stored = c.secondReader;
      const storedIds = reportIds(stored.reports);
      const j = c.hash === input.hash ? stored.reports.findIndex((r) => samePlace(r, report)) : storedIds.indexOf(ids[i]);
      if (j < 0) return null;
      return { report: stored.reports[j], dismissal: stored.dismissals.find((d) => d.noteId === storedIds[j]), earlier: stored.earlierAnswers?.find((d) => d.noteId === storedIds[j]) };
    };
    const here = before && find(before);
    if (here?.dismissal && sameQuestion(here.report, report)) {
      reading.dismissals.push({ ...here.dismissal, noteId: ids[i] });
      return;
    }
    const last = here ?? read.map(find).find((x) => x !== null);
    const answer = last?.dismissal ?? last?.earlier;
    if (answer) earlierAnswers.push({ ...answer, noteId: ids[i] });
  });
  if (earlierAnswers.length) reading.earlierAnswers = earlierAnswers;
  const questions = new Set(secondReaderNotes(input.claims, input.verdicts, reading).flatMap((n) => (n.kind === "question" ? [n.id] : [])));
  reading.asked = ids.filter((id, i) => questions.has(id) || askedBefore.some((r) => samePlace(r, reports[i])));
  return reading;
}

/**
 * Questions a newer check of the same text has open and this check never asked. Approving from an older check must not
 * get around them (a re-check takes them over).
 */
export function unseenQuestions<T extends ReadCheck>(check: T, checks: readonly T[], notesOf: (check: T) => SecondReaderNote[]): SecondReaderNote[] {
  const newer = checks.slice(0, Math.max(0, checks.indexOf(check)));
  const newest = newer.find((c) => c.hash === check.hash && c.campaignKey === check.campaignKey && c.secondReader);
  if (!newest) return [];
  const mine = notesOf(check).filter((n) => n.kind === "question");
  return openQuestions(notesOf(newest)).filter((n) => !mine.some((m) => sameQuestion(m, n)));
}
