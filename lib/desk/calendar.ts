import { addDays, windowDays } from "@/lib/dates";
import type { Campaign, DateWindow } from "@/lib/domain/schemas";

/** What the desk's calendar shows: the weeks in which the email could be sent, or the campaign to the end of its stay. */
export type CalendarView = "send" | "campaign";

const monthStart = (iso: string, add = 0) => {
  const at = Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 + add;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}-01`;
};

/**
 * The days around a campaign: from three weeks before the planned send date to ten days after booking closes, or, for the
 * whole campaign, whole months to the end of its stay. At most ten months either way.
 */
export function calendarFor(campaign: Campaign, view: CalendarView = "send"): DateWindow {
  const { sendDate, bookingWindow, stayWindow } = campaign;
  const [soonest, latest] = [addDays(sendDate, -21), addDays([sendDate, bookingWindow.end].sort()[1], 10)];
  const [start, end] = view === "send" ? [soonest, latest] : [monthStart(soonest), addDays(monthStart([latest, stayWindow.end].sort()[1], 1), -1)];
  return { start, end: [end, addDays(monthStart(start, 10), -1)].sort()[0] };
}

/** A calendar laid out left to right: every position is a percentage of its width, so nothing has to be measured. */
export interface Scale extends DateWindow {
  days: number;
  /** Day number from the start of the calendar; may fall outside it. */
  index: (iso: string) => number;
  dateAt: (index: number) => string;
  /** The left edge, the middle and the right edge of a day, clipped to the calendar. */
  left: (iso: string) => number;
  mid: (iso: string) => number;
  right: (iso: string) => number;
}

export function scaleOf(calendar: DateWindow): Scale {
  const days = windowDays(calendar);
  const index = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${calendar.start}T00:00:00Z`)) / 86_400_000);
  const pct = (at: number) => (Math.min(Math.max(at, 0), days) / days) * 100;
  return {
    ...calendar,
    days,
    index,
    dateAt: (i) => addDays(calendar.start, Math.min(Math.max(i, 0), days - 1)),
    left: (iso) => pct(index(iso)),
    mid: (iso) => pct(index(iso) + 0.5),
    right: (iso) => pct(index(iso) + 1),
  };
}

export interface Tick {
  date: string;
  /** A month's first day carries its name; a week's first day carries its number while the days are wide enough. */
  label?: string;
  kind: "month" | "week" | "day";
}

export function ticksOf(scale: Scale): Tick[] {
  const daily = scale.days <= 100;
  // A name needs about an eighth of the calendar; at its right edge there is no room for one.
  const roomForName = (i: number) => scale.days - i > scale.days / 8;
  const ticks: Tick[] = [];
  for (let i = 0; i < scale.days; i++) {
    const date = scale.dateAt(i);
    const day = Number(date.slice(8));
    // A calendar that opens inside a month names it at its edge, if there is room before the next name.
    if (day === 1 || (i === 0 && day < 26)) ticks.push({ date, kind: "month", ...(roomForName(i) ? { label: MONTHS[Number(date.slice(5, 7)) - 1] } : {}) });
    else if (day % 7 === 1 && i > 1) ticks.push({ date, kind: "week", ...(daily ? { label: String(day) } : {}) });
    else if (daily) ticks.push({ date, kind: "day" });
  }
  return ticks;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
