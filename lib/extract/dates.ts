import { addDays, isoDate, lastDayOfMonth } from "@/lib/dates";
import type { Region, Source } from "@/lib/domain/schemas";
import { PROMOTION_CUE, VAGUE_PERIOD_PATTERNS } from "@/data/lexicon";
import { escapeRegExp } from "./text";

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
const BOUND_CUE = "(?:valid\\s+(?:until|through|thru|till|by|to)|by|before|through|thru|until|till|ends?|ending)";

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
  /** True for vague validity periods ("all winter", "this weekend"). */
  vague?: boolean;
  /** A date-shaped bound whose calendar day is impossible; the endDate placeholder is never verified. */
  invalid?: boolean;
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

function parseNumeric(
  num1: string,
  num2: string,
  yearStr: string | undefined,
  reg: Region,
  ref: string,
): string | null {
  const n1 = Number(num1);
  const n2 = Number(num2);
  let month: number;
  let day: number;
  if (reg === "EU") {
    day = n1;
    month = n2;
  } else {
    month = n1;
    day = n2;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let year = yearStr ? Number(yearStr) : inferYear(month, day, ref);
  // Numeric dates are explicit calendar dates. Never silently turn 2/31 into 2/28.
  if (!yearStr && month === 2 && day === 29) {
    while (lastDayOfMonth(year, month) < day) year++;
  }
  if (day > lastDayOfMonth(year, month)) return null;
  return isoDate(year, month, day);
}

function hasOfferMention(text: string, sources?: Source[]): boolean {
  if (sources) {
    for (const src of sources) {
      if (src.claimType === "offer" || src.claimType === "loyalty_perk") {
        for (const term of src.matchTerms) {
          if (new RegExp(`(?<![\\w])${escapeRegExp(term)}(?![\\w])`, "i").test(text)) return true;
        }
      }
    }
  }
  return PROMOTION_CUE.test(text);
}

/** Find date expressions in one sentence. Offsets are relative to `text`. */
export function findDates(
  text: string,
  reference: string,
  options?: { region?: Region; sources?: Source[] },
): DateHit[] {
  const hits: DateHit[] = [];
  const taken: Array<[number, number]> = [];
  const free = (s: number, e: number) => !taken.some(([a, b]) => s < b && a < e);
  const add = (h: DateHit) => {
    if (!free(h.start, h.end)) return;
    taken.push([h.start, h.end]);
    hits.push(h);
  };

  const region: Region = options?.region ?? "US";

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

  // 1c. Numeric ranges: "12/18–1/3", "12/18 - 12/20"
  const numRange = new RegExp(`\\b(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}))?\\s*(?:–|—|-|to|through|thru|until|till)\\s*(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}))?(?![\\d:])`, "g");
  for (const m of text.matchAll(numRange)) {
    const [, n1a, n2a, ya, n1b, n2b, yb] = m;
    const s = parseNumeric(n1a, n2a, ya, region, reference);
    const endCand = parseNumeric(n1b, n2b, yb, region, reference);
    if (s && endCand) {
      const e = rollEnd(s, endCand);
      add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e });
    } else add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: reference, invalid: true });
  }

  // 1d. "between 12/18 and 1/3"
  const betweenNum = new RegExp(`\\bbetween\\s+(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}))?\\s+and\\s+(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}))?(?![\\d:])`, "gi");
  for (const m of text.matchAll(betweenNum)) {
    const [, n1a, n2a, ya, n1b, n2b, yb] = m;
    const s = parseNumeric(n1a, n2a, ya, region, reference);
    const endCand = parseNumeric(n1b, n2b, yb, region, reference);
    if (s && endCand) {
      const e = rollEnd(s, endCand);
      add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e });
    } else add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: reference, invalid: true });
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

  // 3. Bound phrases with month names: "by December 15", "valid until January 3", "ends Dec 1"
  const endOnly = new RegExp(`\\b${BOUND_CUE}\\s+(${MONTH_RE})\\s+${DAY}${YEAR}(?![\\d:])`, "gi");
  for (const m of text.matchAll(endOnly)) {
    const [, mo, d, y] = m;
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: mk(y ? Number(y) : undefined, monthNumber(mo), Number(d), reference) });
  }

  // 3b. EU order: "by 15 December", "valid until 15 December"
  const endOnlyDM = new RegExp(`\\b${BOUND_CUE}\\s+${DAY}\\s+(${MONTH_RE})${YEAR}`, "gi");
  for (const m of text.matchAll(endOnlyDM)) {
    const [, d, mo, y] = m;
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: mk(y ? Number(y) : undefined, monthNumber(mo), Number(d), reference) });
  }

  // 3c. Bound phrases with numeric dates: "valid until 12/31", "ends 12/31", "by 12/1"
  const endOnlyNum = new RegExp(`\\b${BOUND_CUE}\\s+(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}))?(?![\\d:])`, "gi");
  for (const m of text.matchAll(endOnlyNum)) {
    const [, n1, n2, y] = m;
    const endDate = parseNumeric(n1, n2, y, region, reference);
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: endDate ?? reference, ...(!endDate ? { invalid: true } : {}) });
  }

  // 3d. Holiday bounds: "through New Year's", "by New Year’s"
  const newYearBound = new RegExp(`\\b(?:through|thru|until|till|by)\\s+New Year(?:'s|’s)?\\b`, "gi");
  for (const m of text.matchAll(newYearBound)) {
    const refYear = Number(reference.slice(0, 4));
    const refMonth = Number(reference.slice(5, 7));
    const y = refMonth >= 10 ? refYear + 1 : refYear;
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: isoDate(y, 1, 1), inlineRole: "stay" });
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
  const throughMonth = new RegExp(`\\b(?:valid\\s+(?:until|through|thru|till|by|to)|through|thru|until|till)(?: the end of)?\\s+(${MONTH_RE})(?!\\s*\\d)\\b`, "gi");
  for (const m of text.matchAll(throughMonth)) {
    const [, e] = monthWindow(monthNumber(m[1]));
    add({ start: m.index!, end: m.index! + m[0].length, startDate: null, endDate: e });
  }

  // 5. Vague validity periods tied to an offer: "all winter", "this weekend", "all season", "through the holidays"
  if (hasOfferMention(text, options?.sources)) {
    const refYear = Number(reference.slice(0, 4));
    const refMonth = Number(reference.slice(5, 7));

    // 5a. "all winter"
    for (const m of text.matchAll(VAGUE_PERIOD_PATTERNS.winter)) {
      const y = refMonth <= 3 ? refYear - 1 : refYear;
      const s = isoDate(y, 12, 1);
      const e = isoDate(y + 1, 2, lastDayOfMonth(y + 1, 2));
      add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e, inlineRole: "stay", vague: true });
    }

    // 5b. "all season"
    for (const m of text.matchAll(VAGUE_PERIOD_PATTERNS.season)) {
      let s: string, e: string;
      if (refMonth >= 12 || refMonth <= 2) {
        const y = refMonth === 12 ? refYear : refYear - 1;
        s = isoDate(y, 12, 1);
        e = isoDate(y + 1, 2, lastDayOfMonth(y + 1, 2));
      } else if (refMonth >= 3 && refMonth <= 5) {
        s = isoDate(refYear, 3, 1);
        e = isoDate(refYear, 5, 31);
      } else if (refMonth >= 6 && refMonth <= 8) {
        s = isoDate(refYear, 6, 1);
        e = isoDate(refYear, 8, 31);
      } else {
        s = isoDate(refYear, 9, 1);
        e = isoDate(refYear, 11, 30);
      }
      add({ start: m.index!, end: m.index! + m[0].length, startDate: s, endDate: e, inlineRole: "stay", vague: true });
    }

    // 5c. "all year"
    for (const m of text.matchAll(VAGUE_PERIOD_PATTERNS.year)) {
      add({ start: m.index!, end: m.index! + m[0].length, startDate: isoDate(refYear, 1, 1), endDate: isoDate(refYear, 12, 31), vague: true });
    }

    // 5d. "through the holidays"
    for (const m of text.matchAll(VAGUE_PERIOD_PATTERNS.holidays)) {
      add({ start: m.index!, end: m.index! + m[0].length, startDate: isoDate(refYear, 12, 15), endDate: isoDate(refYear + 1, 1, 5), inlineRole: "stay", vague: true });
    }

    // 5e. Weekend calculations
    const refDate = new Date(`${reference}T00:00:00Z`);
    const dow = refDate.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
    let sat: string;
    let sun: string;
    if (dow === 6) {
      sat = reference;
      sun = addDays(reference, 1);
    } else if (dow === 0) {
      sat = addDays(reference, -1);
      sun = reference;
    } else {
      sat = addDays(reference, 6 - dow);
      sun = addDays(reference, 7 - dow);
    }

    // "stay this weekend" / "stays this weekend" (explicit stay role)
    for (const m of text.matchAll(VAGUE_PERIOD_PATTERNS.stayWeekend)) {
      add({ start: m.index!, end: m.index! + m[0].length, startDate: sat, endDate: sun, inlineRole: "stay", vague: false });
    }

    // "this weekend" (vague validity period)
    for (const m of text.matchAll(VAGUE_PERIOD_PATTERNS.weekend)) {
      add({ start: m.index!, end: m.index! + m[0].length, startDate: sat, endDate: sun, vague: true });
    }

    // "every weekend"
    for (const m of text.matchAll(VAGUE_PERIOD_PATTERNS.everyWeekend)) {
      add({ start: m.index!, end: m.index! + m[0].length, startDate: isoDate(refYear, 1, 1), endDate: isoDate(refYear, 12, 31), inlineRole: "stay", vague: true });
    }
  }

  return hits.sort((a, b) => a.start - b.start);
}

/** Booking vs. stay, from the closest cue word before the date (within the sentence). */
export function dateRole(before: string, inline?: "stay" | "booking"): "stay" | "booking" | "unknown" {
  if (inline) return inline;
  const window = before.slice(-45);
  const booking = [...window.matchAll(/\b(book|books|booked|booking|reserve|reserved|reservations?|purchase|valid|ends?|ending|expires?|expiring)\b/gi)].at(-1);
  const stay = [...window.matchAll(/\b(stay|stays|stayed|staying|nights?|check-?ins?|travel|arrive|arrivals?|visit)\b/gi)].at(-1);
  if (booking && (!stay || booking.index! > stay.index!)) return "booking";
  if (stay) return "stay";
  return "unknown";
}
