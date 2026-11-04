"use client";

import { useState } from "react";
import { owners } from "@/data/owners";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import { formatWindow } from "@/lib/dates";
import type { ClaimType, Source } from "@/lib/domain/schemas";
import type { ScopeResponse } from "@/lib/review/types";
import { EXCLUSION_LABEL, type ExclusionReason } from "@/lib/scope/assess";
import { sourceValueSummary } from "@/lib/review/source-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { ProvenanceBadge, StatusBadge } from "@/components/badges";

const ORDER: ClaimType[] = ["rate", "fee", "offer", "loyalty_perk", "property_fact", "brand_rule", "legal_rule", "link", "partner_mark"];
const REASON_TONE: Record<ExclusionReason, "neutral" | "clarify" | "escalate"> = {
  restricted_mark: "neutral",
  out_of_scope: "neutral",
  not_participating: "clarify",
  retired: "neutral",
  expired: "clarify",
  draft: "clarify",
  not_yet_valid: "clarify",
  partial_coverage: "clarify",
};

const ownerRole = (id: string) => owners.find((o) => o.id === id)?.role ?? id;

function SourceRow({ s, overridden, reasons }: { s: Source; overridden: boolean; reasons?: ExclusionReason[] }) {
  return (
    <li className={reasons ? "flex flex-col gap-1.5 py-3" : "flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"}>
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{s.title}</p>
        <p className="text-xs text-muted">{sourceValueSummary(s)}</p>
        <p className="mt-1 text-[11px] text-muted">
          {s.id} · {s.version} · Owner: {ownerRole(s.ownerId)}
          {s.stayWindow && <> · Stay {formatWindow(s.stayWindow)}</>}
          {s.bookingWindow && <> · Book {formatWindow(s.bookingWindow)}</>} · Publish {formatWindow(s.publishWindow)}
        </p>
      </div>
      <div className={reasons ? "order-first flex flex-wrap gap-1" : "flex shrink-0 flex-wrap gap-1 sm:justify-end"}>
        {reasons?.map((r) => (
          <Badge key={r} tone={REASON_TONE[r]}>
            {EXCLUSION_LABEL[r]}
          </Badge>
        ))}
        {!reasons && <StatusBadge status={s.status} />}
        {overridden && <Badge tone="accent">Changed for this demo</Badge>}
        <ProvenanceBadge provenance={s.provenance} />
      </div>
    </li>
  );
}

export function SourcesStep({ scope, loading, onBack, onNext }: { scope: ScopeResponse | null; loading: boolean; onBack: () => void; onNext: () => void }) {
  const [showAll, setShowAll] = useState(false);
  if (loading || !scope) {
    return (
      <Card>
        <CardBody className="py-12 text-center text-sm text-muted" aria-busy="true">
          Pulling approved sources for this hotel, region and dates…
        </CardBody>
      </Card>
    );
  }
  const overridden = new Set(scope.overriddenIds);
  const excluded = scope.excluded.filter((x) => showAll || x.assessment.brandInScope);
  const temporal = scope.excluded.filter((x) => x.assessment.inScope).length;
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader className="flex items-center justify-between gap-3">
          <div>
            <CardTitle>Step 2 · In-scope approved sources ({scope.included.length})</CardTitle>
            <p className="mt-1 text-sm text-muted">Only these can back a claim in this email. Everything else is excluded — with the reason.</p>
          </div>
        </CardHeader>
        <CardBody className="space-y-5">
          {ORDER.map((t) => {
            const list = scope.included.filter((x) => x.source.claimType === t);
            if (!list.length) return null;
            return (
              <details key={t} className="rounded-lg border border-line bg-paper">
                <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  {CLAIM_TYPE_LABEL[t]} <span className="font-normal text-muted">· {list.length} sources · {ownerRole(list[0].source.ownerId)}</span>
                </summary>
                <ul className="divide-y divide-line border-t border-line px-3">
                  {list.map(({ source }) => (
                    <SourceRow key={source.id} s={source} overridden={overridden.has(source.id)} />
                  ))}
                </ul>
              </details>
            );
          })}
        </CardBody>
      </Card>

      <div className="space-y-4 lg:col-span-2">
        <div className="flex justify-between gap-3 rounded-xl border border-line bg-paper p-3 shadow-sm">
          <Button variant="secondary" onClick={onBack}>
            ← Campaign
          </Button>
          <Button onClick={onNext}>Draft the email →</Button>
        </div>
        <Card className="border-accent/30 bg-accent-soft/40">
          <CardBody>
            <p className="text-sm font-semibold text-ink">Temporal authority</p>
            <p className="mt-1 text-sm leading-6 text-ink-soft">
              A source only counts if it is <strong>approved</strong>, applies to <strong>this hotel and region</strong>, and its windows cover the{" "}
              <strong>send date, booking window and stay window</strong>. {temporal} source(s) for this hotel were excluded on dates or status alone.
            </p>
          </CardBody>
        </Card>
        <Card>
          <details>
            <summary className="cursor-pointer list-none px-5 py-4">
              <span className="text-sm font-semibold text-ink">Excluded sources ({excluded.length})</span>
              <span className="ml-2 text-xs text-muted">Show reasons</span>
            </summary>
            <div className="border-t border-line px-5">
              <ul className="divide-y divide-line">
                {excluded.map(({ source, reasons }) => (
                  <SourceRow key={source.id} s={source} overridden={overridden.has(source.id)} reasons={reasons} />
                ))}
              </ul>
              <label className="flex items-center gap-2 py-3 text-xs text-muted">
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
                Also show sources for the other brand ({scope.excluded.length - scope.excluded.filter((x) => x.assessment.brandInScope).length})
              </label>
            </div>
          </details>
        </Card>
      </div>
    </div>
  );
}
