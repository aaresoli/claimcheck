import { addDays, windowDays } from "@/lib/dates";
import type { Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, DateWindow } from "@/lib/domain/schemas";
import { assessSource } from "@/lib/scope/assess";
import { judgeClaims } from "@/lib/verify/verify";
import { sendDateBreakpoints } from "./send-window";

/**
 * The authority plane: for which send dates *and* which stay periods is this email true?
 *
 * The send-window report (send-window.ts) moves one date and holds the stay period fixed. This moves both: send dates
 * run across, the first night of the stay runs up, and the stay keeps its length. The booking window is held, so no
 * email is sent after booking closes, and a stay that would be over before the email goes out is not a possible
 * campaign.
 *
 * A verdict changes only where a campaign date crosses the edge of a source's window (or of a date the copy states), so
 * between those dates it is constant, and the plane splits into rectangles. Each is judged once by the verifier. That
 * is exact, not a sample: tests/temporal/authority-plane.test.ts compares it with judging single days one by one.
 */
export interface AuthorityPlane {
  /** Send dates, as consecutive runs. */
  sends: DateWindow[];
  /** First nights of the stay, as consecutive runs. */
  stays: DateWindow[];
  /** Nights the stay window spans, held fixed. */
  stayDays: number;
  /** `cells[stay][send]`: the claims (indices) that don't pass there; null where the campaign isn't possible. */
  cells: Array<Array<number[] | null>>;
  /** Claims that pass nowhere on the plane: no date fixes them, so a cell counts as clean when only these fail. */
  never: number[];
  evaluations: number;
}

/** Runs of days that start at each point inside [range.start, range.end]. */
function runsFrom(points: Iterable<string>, range: DateWindow): DateWindow[] {
  const starts = [...new Set([range.start, ...points])].filter((d) => d >= range.start && d <= range.end).sort();
  return starts.map((start, i) => ({ start, end: i + 1 < starts.length ? addDays(starts[i + 1], -1) : range.end }));
}

/** First nights at which some verdict can change, for a stay of `days` days. */
function stayBreakpoints(claims: readonly Claim[], campaign: Campaign, registry: Registry, range: DateWindow, days: number): string[] {
  const points: string[] = [];
  /** The stay [y, y + days − 1] against a window: it starts before or after, ends before or after, its start or end. */
  const window = (w: { start?: string | null; end: string }) => {
    for (const edge of w.start ? [w.start, addDays(w.end, 1)] : [addDays(w.end, 1)]) points.push(edge, addDays(edge, 1 - days));
  };
  // A price tied to a month, or a benefit "when you book by …", is judged for bookings up to the day before its stay
  // ends (claimCampaign), so the stay's end also meets booking windows.
  const booking = (w: DateWindow) => {
    for (const edge of [w.start, addDays(w.end, 1)]) points.push(addDays(edge, 2 - days));
  };
  for (const s of registry.sources) {
    // A record that is out of scope or not approved backs nothing on any date.
    const a = assessSource(s, campaign, registry.participation);
    if (!a.inScope || !a.approved) continue;
    if (s.stayWindow) window(s.stayWindow);
    if (s.bookingWindow) booking(s.bookingWindow);
    if (s.claimType === "offer") for (const b of s.value.conditions?.blackout ?? []) window(b);
  }
  booking(campaign.bookingWindow);
  let months = false;
  for (const { value: v } of claims) {
    if (v.kind === "date_range" && !v.invalid) {
      window(v);
      points.push(addDays(v.end, 1 - days)); // the stated date reaches past the stay window (verify.ts, beyondCampaign)
    }
    if (v.kind === "money" && v.stayMonth) months = true;
  }
  if (months)
    for (let d = addDays(range.start, -days); d <= range.end; d = addDays(d, 1)) if (d.endsWith("-01")) points.push(d, addDays(d, 1 - days));
  return points;
}

export function authorityPlane(claims: Claim[], campaign: Campaign, registry: Registry, range: DateWindow): AuthorityPlane {
  const stayDays = windowDays(campaign.stayWindow);
  const lastSend = campaign.bookingWindow.end < range.end ? campaign.bookingWindow.end : range.end;
  const sendRange = { start: range.start, end: lastSend };
  const sends = lastSend < range.start ? [] : runsFrom(sendDateBreakpoints(registry, sendRange.start, sendRange.end, claims), sendRange);
  const stays = runsFrom(stayBreakpoints(claims, campaign, registry, range, stayDays), range);
  let evaluations = 0;
  const judged = stays.map((stay) =>
    sends.map((send): number[] | null => {
      const stayWindow = { start: stay.start, end: addDays(stay.start, stayDays - 1) };
      if (stayWindow.end < send.start) return null;
      evaluations++;
      const verdicts = judgeClaims(claims, { ...campaign, sendDate: send.start, stayWindow }, registry);
      return verdicts.flatMap((v, i) => (v.result === "PASS" ? [] : [i]));
    }),
  );
  const plane = merged(sends, stays, judged);
  const possible = plane.cells.flat().filter((c) => c !== null);
  const never = claims.map((_, i) => i).filter((i) => possible.length > 0 && possible.every((c) => c.includes(i)));
  return { ...plane, stayDays, never, evaluations };
}

/** Join neighbouring rows, then neighbouring columns, that hold the same results. */
function merged(sends: DateWindow[], stays: DateWindow[], cells: Array<Array<number[] | null>>): Pick<AuthorityPlane, "sends" | "stays" | "cells"> {
  const key = (c: number[] | null) => (c ? c.join(",") : "x");
  const join = (runs: DateWindow[], signature: (i: number) => string) => {
    const kept: Array<{ run: DateWindow; from: number }> = [];
    runs.forEach((run, i) => {
      const prev = kept.at(-1);
      if (prev && signature(prev.from) === signature(i)) prev.run = { start: prev.run.start, end: run.end };
      else kept.push({ run, from: i });
    });
    return kept;
  };
  const rows = join(stays, (r) => cells[r].map(key).join("|"));
  const cols = join(sends, (c) => rows.map((r) => key(cells[r.from][c])).join("|"));
  return { stays: rows.map((r) => r.run), sends: cols.map((c) => c.run), cells: rows.map((r) => cols.map((c) => cells[r.from][c.from])) };
}

const runAt = (runs: DateWindow[], date: string) => runs.findIndex((r) => r.start <= date && date <= r.end);

/** The claims that don't pass for one send date and first night; undefined off the plane, null when not possible. */
export function planeAt(plane: AuthorityPlane, sendDate: string, stayStart: string): number[] | null | undefined {
  return plane.cells[runAt(plane.stays, stayStart)]?.[runAt(plane.sends, sendDate)];
}

const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
/** The day of `run` closest to `date`. */
const closest = (run: DateWindow, date: string) => (date < run.start ? run.start : date > run.end ? run.end : date);

/**
 * The clean campaign dates nearest to the planned ones: every claim that can pass anywhere passes, and the send date and
 * the stay together move by the fewest days. Moving the send date is preferred at equal distance, because it disturbs
 * no guest-facing fact. Null when no pair of dates works.
 */
export function nearestCleanDates(plane: AuthorityPlane, campaign: Campaign): { sendDate: string; stayWindow: DateWindow; movedDays: number } | null {
  const never = new Set(plane.never);
  let best: { sendDate: string; stayStart: string; movedDays: number; stayMoved: number } | null = null;
  plane.stays.forEach((stay, r) =>
    plane.sends.forEach((send, c) => {
      const failing = plane.cells[r][c];
      if (!failing || failing.some((i) => !never.has(i))) return;
      const sendDate = closest(send, campaign.sendDate);
      const stayStart = closest(stay, campaign.stayWindow.start);
      const stayMoved = Math.abs(dayNumber(stayStart) - dayNumber(campaign.stayWindow.start));
      const movedDays = Math.abs(dayNumber(sendDate) - dayNumber(campaign.sendDate)) + stayMoved;
      if (!best || movedDays < best.movedDays || (movedDays === best.movedDays && stayMoved < best.stayMoved)) best = { sendDate, stayStart, movedDays, stayMoved };
    }),
  );
  if (!best) return null;
  const { sendDate, stayStart, movedDays } = best as { sendDate: string; stayStart: string; movedDays: number };
  return { sendDate, stayWindow: { start: stayStart, end: addDays(stayStart, plane.stayDays - 1) }, movedDays };
}
