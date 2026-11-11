"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { InventoryEntry, InventoryLevel } from "@/lib/domain/schemas";
import { LEVELS_META, type InspectableRecord, type InventoryBreakdown } from "@/lib/sme/pack";
import { cn } from "@/lib/cn";
import { EmptyState } from "@/components/empty-state";
import { CONNECTION_PROPOSAL_NOTE } from "@/lib/sme/control-matrix";

/** Connection codes are protocol acronyms: show them in capitals without uppercasing in CSS. */
const CONNECTION_LABEL: Record<string, string> = { mcp: "MCP", api: "API" };

function statusTone(status: InspectableRecord["status"]) {
  return status === "approved" || status === "opted_in" || status === "active"
    ? "text-pass"
    : status === "draft"
      ? "text-clarify"
      : status === "declined"
        ? "text-escalate"
        : "text-muted";
}

const recordHay = (r: InspectableRecord) => `${r.id} ${r.title} ${r.summary} ${r.scopeLabel} ${r.kindLabel}`.toLowerCase();
const entryHay = (e: InventoryEntry) => `${e.id} ${e.name} ${e.ownerRole} ${e.scope} ${e.whyNeeded} ${e.productionAnalog} ${e.backs.join(" ")}`.toLowerCase();

/** "29 approved · 4 draft · 1 retired · 5 public citations". */
function StatusLine({ breakdown: b, className }: { breakdown: InventoryBreakdown; className?: string }) {
  const parts: Array<{ label: string; dot?: string }> = [];
  if (b.approvedCount > 0) parts.push({ label: `${b.approvedCount} approved`, dot: "bg-pass" });
  if (b.draftCount > 0) parts.push({ label: `${b.draftCount} draft`, dot: "bg-clarify" });
  if (b.retiredCount > 0) parts.push({ label: `${b.retiredCount} retired`, dot: "bg-line-strong" });
  if (b.optedInCount > 0) parts.push({ label: `${b.optedInCount} opted in`, dot: "bg-pass" });
  if (b.declinedCount > 0) parts.push({ label: `${b.declinedCount} declined`, dot: "bg-escalate" });
  if (b.nonSourceLabel) parts.push({ label: b.nonSourceLabel });
  if (b.publicCount > 0) parts.push({ label: `${b.publicCount} cite public law` });
  if (b.overrideCount > 0) parts.push({ label: `${b.overrideCount} changed in this demo` });
  if (parts.length === 0) return null;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-soft", className)}>
      {parts.map((p) => (
        <span key={p.label} className="inline-flex items-center gap-1.5">
          {p.dot && <span aria-hidden className={cn("size-2 rounded-full", p.dot)} />}
          {p.label}
        </span>
      ))}
    </p>
  );
}

function RecordInspectorTable({ records, total, query }: { records: InspectableRecord[]; total: number; query: string }) {
  return (
    <div className="border-t border-line">
      {query && (
        <p className="bg-accent-soft/60 px-5 py-2 text-[13px] text-ink-soft">
          Showing {records.length} of {total} records matching &ldquo;{query}&rdquo;
        </p>
      )}
      <div className="max-h-[28rem] overflow-auto" tabIndex={0} role="region" aria-label="Matching records table">
        <table className="w-full min-w-[760px] text-left text-[13px]">
          <thead className="font-label sticky top-0 z-10 border-y border-line bg-canvas text-xs text-muted">
            <tr>
              <th className="px-5 py-2.5 font-medium">Record</th>
              <th className="px-3 py-2.5 font-medium">Value</th>
              <th className="px-3 py-2.5 font-medium">Scope and dates</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-5 py-2.5 font-medium">Source basis</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line bg-paper">
            {records.map((r) => (
              <tr key={`${r.kind}-${r.id}`} className="align-top">
                <td className="px-5 py-3">
                  <p className="font-medium text-ink">{r.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{r.kindLabel}</p>
                </td>
                <td className="max-w-xs px-3 py-3 leading-5 text-ink-soft">{r.summary}</td>
                <td className="px-3 py-3 leading-5 text-ink-soft">
                  <p>{r.scopeLabel}</p>
                  <p className="text-xs text-muted">{r.windowLabel}</p>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <span className={cn("font-medium", statusTone(r.status))}>{r.statusLabel}</span>
                  {r.overridden && <span className="block text-xs text-accent">Changed in this demo</span>}
                </td>
                <td className="max-w-xs px-5 py-3 leading-5 text-ink-soft">
                  <span className="text-xs font-medium text-ink">{r.provenanceKind === "PUBLIC" ? "Public source" : "Sample"}</span>
                  <p className="text-xs leading-5">{r.provenanceDetail}</p>
                  {r.provenanceKind === "PUBLIC" && r.citationUrl && (
                    <a href={r.citationUrl} target="_blank" rel="noreferrer" className="mt-0.5 inline-block text-xs text-accent hover:underline">
                      Read the source ↗
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function registryHrefFor(entry: InventoryEntry, breakdown: InventoryBreakdown) {
  if (breakdown.registrySourceCount > 0) return `/sources?inventory=${entry.id}`;
  if (entry.id === "INV-PAST-EMAILS" || entry.id === "INV-VOICE") return "/brand";
  return null;
}

function SourceRow({
  entry,
  breakdown,
  expanded,
  onToggle,
  records,
  query,
}: {
  entry: InventoryEntry;
  breakdown: InventoryBreakdown;
  expanded: boolean;
  onToggle: () => void;
  records: InspectableRecord[];
  query: string;
}) {
  const href = registryHrefFor(entry, breakdown);
  const n = breakdown.totalRecords;
  const panelId = `${entry.id}-panel`;
  const decides = breakdown.authorityBacks;
  const overrides = breakdown.authorityModifies;

  return (
    <li id={entry.id} className={cn("scroll-mt-24", expanded && "bg-canvas/40")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="grid w-full gap-x-6 gap-y-1.5 px-5 py-4 text-left transition-colors hover:bg-canvas md:grid-cols-[15rem_1fr_6.5rem]"
      >
        <span className="min-w-0">
          <span className="block font-semibold text-ink">{entry.name}</span>
          <span className="mt-0.5 block text-[13px] text-muted">{entry.ownerRole}</span>
        </span>
        <span className="min-w-0">
          <span className={cn("block text-[15px] leading-6 text-ink-soft", !expanded && "line-clamp-2")}>{entry.whyNeeded}</span>
          <StatusLine breakdown={breakdown} className="mt-2" />
        </span>
        <span className="flex items-start justify-between gap-2 md:justify-end">
          <span className="text-[13px] text-ink-soft tabular-nums">
            <span className="text-base font-semibold text-ink">{n}</span> records
          </span>
          <span aria-hidden className={cn("mt-0.5 text-muted transition-transform", expanded && "rotate-180")}>
            ▾
          </span>
        </span>
      </button>

      {expanded && (
        <div id={panelId} className="border-t border-line bg-paper">
          <div className="grid gap-x-8 gap-y-5 px-5 py-5 lg:grid-cols-[1fr_1fr]">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm leading-6">
              {(
                [
                  ["Scope", entry.scope],
                  ["Refreshed", entry.refreshCadence],
                  ["Production analog (proposal)", entry.productionAnalog],
                  ["Connection (proposal)", entry.connection.toUpperCase()],
                  ["Sample modeled on", entry.publicBasis],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[13px] font-medium text-muted">{label}</dt>
                  <dd className="mt-0.5 text-ink-soft">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="space-y-4 text-sm">
              <div>
                <p className="text-[13px] font-medium text-muted">Checks these claims</p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {entry.backs.map((b) => (
                    <li key={b} className="rounded-md bg-canvas px-2 py-0.5 text-[13px] text-ink-soft ring-1 ring-line ring-inset">
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
              {(decides.length > 0 || overrides.length > 0) && (
                <div>
                  <p className="text-[13px] font-medium text-muted">Place in the authority map</p>
                  <ul className="mt-1.5 space-y-1 text-ink-soft">
                    {decides.map((a) => (
                      <li key={`b-${a.category}`}>
                        Final word on <a href="#authority-h" className="font-medium text-ink hover:text-accent hover:underline">{a.label}</a>
                        {a.checkedFirst && <span className="text-muted"> (checked first, overrides everything)</span>}
                      </li>
                    ))}
                    {overrides.map((a) => (
                      <li key={`m-${a.category}`}>
                        Can override <a href="#authority-h" className="font-medium text-ink hover:text-accent hover:underline">{a.label}</a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {href && (
                <Link href={href} className="inline-flex text-sm font-medium text-accent hover:underline">
                  {href === "/brand" ? "Open in brand examples →" : "Open these records in the registry →"}
                </Link>
              )}
            </div>
          </div>
          {n > 0 && <RecordInspectorTable records={records} total={n} query={query} />}
        </div>
      )}
    </li>
  );
}

export function InventoryExplorer({ entries, breakdowns }: { entries: InventoryEntry[]; breakdowns: Record<string, InventoryBreakdown> }) {
  const [levelFilter, setLevelFilter] = useState<"all" | InventoryLevel>("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "matrix">("list");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const query = search.trim().toLowerCase();

  // Links to "#<inventory id>" elsewhere on the page open that row, clearing any filter that would hide it.
  useEffect(() => {
    const ids = new Set(entries.map((e) => e.id));
    const openFromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!ids.has(id)) return;
      setLevelFilter("all");
      setSearch("");
      setViewMode("list");
      setExpandedIds((prev) => new Set(prev).add(id));
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [entries]);

  /** Entries that match the filters; with a query, also which records inside matched. */
  const matches = useMemo(() => {
    return entries.flatMap((e) => {
      if (levelFilter !== "all" && e.level !== levelFilter) return [];
      const all = breakdowns[e.id]?.records ?? [];
      if (!query) return [{ entry: e, records: all, recordHit: false }];
      const hitRecords = all.filter((r) => recordHay(r).includes(query));
      const entryHit = entryHay(e).includes(query);
      if (!entryHit && hitRecords.length === 0) return [];
      // An entry-level hit shows all records; a record-only hit narrows the table to the matching records.
      return [{ entry: e, records: entryHit && hitRecords.length === 0 ? all : hitRecords, recordHit: hitRecords.length > 0 }];
    });
  }, [entries, breakdowns, levelFilter, query]);

  const matchedRecordCount = query ? matches.reduce((acc, m) => acc + (m.recordHit ? m.records.length : 0), 0) : 0;

  const isExpanded = (id: string, recordHit: boolean) => expandedIds.has(id) !== (Boolean(query) && recordHit);
  const toggle = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allExpanded = matches.length > 0 && matches.every((m) => isExpanded(m.entry.id, m.recordHit));
  const setAll = (open: boolean) => setExpandedIds(new Set(open ? matches.filter((m) => !(query && m.recordHit)).map((m) => m.entry.id) : matches.filter((m) => query && m.recordHit).map((m) => m.entry.id)));

  const updateSearch = (v: string) => {
    setSearch(v);
    setExpandedIds(new Set());
  };

  const tabs = [
    ["all", "All", entries.length],
    ...LEVELS_META.map((l) => [l.level, l.title.replace(/ sources$/, ""), entries.filter((e) => e.level === l.level).length] as const),
  ] as const;

  const segBtn = (active: boolean) =>
    cn("rounded-full border px-3 py-1.5 text-sm", active ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-soft hover:bg-canvas");

  return (
    <div className="space-y-6">
      <p className="text-sm text-ink-soft">{CONNECTION_PROPOSAL_NOTE}</p>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1" role="group" aria-label="Filter by level">
          {tabs.map(([val, label, count]) => (
            <button key={val} type="button" onClick={() => setLevelFilter(val)} aria-pressed={levelFilter === val} className={segBtn(levelFilter === val)}>
              {label} <span className="text-muted tabular-nums">{count}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === "list" && matches.length > 0 && (
            <button type="button" onClick={() => setAll(!allExpanded)} className="h-9 px-2 text-sm font-medium text-accent hover:underline">
              {allExpanded ? "Collapse all" : "Expand all"}
            </button>
          )}
          <label htmlFor="inv-search" className="sr-only">
            Search data sources and records
          </label>
          <input
            id="inv-search"
            type="search"
            value={search}
            onChange={(e) => updateSearch(e.target.value)}
            placeholder="Search sources and records"
            className="h-9 w-64 rounded-lg border border-control bg-paper px-3 text-sm text-ink placeholder:text-muted"
          />
          <div role="tablist" aria-label="Layout" className="inline-flex overflow-hidden rounded-md border border-line-strong [&>*+*]:border-l [&>*+*]:border-line-strong">
            {(
              [
                ["list", "List"],
                ["matrix", "Table"],
              ] as const
            ).map(([val, label]) => (
              <button key={val} role="tab" type="button" aria-selected={viewMode === val} onClick={() => setViewMode(val)} className={cn("px-3 py-1.5 text-sm", viewMode === val ? "bg-accent-soft text-accent" : "text-ink-soft hover:bg-canvas")}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {query && matches.length > 0 && (
        <p className="text-sm text-ink-soft">
          {matches.length} source{matches.length === 1 ? "" : "s"} match
          {matchedRecordCount > 0 && (
            <>
              , including {matchedRecordCount} record{matchedRecordCount === 1 ? "" : "s"} (opened below)
            </>
          )}
          .
        </p>
      )}

      {matches.length === 0 ? (
        <EmptyState title="No data sources or records match">Try a hotel, an offer name or a regulation, or clear the search.</EmptyState>
      ) : viewMode === "matrix" ? (
        <div className="overflow-x-auto rounded-xl border border-line bg-paper" tabIndex={0} role="region" aria-label="Source inventory matrix table">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="font-label border-y border-line bg-canvas text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-3 py-3 font-medium">Owner and refresh</th>
                <th className="px-3 py-3 font-medium">Without it</th>
                <th className="px-3 py-3 font-medium">Production analog and connection (proposal)</th>
                <th className="px-4 py-3 text-right font-medium">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {matches.map(({ entry: e }) => (
                <tr key={e.id} className="align-top">
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-ink">{e.name}</p>
                    <p className="mt-0.5 text-[13px] text-muted capitalize">{e.level}</p>
                  </td>
                  <td className="px-3 py-3.5 text-[13px] leading-5">
                    <p className="text-ink">{e.ownerRole}</p>
                    <p className="mt-0.5 text-muted">{e.refreshCadence}</p>
                  </td>
                  <td className="max-w-sm px-3 py-3.5 text-[13px] leading-5 text-ink-soft">{e.whyNeeded}</td>
                  <td className="px-3 py-3.5 text-[13px] leading-5 text-ink-soft">{e.productionAnalog}<span className="block font-label font-medium">{CONNECTION_LABEL[e.connection] ?? e.connection}</span></td>
                  <td className="px-4 py-3.5 text-right font-semibold text-ink tabular-nums">{breakdowns[e.id].totalRecords}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-10">
          {LEVELS_META.map(({ level, title, blurb }) => {
            const tier = matches.filter((m) => m.entry.level === level);
            if (tier.length === 0) return null;
            const tierRecords = tier.reduce((acc, m) => acc + (breakdowns[m.entry.id]?.totalRecords ?? 0), 0);
            return (
              <section key={level} aria-labelledby={`level-${level}`} id={`section-${level}`}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <h3 id={`level-${level}`} className="scroll-mt-24 text-lg font-semibold text-ink">
                    {title}
                  </h3>
                  <p className="text-sm text-muted tabular-nums">
                    {tier.length} source{tier.length === 1 ? "" : "s"} · {tierRecords} records
                  </p>
                </div>
                <p className="mb-4 max-w-3xl text-[15px] leading-6 text-ink-soft">{blurb}</p>
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-paper">
                  {tier.map((m) => (
                    <SourceRow
                      key={m.entry.id}
                      entry={m.entry}
                      breakdown={breakdowns[m.entry.id]}
                      expanded={isExpanded(m.entry.id, m.recordHit)}
                      onToggle={() => toggle(m.entry.id)}
                      records={m.records}
                      query={query && m.recordHit ? search.trim() : ""}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
