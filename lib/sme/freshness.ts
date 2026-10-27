import { routeOwner } from "@/data/owners";
import { overlaps } from "@/lib/dates";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import type { DateWindow, OperatingModel, Owner, Property, Source } from "@/lib/domain/schemas";

/**
 * Registry freshness as of a chosen date: the data-sources view of temporal authority. Pure and date-driven so the
 * page can slide the "as of" date and see which records lapse, which drafts become blocking and where rate coverage
 * runs out. Works on any registry (static or with demo overrides applied).
 */

export type FreshnessState = "lapsed" | "expiring" | "draft" | "scheduled" | "live";

export const FRESHNESS_META: Record<FreshnessState, { label: string; hint: string; rank: number }> = {
  lapsed: { label: "Lapsed", hint: "Publish window has ended but the record is still marked approved; renew or retire it.", rank: 0 },
  expiring: { label: "Expiring", hint: "Publish window ends within the look-ahead period.", rank: 1 },
  draft: { label: "Awaiting approval", hint: "Draft record; any claim that depends on it gets CLARIFY until the owner approves it.", rank: 2 },
  scheduled: { label: "Scheduled", hint: "Approved, but its publish window has not started yet.", rank: 3 },
  live: { label: "Live", hint: "Approved and inside its publish window.", rank: 4 },
};

export interface FreshnessItem {
  id: string;
  title: string;
  claimTypeLabel: string;
  inventoryId: string;
  state: FreshnessState;
  publishWindow: DateWindow;
  /** Days from the as-of date to the window end (negative once lapsed). */
  daysToEnd: number;
  /** Days from the as-of date to the window start (positive while scheduled). */
  daysToStart: number;
  ownerRole: string;
  ownerTeam: string;
}

export type CoverageState = "covered" | "draft_only" | "none";

export interface CoverageCell {
  month: string;
  approved: number;
  draft: number;
  state: CoverageState;
}

export interface CoverageRow {
  propertyId: string;
  propertyName: string;
  operatingModel: OperatingModel;
  region: string;
  /** Who is asked when a month has no approved rate (routed by operating model). */
  ownerRole: string;
  cells: CoverageCell[];
}

export interface FreshnessReport {
  asOf: string;
  horizonDays: number;
  counts: Record<FreshnessState, number> & { retired: number; total: number };
  /** Lapsed, expiring and draft records, most urgent first. */
  attention: FreshnessItem[];
  coverageMonths: string[];
  coverage: CoverageRow[];
}

interface FreshnessInput {
  sources: Source[];
  properties: Property[];
  owners: Owner[];
}

const DAY_MS = 86_400_000;
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

export function freshnessState(s: Pick<Source, "status" | "publishWindow">, asOf: string, horizonDays: number): FreshnessState | "retired" {
  if (s.status === "retired") return "retired";
  if (s.status === "draft") return "draft";
  if (s.publishWindow.end < asOf) return "lapsed";
  if (s.publishWindow.start > asOf) return "scheduled";
  return dayDiff(asOf, s.publishWindow.end) <= horizonDays ? "expiring" : "live";
}

/** "2026-11" → the inclusive window for that calendar month. */
export function monthWindow(month: string): DateWindow {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, "0")}` };
}

/** `count` calendar months as "YYYY-MM", starting `offset` months after the as-of month. */
export function monthsFrom(asOf: string, count: number, offset = 0): string[] {
  const [y, m] = asOf.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + offset + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export function freshnessReport(reg: FreshnessInput, asOf: string, horizonDays = 30, monthCount = 4): FreshnessReport {
  const ownerById = new Map(reg.owners.map((o) => [o.id, o]));
  const counts: FreshnessReport["counts"] = { lapsed: 0, expiring: 0, draft: 0, scheduled: 0, live: 0, retired: 0, total: reg.sources.length };
  const attention: FreshnessItem[] = [];

  for (const s of reg.sources) {
    const state = freshnessState(s, asOf, horizonDays);
    counts[state] += 1;
    if (state === "retired" || state === "live" || state === "scheduled") continue;
    // A draft whose window is already over can never be used; it is housekeeping, not a blocker.
    if (state === "draft" && s.publishWindow.end < asOf) continue;
    const owner = ownerById.get(s.ownerId);
    attention.push({
      id: s.id,
      title: s.title,
      claimTypeLabel: CLAIM_TYPE_LABEL[s.claimType],
      inventoryId: s.inventoryId,
      state,
      publishWindow: s.publishWindow,
      daysToEnd: dayDiff(asOf, s.publishWindow.end),
      daysToStart: dayDiff(asOf, s.publishWindow.start),
      ownerRole: owner?.role ?? s.ownerId,
      ownerTeam: owner?.team ?? "",
    });
  }

  attention.sort((a, b) => FRESHNESS_META[a.state].rank - FRESHNESS_META[b.state].rank || a.daysToEnd - b.daysToEnd || a.id.localeCompare(b.id));

  // Promotional emails sell future stays, so coverage starts with the month after the as-of date.
  const coverageMonths = monthsFrom(asOf, monthCount, 1);
  const coverage: CoverageRow[] = reg.properties.map((p) => {
    const rates = reg.sources.filter((s) => s.claimType === "rate" && s.scope.propertyIds.includes(p.id) && s.status !== "retired");
    const cells = coverageMonths.map((month) => {
      const mw = monthWindow(month);
      const inMonth = rates.filter((s) => overlaps(s.stayWindow ?? s.publishWindow, mw));
      const approved = inMonth.filter((s) => s.status === "approved").length;
      const draft = inMonth.filter((s) => s.status === "draft").length;
      return { month, approved, draft, state: approved > 0 ? "covered" : draft > 0 ? "draft_only" : "none" } satisfies CoverageCell;
    });
    const ownerId = routeOwner("rate", p.operatingModel);
    return {
      propertyId: p.id,
      propertyName: p.name,
      operatingModel: p.operatingModel,
      region: p.region,
      ownerRole: ownerById.get(ownerId)?.role ?? ownerId,
      cells,
    };
  });

  return { asOf, horizonDays, counts, attention, coverageMonths, coverage };
}
