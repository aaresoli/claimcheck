import { CLAIM_TYPE_LABEL, REASON_LABEL } from "@/lib/domain/labels";
import { findProperty, getOwner, staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, DateWindow, EmailDraft, EmailPart, ReasonCode, Source, SuggestedFix, Verdict } from "@/lib/domain/schemas";
import { extractClaims } from "@/lib/extract";
import { authorityPlane, nearestCleanDates, type AuthorityPlane } from "@/lib/temporal/authority-plane";
import { sendWindowReport } from "@/lib/temporal/send-window";
import { windowDays } from "@/lib/dates";
import { verifyClaims } from "@/lib/verify/verify";

/**
 * The time desk's engine: the product's own extractor and verifier, run in the browser on every keystroke and every day
 * the send date is dragged. Pure and free of Node, so the same function answers on the server (first paint), in the
 * page's Web Worker and in tests. It holds no rules of its own: verdicts come from `verifyClaims`, the strips from the
 * send-window report, the map from the authority plane.
 */

/** A change to an approved record, tried out on the desk only: nothing is saved, and the registry is not touched. */
export interface WhatIf {
  /** Records withdrawn by their owner. */
  retired?: string[];
  /** A new last day for one of a record's windows. */
  ends?: Record<string, Partial<Record<WindowName, string>>>;
  /** A new approved amount for a rate or fee. */
  amounts?: Record<string, number>;
}

export type WindowName = "publish" | "booking" | "stay";
const WINDOW_KEY = { publish: "publishWindow", booking: "bookingWindow", stay: "stayWindow" } as const;

export interface DeskInput {
  draft: EmailDraft;
  campaign: Campaign;
  /** The send date the copy was written for: "by Nov 20" keeps its year while the send date is dragged. */
  writtenFor: string;
  /** The calendar the desk shows; strips cover every send date in it up to the end of booking. */
  calendar: DateWindow;
  whatIf?: WhatIf;
}

export interface DeskSource {
  id: string;
  title: string;
  version: string;
  status: Source["status"];
  owner: string;
  windows: Array<{ name: WindowName; window: DateWindow; changed: boolean }>;
  /** Set for a rate or fee, whose amount can be changed on the desk. */
  amount?: { value: number; currency: string };
}

export interface DeskRun extends DateWindow {
  verdict: Verdict;
  reason: ReasonCode;
}

export interface DeskClaim {
  id: string;
  part: EmailPart;
  start: number;
  end: number;
  text: string;
  type: string;
  verdict: Verdict;
  reason: ReasonCode;
  reasonLabel: string;
  explanation: string;
  /** Row of the decision table that decided (first match wins). */
  rule: number | null;
  owner: string;
  action: string | null;
  fix: SuggestedFix;
  sources: DeskSource[];
  /** The verdict on every send date, as runs. */
  strip: DeskRun[];
}

export interface DeskResult {
  draft: EmailDraft;
  campaign: Campaign;
  claims: DeskClaim[];
  counts: Record<Verdict, number>;
  /** Send dates on which every claim that some date can fix passes; `next` when the planned date is outside them. */
  works: DateWindow | null;
  next: DateWindow | null;
  /** Claims no send date fixes. */
  stuck: number;
  records: number;
  ms: number;
}

export function applyWhatIf(registry: Registry, whatIf: WhatIf | undefined): Registry {
  const { retired = [], ends = {}, amounts = {} } = whatIf ?? {};
  if (!retired.length && !Object.keys(ends).length && !Object.keys(amounts).length) return registry;
  const sources = registry.sources.map((s): Source => {
    if (!retired.includes(s.id) && !(s.id in ends) && !(s.id in amounts)) return s;
    const next = { ...s, status: retired.includes(s.id) ? "retired" : s.status } as Source;
    for (const [name, end] of Object.entries(ends[s.id] ?? {}) as Array<[WindowName, string]>) {
      const w = s[WINDOW_KEY[name]];
      if (w) next[WINDOW_KEY[name]] = { start: w.start, end: end < w.start ? w.start : end };
    }
    if (s.id in amounts && (next.claimType === "rate" || next.claimType === "fee")) next.value = { ...next.value, amount: amounts[s.id] } as typeof next.value;
    return next;
  });
  return { ...registry, sources };
}

const claimsOf = (input: DeskInput, registry: Registry): Claim[] =>
  extractClaims(input.draft, { registry, campaign: { ...input.campaign, sendDate: input.writtenFor } });

function describeSource(s: Source, registry: Registry, whatIf: WhatIf | undefined): DeskSource {
  const windows = (Object.keys(WINDOW_KEY) as WindowName[]).flatMap((name) => {
    const window = s[WINDOW_KEY[name]];
    return window ? [{ name, window, changed: Boolean(whatIf?.ends?.[s.id]?.[name]) }] : [];
  });
  return {
    id: s.id,
    title: s.title,
    version: s.version,
    status: s.status,
    owner: getOwner(s.ownerId, registry).role,
    windows,
    ...((s.claimType === "rate" || s.claimType === "fee") && "amount" in s.value && typeof s.value.amount === "number"
      ? { amount: { value: s.value.amount, currency: String(s.value.currency) } }
      : {}),
  };
}

/** Days from `a` to `b`, never negative. */
const daysBetween = (a: string, b: string) => (b <= a ? 0 : windowDays({ start: a, end: b }) - 1);

export function runDesk(input: DeskInput, base: Registry = staticRegistry): DeskResult {
  const started = performance.now();
  const { draft, campaign, calendar, whatIf } = input;
  const registry = applyWhatIf(base, whatIf);
  const claims = claimsOf(input, registry);
  const verdicts = verifyClaims(claims, campaign, registry, draft);
  const report = sendWindowReport(claims, campaign, registry, {
    horizon: { before: daysBetween(calendar.start, campaign.sendDate), after: daysBetween(campaign.sendDate, calendar.end) },
  });
  const ms = performance.now() - started;

  const byId = new Map(registry.sources.map((s) => [s.id, s]));
  const counts: Record<Verdict, number> = { PASS: 0, CLARIFY: 0, ESCALATE: 0 };
  const described = claims.map((c, i): DeskClaim => {
    const v = verdicts[i];
    counts[v.result]++;
    const strip: DeskRun[] = [];
    for (const s of report.segments) {
      const last = strip.at(-1);
      if (last && last.verdict === s.results[i] && last.reason === s.reasons[i]) last.end = s.end;
      else strip.push({ start: s.start, end: s.end, verdict: s.results[i], reason: s.reasons[i] });
    }
    return {
      id: c.id,
      part: c.part,
      start: c.start,
      end: c.end,
      text: c.text,
      type: CLAIM_TYPE_LABEL[c.claimType],
      verdict: v.result,
      reason: v.reasonCode,
      reasonLabel: REASON_LABEL[v.reasonCode],
      explanation: v.explanation,
      rule: v.decision?.rule ?? null,
      owner: getOwner(v.ownerId, registry).role,
      action: v.nextSteps?.action ?? null,
      fix: v.fix,
      sources: v.matchedSourceIds.flatMap((id) => byId.get(id) ?? []).map((s) => describeSource(s, registry, whatIf)),
      strip,
    };
  });
  return { draft, campaign, claims: described, counts, works: report.window, next: report.nearest, stuck: report.persistent.length, records: registry.sources.length, ms };
}

export interface DeskPlane extends AuthorityPlane {
  nearest: ReturnType<typeof nearestCleanDates>;
  ms: number;
}

export function runDeskPlane(input: DeskInput, base: Registry = staticRegistry): DeskPlane {
  const started = performance.now();
  const registry = applyWhatIf(base, input.whatIf);
  const plane = authorityPlane(claimsOf(input, registry), input.campaign, registry, input.calendar);
  return { ...plane, nearest: nearestCleanDates(plane, input.campaign), ms: performance.now() - started };
}

/** The months the desk shows for a campaign: from six weeks before it is sent to the end of its stay, in whole months, at most ten. */
export function calendarFor(campaign: Campaign): DateWindow {
  const month = (iso: string, add: number) => {
    const at = Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 + add;
    return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}-01`;
  };
  const start = month(campaign.sendDate, Number(campaign.sendDate.slice(8)) > 14 ? -1 : -2);
  const last = [campaign.stayWindow.end, campaign.bookingWindow.end, campaign.sendDate].sort().at(-1)!;
  const end = [month(last, 1), month(start, 10)].sort()[0];
  return { start, end: new Date(Date.parse(`${end}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) };
}

/** The region a hotel's emails are judged under. */
export const regionOf = (propertyId: string) => findProperty(propertyId)?.region;
