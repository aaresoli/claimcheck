import { addDays } from "@/lib/dates";
import type { DateWindow, EmailDraft, EmailPart, Verdict } from "@/lib/domain/schemas";
import type { DeskClaim, DeskResult, DeskRun } from "./engine";

/**
 * What the desk can say between two answers from the engine. A claim's strip already holds its verdict for every send
 * date, so dragging the date needs no new check: the page reads the strips and stays with the pointer.
 */
export const runAt = (strip: DeskRun[], date: string): DeskRun | undefined => strip.find((r) => r.start <= date && date <= r.end);
export const verdictAt = (claim: DeskClaim, date: string): Verdict => runAt(claim.strip, date)?.verdict ?? claim.verdict;

export interface Outlook {
  /** Claims that pass on no send date: the wording or the record has to change. */
  stuck: DeskClaim[];
  /** Runs of send dates on which every other claim passes, in order. */
  works: DateWindow[];
}

export function outlookOf(claims: DeskClaim[]): Outlook {
  const stuck = claims.filter((c) => c.strip.every((r) => r.verdict !== "PASS"));
  const movable = claims.filter((c) => !stuck.includes(c));
  if (!movable.length) return { stuck, works: [] };
  const works: DateWindow[] = [];
  const starts = [...new Set(movable.flatMap((c) => c.strip.map((r) => r.start)))].sort();
  const last = movable[0].strip.at(-1)!.end;
  starts.forEach((start, i) => {
    if (!movable.every((c) => verdictAt(c, start) === "PASS")) return;
    const end = i + 1 < starts.length ? addDays(starts[i + 1], -1) : last;
    const prev = works.at(-1);
    if (prev && addDays(prev.end, 1) === start) prev.end = end;
    else works.push({ start, end });
  });
  return { stuck, works };
}

/** The day to move the send date to: the first working day after it, else the last one before. */
export function nextWorkingDay(works: DateWindow[], sendDate: string): string | null {
  return works.find((w) => w.start > sendDate)?.start ?? works.filter((w) => w.end < sendDate).at(-1)?.end ?? null;
}

/**
 * Claim positions after an edit, until the next check answers. Text before the edit keeps its place, text after it
 * moves with it, and a claim the edit touched loses its mark.
 */
export function carryRange(before: string, after: string, range: { start: number; end: number }): { start: number; end: number } | null {
  if (before === after) return range;
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < shorter - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  if (range.end <= head) return range;
  if (range.start >= before.length - tail) {
    const by = after.length - before.length;
    return { start: range.start + by, end: range.end + by };
  }
  return null;
}

/** The claim that was selected, in the next answer: a claim's id is its place in the text, which an edit before it moves. */
export function followClaim(id: string | null, before: Pick<DeskResult, "draft" | "claims">, after: Pick<DeskResult, "draft" | "claims">): string | null {
  const was = before.claims.find((c) => c.id === id);
  if (!was) return after.claims.some((c) => c.id === id) ? id : null;
  const at = carryRange(before.draft[was.part], after.draft[was.part], was);
  return after.claims.find((c) => c.part === was.part && c.start === at?.start && c.text === was.text)?.id ?? null;
}

export const PARTS: EmailPart[] = ["subject", "preheader", "body"];
export const sameDraft = (a: EmailDraft, b: EmailDraft) => PARTS.every((p) => a[p] === b[p]);
