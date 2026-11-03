"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { brands } from "@/data/brands";
import { properties } from "@/data/properties";
import type { Scenario } from "@/data/scenarios";
import { rolloutAction } from "@/app/actions/rollout";
import type {
  RolloutCell,
  RolloutCheckResult,
  RolloutEmailCell,
  RolloutHotelSummary,
} from "@/lib/review/rollout";
import { STORAGE_KEY, initialState } from "@/components/review/state";
import { BrandChip } from "@/components/badges";
import { VerdictChip } from "@/components/verdict";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CLAIM_TYPE_LABEL, REASON_LABEL } from "@/lib/domain/labels";
import type { AudienceSegment, DateWindow, EliteTier, EmailDraft } from "@/lib/domain/schemas";
import { cn } from "@/lib/cn";

const inputClass =
  "h-10 w-full rounded-md border border-line-strong bg-paper px-3 text-sm text-ink shadow-xs focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30";
const textareaClass =
  "w-full rounded-md border border-line-strong bg-paper p-3 text-sm text-ink shadow-xs focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 font-mono text-xs";
const labelClass = "mb-1 block text-xs font-medium text-ink-soft";

const ELITE_TIERS: EliteTier[] = ["Silver", "Gold", "Platinum", "Titanium", "Ambassador"];

function exportCsv(result: RolloutCheckResult) {
  const escapeCol = (val: unknown) => `"${String(val ?? "").replace(/"/g, '""')}"`;

  const headers = [
    "Category",
    "Part / ID",
    "Claim Text / Check Label",
    "Type / Basis",
    "Passes",
    ...result.hotels.map(
      (h) => `${h.property.name} (${h.property.operatingModel === "managed" ? "Managed" : "Franchised"})`,
    ),
  ];

  const rows: string[][] = [];

  // Summary row
  rows.push([
    "Summary",
    "-",
    "Ready to Send as-is",
    "-",
    `${result.summary.readyHotelsCount} of ${result.summary.totalHotelsCount}`,
    ...result.hotels.map((h) => (h.readyToSend ? "Ready" : `${h.issuesCount} to fix`)),
  ]);

  // Claim rows
  for (const row of result.claimRows) {
    rows.push([
      "Claim",
      row.part,
      row.claimText,
      CLAIM_TYPE_LABEL[row.claimType] ?? row.claimType,
      `${row.passesCount} of ${row.totalHotels}`,
      ...result.hotels.map((h) => {
        const cell = row.cells[h.property.id];
        if (!cell || !cell.found) return "Not found at this hotel";
        return `${cell.verdict}: ${REASON_LABEL[cell.reasonCode] ?? cell.reasonCode}`;
      }),
    ]);
  }

  // Email check rows
  for (const row of result.emailCheckRows) {
    rows.push([
      "Email Check",
      row.checkId,
      row.label,
      row.basis,
      `${row.passesCount} of ${row.totalHotels}`,
      ...result.hotels.map((h) => {
        const cell = row.cells[h.property.id];
        if (!cell || !cell.found) return "Not found at this hotel";
        return cell.status === "pass" ? "PASS" : "FAIL";
      }),
    ]);
  }

  const csvContent = [headers.map(escapeCol).join(","), ...rows.map((r) => r.map(escapeCol).join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `rollout-check-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function RolloutClient({ scenarios }: { scenarios: Scenario[] }) {
  const defaultScenario = scenarios.find((s) => s.rolloutPreset) ?? scenarios[0];

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(defaultScenario.id);
  const [template, setTemplate] = useState<EmailDraft>({ ...defaultScenario.draft });
  const [sendDate, setSendDate] = useState<string>(defaultScenario.campaign.sendDate);
  const [bookingWindow, setBookingWindow] = useState<DateWindow>({ ...defaultScenario.campaign.bookingWindow });
  const [stayWindow, setStayWindow] = useState<DateWindow>({ ...defaultScenario.campaign.stayWindow });
  const [audience, setAudience] = useState<string>(defaultScenario.campaign.audience);
  const [audienceSegment, setAudienceSegment] = useState<AudienceSegment | undefined>(
    defaultScenario.campaign.audienceSegment ? { ...defaultScenario.campaign.audienceSegment } : undefined,
  );
  const [offerIntent, setOfferIntent] = useState<string>(defaultScenario.campaign.offerIntent);

  const initialHotelIds = properties
    .filter((p) => p.brandId === defaultScenario.campaign.brandId)
    .map((p) => p.id);
  const [selectedHotelIds, setSelectedHotelIds] = useState<string[]>(
    initialHotelIds.length ? initialHotelIds : properties.map((p) => p.id),
  );

  const [result, setResult] = useState<RolloutCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSelectScenario(scenario: Scenario) {
    setSelectedScenarioId(scenario.id);
    setTemplate({ ...scenario.draft });
    setSendDate(scenario.campaign.sendDate);
    setBookingWindow({ ...scenario.campaign.bookingWindow });
    setStayWindow({ ...scenario.campaign.stayWindow });
    setAudience(scenario.campaign.audience);
    setAudienceSegment(scenario.campaign.audienceSegment ? { ...scenario.campaign.audienceSegment } : undefined);
    setOfferIntent(scenario.campaign.offerIntent);

    const brandProps = properties.filter((p) => p.brandId === scenario.campaign.brandId).map((p) => p.id);
    setSelectedHotelIds(brandProps.length ? brandProps : properties.map((p) => p.id));
    setResult(null);
    setError(null);
  }

  function toggleHotel(id: string) {
    setSelectedHotelIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function selectAllHotels() {
    setSelectedHotelIds(properties.map((p) => p.id));
  }

  function selectBrandHotels(brandId: string) {
    const ids = properties.filter((p) => p.brandId === brandId).map((p) => p.id);
    setSelectedHotelIds(ids);
  }

  function handleRunCheck() {
    if (selectedHotelIds.length === 0) {
      setError("Please select at least one hotel.");
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const res = await rolloutAction({
          template,
          base: {
            sendDate,
            bookingWindow,
            stayWindow,
            audience,
            audienceSegment,
            offerIntent,
          },
          propertyIds: selectedHotelIds,
        });
        setResult(res);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Rollout check failed. Please check inputs.";
        setError(msg);
      }
    });
  }

  function handleOpenInReview(hotel: RolloutHotelSummary) {
    try {
      const reviewState = {
        ...initialState(hotel.campaign),
        draft: hotel.mergedDraft,
        draftOrigin: "pasted" as const,
        step: 1 as const,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reviewState));
    } catch {
      // client storage unavailable or blocked
    }
  }

  return (
    <div className="space-y-8">
      {/* Read-only notice */}
      <div
        role="region"
        aria-label="Simulation notice"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-4 py-3 text-xs text-ink-soft shadow-xs"
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">Read-only check:</span>
          <span>This simulation evaluates temporal authority, region legal checks, and amenity facts across hotels. It records no runtime state and never sends email.</span>
        </div>
        <Badge tone="neutral">Simulated</Badge>
      </div>

      {/* Template & Scenario Picker */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>1 · Email template &amp; demo presets</CardTitle>
              <p className="mt-1 text-xs text-muted">
                Choose a demo email scenario to see cross-hotel differences, or edit and paste your own copy.
              </p>
            </div>
            {scenarios.some((s) => s.rolloutPreset) && (
              <Badge tone="accent">Presets available</Badge>
            )}
          </div>
        </CardHeader>
        <CardBody className="space-y-6">
          {/* Preset scenarios list */}
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
              Demo scenarios
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {scenarios.map((s) => {
                const active = selectedScenarioId === s.id;
                const hotel = properties.find((p) => p.id === s.campaign.propertyId);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectScenario(s)}
                    aria-pressed={active}
                    className={cn(
                      "flex flex-col rounded-xl border p-3.5 text-left transition hover:-translate-y-0.5 hover:shadow-xs",
                      active ? "border-ink bg-paper ring-1 ring-ink" : "border-line bg-paper hover:border-line-strong",
                    )}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <BrandChip brandId={s.campaign.brandId} short />
                      <span className="text-[11px] text-muted">
                        {hotel?.city} · {s.campaign.region}
                      </span>
                      {s.rolloutPreset && (
                        <span className="rounded bg-accent/10 px-1.5 py-0.2 text-[10px] font-semibold text-accent">
                          Preset
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-ink">{s.title}</span>
                    <span className="mt-1 flex-1 text-[11px] leading-relaxed text-muted line-clamp-2">
                      {s.summary}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Merge token helper note */}
          <div className="rounded-lg border border-accent/20 bg-accent/5 p-3 text-xs text-ink-soft">
            <span className="font-semibold text-ink">Merge tokens:</span> Use{" "}
            <code className="rounded bg-paper px-1 py-0.5 text-ink ring-1 ring-line">
              {"{{hotel_name}}"}
            </code>{" "}
            and{" "}
            <code className="rounded bg-paper px-1 py-0.5 text-ink ring-1 ring-line">
              {"{{city}}"}
            </code>{" "}
            to personalize content per property. Unknown tokens remain untouched and will be reported in the check results.
          </div>

          {/* Draft fields */}
          <div className="grid gap-4">
            <div>
              <label htmlFor="template-subject" className={labelClass}>
                Subject line
              </label>
              <input
                id="template-subject"
                type="text"
                className={inputClass}
                value={template.subject}
                maxLength={500}
                onChange={(e) => setTemplate((t) => ({ ...t, subject: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="template-preheader" className={labelClass}>
                Preheader
              </label>
              <input
                id="template-preheader"
                type="text"
                className={inputClass}
                value={template.preheader}
                maxLength={500}
                onChange={(e) => setTemplate((t) => ({ ...t, preheader: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="template-body" className={labelClass}>
                Email body
              </label>
              <textarea
                id="template-body"
                rows={6}
                className={textareaClass}
                value={template.body}
                maxLength={50000}
                onChange={(e) => setTemplate((t) => ({ ...t, body: e.target.value }))}
              />
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Target Hotels selection */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>2 · Target hotels</CardTitle>
              <p className="mt-1 text-xs text-muted">
                Select properties to evaluate this campaign against. Operating model drives local owner routing.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={selectAllHotels}>
                Select all hotels
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardBody className="space-y-6">
          {brands.map((b) => {
            const brandProps = properties.filter((p) => p.brandId === b.id);
            if (!brandProps.length) return null;
            return (
              <div key={b.id} className="space-y-2">
                <div className="flex items-center justify-between border-b border-line pb-1">
                  <div className="flex items-center gap-2">
                    <BrandChip brandId={b.id} />
                    <span className="text-xs text-muted">({brandProps.length} hotels)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectBrandHotels(b.id)}
                    className="text-xs text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                  >
                    Select {b.shortName} only
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {brandProps.map((p) => {
                    const checked = selectedHotelIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={cn(
                          "flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition",
                          checked
                            ? "border-line-strong bg-canvas ring-1 ring-line-strong"
                            : "border-line bg-paper opacity-80 hover:border-line-strong",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 rounded border-line-strong text-accent focus:ring-accent"
                          checked={checked}
                          onChange={() => toggleHotel(p.id)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-ink truncate">{p.name}</span>
                          <span className="block text-[11px] text-muted">
                            {p.city} · {p.region} · {p.operatingModel === "managed" ? "Managed" : "Franchised"}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      {/* Campaign Parameters */}
      <Card>
        <CardHeader>
          <CardTitle>3 · Campaign parameters</CardTitle>
          <p className="mt-1 text-xs text-muted">
            Send date, booking and stay windows drive temporal validity. Audience eligibility applies to member perks.
          </p>
        </CardHeader>
        <CardBody className="grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="rollout-send-date" className={labelClass}>
              Send date
            </label>
            <input
              id="rollout-send-date"
              type="date"
              className={inputClass}
              value={sendDate}
              onChange={(e) => setSendDate(e.target.value)}
            />
          </div>

          <div>
            <label className={labelClass}>Booking window</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                id="rollout-booking-start"
                aria-label="Booking window start"
                type="date"
                className={inputClass}
                value={bookingWindow.start}
                onChange={(e) => setBookingWindow((w) => ({ ...w, start: e.target.value }))}
              />
              <input
                id="rollout-booking-end"
                aria-label="Booking window end"
                type="date"
                className={inputClass}
                value={bookingWindow.end}
                onChange={(e) => setBookingWindow((w) => ({ ...w, end: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Stay window</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                id="rollout-stay-start"
                aria-label="Stay window start"
                type="date"
                className={inputClass}
                value={stayWindow.start}
                onChange={(e) => setStayWindow((w) => ({ ...w, start: e.target.value }))}
              />
              <input
                id="rollout-stay-end"
                aria-label="Stay window end"
                type="date"
                className={inputClass}
                value={stayWindow.end}
                onChange={(e) => setStayWindow((w) => ({ ...w, end: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label htmlFor="rollout-audience" className={labelClass}>
              Audience description
            </label>
            <input
              id="rollout-audience"
              type="text"
              className={inputClass}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="rollout-segment" className={labelClass}>
              Audience segment
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                id="rollout-segment"
                className={inputClass}
                value={audienceSegment?.kind ?? "all_guests"}
                onChange={(e) => {
                  const val = e.target.value as "all_guests" | "members" | "min_tier";
                  if (val === "min_tier") {
                    setAudienceSegment({ kind: "min_tier", minTier: "Gold" });
                  } else if (val === "members") {
                    setAudienceSegment({ kind: "members" });
                  } else {
                    setAudienceSegment(undefined);
                  }
                }}
              >
                <option value="all_guests">All guests</option>
                <option value="members">Members</option>
                <option value="min_tier">Elite Tier</option>
              </select>
              {audienceSegment?.kind === "min_tier" ? (
                <select
                  aria-label="Minimum Elite Tier"
                  className={inputClass}
                  value={audienceSegment.minTier ?? "Gold"}
                  onChange={(e) =>
                    setAudienceSegment({
                      kind: "min_tier",
                      minTier: e.target.value as EliteTier,
                    })
                  }
                >
                  {ELITE_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {tier} &amp; above
                    </option>
                  ))}
                </select>
              ) : (
                <div />
              )}
            </div>
          </div>

          <div>
            <label htmlFor="rollout-intent" className={labelClass}>
              Offer intent
            </label>
            <input
              id="rollout-intent"
              type="text"
              className={inputClass}
              value={offerIntent}
              onChange={(e) => setOfferIntent(e.target.value)}
            />
          </div>
        </CardBody>
      </Card>

      {/* Action button & error */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Button
          size="md"
          onClick={handleRunCheck}
          disabled={isPending || selectedHotelIds.length === 0}
          className="px-6 font-semibold"
        >
          {isPending ? "Running rollout check…" : "Run rollout check across hotels"}
        </Button>
        {selectedHotelIds.length > 0 && (
          <span className="text-xs text-muted">
            {selectedHotelIds.length} {selectedHotelIds.length === 1 ? "hotel" : "hotels"} selected
          </span>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-escalate-line bg-escalate-soft p-3 text-xs text-escalate font-medium">
          {error}
        </div>
      )}

      {/* Results Section */}
      {result ? (
        <section aria-labelledby="rollout-results-title" className="space-y-4">
          {/* Header & Summary */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
            <div>
              <h2 id="rollout-results-title" className="text-xl font-bold tracking-tight text-ink">
                Ready to send as-is at {result.summary.readyHotelsCount} of {result.summary.totalHotelsCount} hotels
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Differences arise from hotel amenities, mandatory fees, opt-in enterprise campaigns, and regional legal rules.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => exportCsv(result)}>
                Export CSV
              </Button>
            </div>
          </div>

          {/* Unknown tokens alert if any */}
          {result.unknownTokens.length > 0 && (
            <div className="rounded-lg border border-clarify-line bg-clarify-soft p-3 text-xs text-clarify">
              <span className="font-semibold">Unknown merge tokens detected:</span>{" "}
              {result.unknownTokens.map((t) => `{{${t}}}`).join(", ")}. These were left untouched in the drafts.
            </div>
          )}

          {/* Grid Container: horizontally scrollable, never overflows 1024px */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Rollout check results table"
            className="w-full overflow-x-auto rounded-xl border border-line bg-paper shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <table className="w-full border-collapse text-left text-xs min-w-[760px]">
              <caption className="sr-only">
                Rollout check results across {result.hotels.length} hotels
              </caption>
              <thead>
                <tr className="border-b border-line bg-canvas">
                  <th scope="col" className="w-72 p-3 font-semibold text-ink sticky left-0 z-10 bg-canvas border-r border-line shadow-xs">
                    Aligned Claims &amp; Requirements
                  </th>
                  {result.hotels.map((h) => (
                    <th
                      key={h.property.id}
                      scope="col"
                      className="p-3 font-semibold text-ink min-w-[200px] border-r border-line last:border-r-0 align-top"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <BrandChip brandId={h.property.brandId} short />
                          <Badge tone={h.readyToSend ? "pass" : "clarify"}>
                            {h.readyToSend ? "Ready" : `${h.issuesCount} to fix`}
                          </Badge>
                        </div>
                        <div className="font-semibold text-xs text-ink">{h.property.name}</div>
                        <div className="text-[11px] text-muted">
                          {h.property.city} · {h.property.region} ·{" "}
                          {h.property.operatingModel === "managed" ? "Managed" : "Franchised"}
                        </div>
                        <div className="pt-1">
                          <Link
                            href="/review"
                            onClick={() => handleOpenInReview(h)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                          >
                            Open in Review →
                          </Link>
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {/* Claims rows */}
                {result.claimRows.map((row) => (
                  <tr key={row.key} className="hover:bg-canvas/50 transition-colors">
                    <th
                      scope="row"
                      className="p-3 font-normal sticky left-0 z-10 bg-paper border-r border-line hover:bg-canvas/80"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted ring-1 ring-line">
                            {row.part}
                          </span>
                          <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-soft ring-1 ring-line">
                            {CLAIM_TYPE_LABEL[row.claimType] ?? row.claimType}
                          </span>
                        </div>
                        <div className="font-medium text-ink text-xs line-clamp-2" title={row.claimText}>
                          &ldquo;{row.claimText}&rdquo;
                        </div>
                        <div className="text-[11px] text-muted">
                          Passes at {row.passesCount} of {row.totalHotels} hotels
                        </div>
                      </div>
                    </th>
                    {result.hotels.map((h) => {
                      const cell = row.cells[h.property.id] as RolloutCell;
                      return (
                        <td
                          key={h.property.id}
                          className="p-3 border-r border-line last:border-r-0 align-top"
                        >
                          {cell && cell.found ? (
                            <details className="group relative inline-block text-left w-full">
                              <summary className="cursor-pointer list-none rounded-md p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent hover:bg-canvas/80 transition-colors">
                                <div className="space-y-1">
                                  <VerdictChip verdict={cell.verdict} size="sm" />
                                  <span className="block text-[11px] text-ink-soft leading-tight">
                                    {REASON_LABEL[cell.reasonCode] ?? cell.reasonCode}
                                  </span>
                                </div>
                              </summary>
                              <div className="absolute left-0 z-30 mt-1 w-64 rounded-lg border border-line bg-paper p-3 text-xs shadow-lg space-y-1.5 ring-1 ring-line">
                                <p className="font-medium text-ink leading-relaxed">{cell.explanation}</p>
                                <div className="text-[11px] text-muted pt-1 border-t border-line">
                                  <span className="font-semibold text-ink-soft">Owner:</span> {cell.ownerRole}
                                </div>
                                {cell.sourceTitles.length > 0 && (
                                  <div className="text-[11px] text-muted">
                                    <span className="font-semibold text-ink-soft">Sources:</span>{" "}
                                    {cell.sourceTitles.join(", ")}
                                  </div>
                                )}
                              </div>
                            </details>
                          ) : (
                            <span className="text-[11px] text-muted italic">
                              Not found at this hotel
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {/* Email-level checks separator header */}
                <tr className="bg-canvas border-t-2 border-line">
                  <th
                    colSpan={1 + result.hotels.length}
                    scope="colgroup"
                    className="p-2.5 font-semibold text-xs tracking-wider text-muted uppercase"
                  >
                    Email-level requirements
                  </th>
                </tr>

                {/* Email-level check rows */}
                {result.emailCheckRows.map((row) => (
                  <tr key={row.key} className="hover:bg-canvas/50 transition-colors">
                    <th
                      scope="row"
                      className="p-3 font-normal sticky left-0 z-10 bg-paper border-r border-line hover:bg-canvas/80"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted ring-1 ring-line">
                            {row.basis}
                          </span>
                        </div>
                        <div className="font-medium text-ink text-xs">{row.label}</div>
                        <div className="text-[11px] text-muted">
                          Passes at {row.passesCount} of {row.totalHotels} hotels
                        </div>
                      </div>
                    </th>
                    {result.hotels.map((h) => {
                      const cell = row.cells[h.property.id] as RolloutEmailCell;
                      return (
                        <td
                          key={h.property.id}
                          className="p-3 border-r border-line last:border-r-0 align-top"
                        >
                          {cell && cell.found ? (
                            <details className="group relative inline-block text-left w-full">
                              <summary className="cursor-pointer list-none rounded-md p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent hover:bg-canvas/80 transition-colors">
                                <div className="space-y-1">
                                  <VerdictChip verdict={cell.verdict} size="sm" />
                                  <span className="block text-[11px] text-ink-soft leading-tight">
                                    {cell.status === "pass" ? "Compliant" : "Missing / non-compliant"}
                                  </span>
                                </div>
                              </summary>
                              <div className="absolute left-0 z-30 mt-1 w-64 rounded-lg border border-line bg-paper p-3 text-xs shadow-lg space-y-1.5 ring-1 ring-line">
                                <p className="font-medium text-ink leading-relaxed">{cell.detail}</p>
                                <div className="text-[11px] text-muted pt-1 border-t border-line">
                                  <span className="font-semibold text-ink-soft">Owner:</span> {cell.ownerRole}
                                </div>
                                {cell.sourceTitles.length > 0 && (
                                  <div className="text-[11px] text-muted">
                                    <span className="font-semibold text-ink-soft">Sources:</span>{" "}
                                    {cell.sourceTitles.join(", ")}
                                  </div>
                                )}
                              </div>
                            </details>
                          ) : (
                            <span className="text-[11px] text-muted italic">
                              Not evaluated
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        /* Empty state before first run */
        <div className="rounded-xl border border-dashed border-line-strong p-12 text-center bg-paper/50">
          <h3 className="text-base font-semibold text-ink">Ready to verify rollout across hotels</h3>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted">
            Configure your campaign template, select target hotels, and run the check. The resulting grid aligns every claim and email-level requirement side-by-side.
          </p>
          <div className="mt-5">
            <Button size="md" onClick={handleRunCheck} disabled={isPending || selectedHotelIds.length === 0}>
              {isPending ? "Running check…" : "Run rollout check now"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
