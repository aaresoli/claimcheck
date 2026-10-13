import { addDays, isoDate, lastDayOfMonth } from "@/lib/dates";

/** Date-expression parsing for the rule-based extractor. Month names are matched capitalized (as written in copy). */

const MONTHS: Array<[RegExp, number]> = [
  [/^Jan/, 1], [/^Feb/, 2], [/^Mar/, 3], [/^Apr/, 4], [/^May/, 5], [/^Jun/, 6],
  [/^Jul/, 7], [/^Aug/, 8], [/^Sep/, 9], [/^Oct/, 10], [/^Nov/, 11], [/^Dec/, 12],
];
export const MONTH_RE =
  "(?:Jan(?:uary|\\.)?|Feb(?:ruary|\\.)?|Mar(?:ch|\\.)?|Apr(?:il|\\.)?|May|June?|July?|Aug(?:ust|\\.)?|Sep(?:t(?:ember|\\.)?|\\.)?|Oct(?:ober|\\.)?|Nov(?:ember|\\.)?|Dec(?:ember|\\.)?)";
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?";
const YEAR = "(?:,?\\s+(\\d{4}))?";
const DASH = "\\s*(?:–|—|-|to|through|thru|until|till)\\s*";

export function monthNumber(name: string): number {
  for (const [re, n] of MONTHS) if (re.test(name)) return n;
  throw new Error(`Not a month: ${name}`);
}

export interface DateHit {
  start: number;
  end: number;
  /** Null when only an end date is stated ("book by Dec 15"). */
  startDate: string | null;
  endDate: string;
  /** Words inside the hit that imply a role ("January stays"). */
  inlineRole?: "stay" | "booking";
}

/**
 * Pick a year for a month/day so the date lands on or after (reference − 60 days).
 * Copy rarely states years; campaigns are about upcoming dates.
 */
export function inferYear(month: number, day: number, reference: string): number {
  const refYear = Number(reference.slice(0, 4));
  const floor = addDays(reference, -60);
  const candidate = isoDate(refYear, month, Math.min(day, lastDayOfMonth(refYear, month)));
  return candidate < floor ? refYear + 1 : refYear;
}

function mk(year: number | undefined, month: number, day: number, reference: string): string {
  const y = year ?? inferYear(month, day, reference);
  return isoDate(y, month, Math.min(day, lastDayOfMonth(y, month)));
}

function rollEnd(start: string, end: string): string {
  // "Dec 18 – Jan 3" without years: the end belongs to the following year.
  if (end >= start) return end;
  return `${Number(end.slice(0, 4)) + 1}${end.slice(4)}`;
}

/** Find date expressions in one sentence. Offsets are relative to `text`. */
export function findDates(text: string, reference: string): DateHit[] {
  const hits: DateHit[] = [];
  const taken: Array<[number, number]> = [];
  const free = (s: number, e: number) => !taken.some(([a, b]) => s < b && a < e);
  const add = (h: DateHit) => {
    if (!free(h.start, h.end)) return;
    taken.push([h.start, h.end]);
    hits.push(h);
  };

  // 1. "December 18 – January 3", "Dec 18-20", "December 18, 2026 to January 3, 2027"
  const rangeMD = new RegExp(`\\b(${MONTH_RE})\\s+${DAY}${YEAR}${DASH}(?:(${MONTH_RE})\\s+)?${DAY}${YEAR}(?![\\d:])`, "g");
  for (const m of text.matchAll(rangeMD)) {
    const [, m1, d1, y1, m2, d2, y2] = m;
    const mo1 = monthNumber(m1);
    const mo2 = m2 ? monthNumber(m2) : mo1;
    const s = mk(y1 ? Number(y1) : undefined, mo1, Number(d1), reference);
    const e = rollEnd(s, mk(y2 ? Number(y2) : y1 ? Number(y1) : undefined, mo2, Number(d2), reference));
    add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e });
  }

  // 1b. "between December 18 and January 3"
  const between = new RegExp(`\\bbetween\\s+(${MONTH_RE})\\s+${DAY}${YEAR}\\s+and\\s+(?:(${MONTH_RE})\\s+)?${DAY}${YEAR}(?![\\d:])`, "g");
  for (const m of text.matchAll(between)) {
    const [, m1, d1, y1, m2, d2, y2] = m;
    const s = mk(y1 ? Number(y1) : undefined, monthNumber(m1), Number(d1), reference);
    const e = rollEnd(s, mk(y2 ? Number(y2) : undefined, m2 ? monthNumber(m2) : monthNumber(m1), Number(d2), reference));
    add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e });
  }

  // 2. "18–20 December", "18 December – 3 January"
  const rangeDM = new RegExp(`\\b${DAY}(?:\\s+(${MONTH_RE}))?${DASH}${DAY}\\s+(${MONTH_RE})${YEAR}`, "g");
  for (const m of text.matchAll(rangeDM)) {
    const [, d1, m1, d2, m2, y] = m;
    const mo2 = monthNumber(m2);
    const mo1 = m1 ? monthNumber(m1) : mo2;
    const s = mk(y ? Number(y) : undefined, mo1, Number(d1), reference);
    const e = rollEnd(s, mk(y ? Number(y) : undefined, mo2, Number(d2), reference));
    add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e });
  }

  // 3. End-only dates: "by December 15", "through January 3", "until Jan 10"
  const endOnly = new RegExp(`\\b(?:by|before|through|thru|until|till|ends?|ending)\\s+(${MONTH_RE})\\s+${DAY}${YEAR}(?![\\d:])`, "g");
  for (const m of text.matchAll(endOnly)) {
    const [, mo, d, y] = m;
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: mk(y ? Number(y) : undefined, monthNumber(mo), Number(d), reference) });
  }
  // 3b. EU order: "by 15 December"
  const endOnlyDM = new RegExp(`\\b(?:by|before|through|thru|until|till)\\s+${DAY}\\s+(${MONTH_RE})${YEAR}`, "g");
  for (const m of text.matchAll(endOnlyDM)) {
    const [, d, mo, y] = m;
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: mk(y ? Number(y) : undefined, monthNumber(mo), Number(d), reference) });
  }

  // 4. Month-only expressions tied to stays: "January stays", "stays in December", "through December"
  const monthWindow = (mo: number): [string, string] => {
    const s = mk(undefined, mo, 1, reference);
    const y = Number(s.slice(0, 4));
    return [s, isoDate(y, mo, lastDayOfMonth(y, mo))];
  };
  const monthStays = new RegExp(`\\b(${MONTH_RE})\\s+(?:stays|getaways|nights|visits|trips)\\b`, "g");
  for (const m of text.matchAll(monthStays)) {
    const [s, e] = monthWindow(monthNumber(m[1]));
    add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e, inlineRole: "stay" });
  }
  const staysIn = new RegExp(`\\b(?:stays?|staying|visits?)\\s+(?:in|during|throughout)\\s+(${MONTH_RE})(?!\\s*\\d)\\b`, "g");
  for (const m of text.matchAll(staysIn)) {
    const [s, e] = monthWindow(monthNumber(m[1]));
    add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e, inlineRole: "stay" });
  }
  const throughMonth = new RegExp(`\\b(?:through|thru|until|till)(?: the end of)?\\s+(${MONTH_RE})(?!\\s*\\d)\\b`, "g");
  for (const m of text.matchAll(throughMonth)) {
    const [, e] = monthWindow(monthNumber(m[1]));
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: e });
  }

  return hits.sort((a, b) => a.start - b.start);
}

/** Booking vs. stay, from the closest cue word before the date (within the sentence). */
export function dateRole(before: string, inline?: "stay" | "booking"): "stay" | "booking" | "unknown" {
  if (inline) return inline;
  const window = before.slice(-45);
  const booking = [...window.matchAll(/\b(book|books|booked|booking|reserve|reserved|reservations?|purchase)\b/gi)].at(-1);
  const stay = [...window.matchAll(/\b(stay|stays|stayed|staying|nights?|check-?ins?|travel|arrive|arrivals?|visit)\b/gi)].at(-1);
  if (booking && (!stay || booking.index! > stay.index!)) return "booking";
  if (stay) return "stay";
  return "unknown";
}
