import { clockTimeSpans, parseSchedule } from "@/lib/extract/details";
import { findDates } from "@/lib/extract/dates";
import { numbersWrittenIn } from "@/lib/extract/families";
import { formatDate } from "@/lib/dates";

/**
 * Deterministic guards for source linking (lib/link/decide.ts). The model proposes which record a sentence relies on;
 * these rules then insist that every figure the sentence states is in that record. Both sides are read with the same
 * parsers (numbers: `numbersWrittenIn`; times, days, around-the-clock wording: `parseSchedule`; dates: `findDates`), so a
 * figure counts the same way whether it is in the email or in the record. Generic English only; pure.
 */

/** The figures one text states. */
export interface Figures {
  /** Amounts, counts, percentages, multipliers, after times, dates and around-the-clock wording are removed. */
  numbers: number[];
  /** Clock times, in minutes after midnight. */
  times: number[];
  /** Days of the week named (0 = Sunday). */
  days: number[];
  /** Dates named: an exact date has start = end; "by Dec 15" has start null. */
  dates: Array<{ start: string | null; end: string }>;
  /** Around the clock ("24/7", "24-hour", "around the clock"). */
  allHours: boolean;
  /** Every day ("daily", "every night", "7 days a week"). */
  everyDay: boolean;
}

/** What a catalog entry states, for the guards: its figures, plus whether it says the thing is free or charged. */
export interface GuardData extends Omit<Figures, "dates"> {
  /** ISO dates the fact states (not the record's validity windows). */
  dates: string[];
  /** The fact says the thing is free, complimentary or included. */
  free: boolean;
  /** The fact says the thing carries a charge. */
  charged: boolean;
  /** False when the fact says the hotel does not offer the thing. */
  available: boolean;
}

/** Around-the-clock and every-day wording whose digits are not amounts ("24/7", "24-hour", "7 days a week"). */
const ALL_HOURS_WORDING = /\b24\s?\/\s?7\b|\b24[- ]hours?\b|\b24\s+hours(?:\s+a\s+day)?\b|\b(?:seven|7)\s+(?:days|nights)\s+a\s+week\b/gi;

/** "Free", "complimentary", "included", "at no charge", "on us" and the like. */
export const FREE_WORDING =
  /\b(?:free(?:\s+of\s+charge)?|complimentary|included|includes|inclusive|on\s+the\s+house|on\s+us|gratis|(?:at\s+)?no\s+(?:extra\s+|additional\s+)?(?:charge|cost|fee)s?|without\s+(?:charge|cost)|at\s+no\s+cost)\b/i;

/** Negation, once the free wording above is removed ("no pool", "not available", "isn't offered"). */
const NEGATION = /\b(?:no|not|never|none|without|cannot)\b|n't\b/i;

function blank(text: string, spans: Array<{ start: number; end: number }>): string {
  const chars = [...text];
  for (const s of spans) for (let i = s.start; i < s.end && i < chars.length; i++) chars[i] = " ";
  return chars.join("");
}

/** Every figure a text states. `reference` resolves dates without a year (the campaign's send date). */
export function figuresIn(text: string, reference: string): Figures {
  const schedule = parseSchedule(text);
  const dateHits = findDates(text, reference).filter((h) => !h.vague);
  const spans = [
    ...dateHits.map((h) => ({ start: h.start, end: h.end })),
    ...clockTimeSpans(text),
    ...[...text.matchAll(ALL_HOURS_WORDING)].map((m) => ({ start: m.index!, end: m.index! + m[0].length })),
  ];
  return {
    numbers: numbersWrittenIn(blank(text, spans)),
    times: [...new Set(schedule.times)],
    days: [...schedule.days],
    dates: dateHits.map((h) => ({ start: h.invalid ? h.endDate : h.startDate, end: h.endDate })),
    allHours: schedule.allHours,
    everyDay: schedule.everyDay,
  };
}

export const saysFree = (text: string) => FREE_WORDING.test(text);
export const saysNegation = (text: string) => NEGATION.test(text.replace(new RegExp(FREE_WORDING.source, "gi"), " "));

/** Combine several entries' guard data: a sentence may rely on up to three records together. */
export function unionGuard(all: GuardData[]): GuardData {
  return {
    numbers: [...new Set(all.flatMap((g) => g.numbers))],
    times: [...new Set(all.flatMap((g) => g.times))],
    days: [...new Set(all.flatMap((g) => g.days))],
    dates: [...new Set(all.flatMap((g) => g.dates))],
    allHours: all.some((g) => g.allHours),
    everyDay: all.some((g) => g.everyDay),
    free: all.some((g) => g.free),
    charged: all.some((g) => g.charged),
    available: all.every((g) => g.available),
  };
}

const DAY_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const clock = (m: number) => {
  const h = Math.floor(m / 60);
  const min = m % 60;
  if (m === 0) return "midnight";
  if (m === 720) return "noon";
  return `${h % 12 === 0 ? 12 : h % 12}${min ? `:${String(min).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

export interface GuardResult {
  /** (a) every number, time, day and date in the sentence is in the records. */
  figures: boolean;
  /** (b) "free" in the sentence is backed by a free fact, and no proposed fact carries a charge. */
  free: boolean;
  /** No proposed fact says the hotel does not offer the thing. */
  available: boolean;
  /**
   * Plain-language mismatches. Each one is a deterministic difference between the sentence and the records: a figure the
   * records lack, free against charged, or a thing offered against one the records say is not offered.
   */
  mismatches: string[];
}

/** Check one sentence (claim text with its context) against the union of the proposed entries' guard data. */
export function checkGuards(text: string, reference: string, guard: GuardData): GuardResult {
  const f = figuresIn(text, reference);
  const mismatches: string[] = [];
  for (const n of f.numbers) if (!guard.numbers.some((x) => Math.abs(x - n) < 0.005)) mismatches.push(`the sentence states ${n}, which the record does not`);
  if (!guard.allHours) for (const t of f.times) if (!guard.times.includes(t)) mismatches.push(`the sentence states ${clock(t)}, which the record does not`);
  if (f.allHours && !guard.allHours) mismatches.push("the sentence says around the clock, and the record does not");
  if (f.everyDay && !(guard.everyDay || guard.allHours)) mismatches.push("the sentence says every day, and the record does not");
  if (!(guard.everyDay || guard.allHours) && guard.days.length)
    for (const d of f.days) if (!guard.days.includes(d)) mismatches.push(`the sentence names ${DAY_NAME[d]}, which the record does not`);
  if (!(guard.everyDay || guard.allHours) && !guard.days.length && f.days.length) mismatches.push(`the sentence names ${f.days.map((d) => DAY_NAME[d]).join(", ")}, and the record names no days`);
  for (const d of f.dates) {
    const inside = guard.dates.some((x) => (d.start === null ? x === d.end : d.start <= x && x <= d.end));
    if (!inside) mismatches.push(`the sentence states ${d.start && d.start !== d.end ? `${formatDate(d.start)} to ${formatDate(d.end)}` : formatDate(d.end)}, which the record does not`);
  }
  const figures = mismatches.length === 0;
  let free = true;
  if (saysFree(text)) {
    if (guard.charged) {
      free = false;
      mismatches.push("the sentence says it is free or included, and the record says it is charged");
    } else if (!guard.free) {
      free = false;
      mismatches.push("the sentence says it is free or included, and the record does not");
    }
  }
  let available = true;
  if (!guard.available) {
    available = false;
    if (!saysNegation(text)) mismatches.push("the sentence offers it, and the record says it is not offered");
  }
  return { figures, free, available, mismatches };
}
