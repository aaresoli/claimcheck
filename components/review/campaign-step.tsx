"use client";

import { brands } from "@/data/brands";
import { properties } from "@/data/properties";
import type { Scenario } from "@/data/scenarios";
import { Campaign as CampaignSchema, type Campaign, type DateWindow } from "@/lib/domain/schemas";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { BrandChip } from "@/components/badges";
import { cn } from "@/lib/cn";

const input =
  "h-10 w-full rounded-md border border-line-strong bg-paper px-3 text-sm text-ink shadow-xs focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30";
const label = "mb-1 block text-xs font-medium text-ink-soft";

function WindowInput({ id, value, onChange }: { id: string; value: DateWindow; onChange: (w: DateWindow) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <div>
        <label htmlFor={`${id}-start`} className="sr-only">
          Start
        </label>
        <input id={`${id}-start`} type="date" className={input} value={value.start} onChange={(e) => onChange({ ...value, start: e.target.value })} />
      </div>
      <div>
        <label htmlFor={`${id}-end`} className="sr-only">
          End
        </label>
        <input id={`${id}-end`} type="date" className={input} value={value.end} onChange={(e) => onChange({ ...value, end: e.target.value })} />
      </div>
    </div>
  );
}

export function CampaignStep({
  campaign,
  scenarios,
  activeScenario,
  onChange,
  onScenario,
  onNext,
}: {
  campaign: Campaign;
  scenarios: Scenario[];
  activeScenario: string | null;
  onChange: (c: Campaign) => void;
  onScenario: (s: Scenario) => void;
  onNext: () => void;
}) {
  const parsed = CampaignSchema.safeParse(campaign);
  const errors = parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".") || "campaign"}: ${i.message}`);
  const windowErrors = [
    campaign.bookingWindow.start > campaign.bookingWindow.end && "Booking window starts after it ends.",
    campaign.stayWindow.start > campaign.stayWindow.end && "Stay window starts after it ends.",
  ].filter(Boolean) as string[];
  const brandProps = properties.filter((p) => p.brandId === campaign.brandId);
  const set = (patch: Partial<Campaign>) => onChange({ ...campaign, ...patch });

  return (
    <div className="space-y-6">
      <section aria-labelledby="scenarios-h">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="scenarios-h" className="text-sm font-semibold text-ink">
            One-click demo scenarios
          </h2>
          <p className="text-xs text-muted">Each loads a campaign and a sample draft, then jumps to Step 2.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {scenarios.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onScenario(s)}
              className={cn(
                "flex flex-col rounded-xl border bg-paper p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-ink-soft hover:shadow",
                activeScenario === s.id ? "border-ink ring-1 ring-ink" : "border-line",
              )}
            >
              <span className="mb-2">
                <BrandChip brandId={s.campaign.brandId} short />
              </span>
              <span className="text-sm font-semibold text-ink">{s.title}</span>
              <span className="mt-1 flex-1 text-xs leading-5 text-muted">{s.summary}</span>
              <span className="mt-3 text-[11px] font-semibold tracking-wide text-accent uppercase">{s.expect}</span>
            </button>
          ))}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Step 1 · Campaign details</CardTitle>
          <p className="mt-1 text-sm text-muted">These dates drive temporal authority: every claim must be backed by a source valid on the send, booking and stay dates.</p>
        </CardHeader>
        <CardBody className="grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="brand" className={label}>
              Brand
            </label>
            <select
              id="brand"
              className={input}
              value={campaign.brandId}
              onChange={(e) => {
                const brandId = e.target.value as Campaign["brandId"];
                const p = properties.find((x) => x.brandId === brandId)!;
                set({ brandId, propertyId: p.id, region: p.region });
              }}
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="property" className={label}>
              Hotel
            </label>
            <select
              id="property"
              className={input}
              value={campaign.propertyId}
              onChange={(e) => {
                const p = properties.find((x) => x.id === e.target.value)!;
                set({ propertyId: p.id, region: p.region });
              }}
            >
              {brandProps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.region} · {p.operatingModel})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="region" className={label}>
              Region
            </label>
            <select id="region" className={input} value={campaign.region} onChange={(e) => set({ region: e.target.value as Campaign["region"] })}>
              <option value="US">US</option>
              <option value="EU">EU</option>
            </select>
            {properties.find((p) => p.id === campaign.propertyId)?.region !== campaign.region && (
              <p className="mt-1 text-xs text-clarify">This hotel is in {properties.find((p) => p.id === campaign.propertyId)?.region}; most sources will be out of scope.</p>
            )}
          </div>
          <div>
            <label htmlFor="audience" className={label}>
              Audience
            </label>
            <input id="audience" className={input} value={campaign.audience} onChange={(e) => set({ audience: e.target.value })} placeholder="e.g., Marriott Bonvoy members, Riverton metro" />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="intent" className={label}>
              Offer intent
            </label>
            <input id="intent" className={input} value={campaign.offerIntent} onChange={(e) => set({ offerIntent: e.target.value })} placeholder="What should this email promote?" />
          </div>
          <div>
            <label htmlFor="send" className={label}>
              Send date
            </label>
            <input id="send" type="date" className={input} value={campaign.sendDate} onChange={(e) => set({ sendDate: e.target.value })} />
          </div>
          <div />
          <div>
            <span className={label}>Booking window (start – end)</span>
            <WindowInput id="booking" value={campaign.bookingWindow} onChange={(w) => set({ bookingWindow: w })} />
          </div>
          <div>
            <span className={label}>Stay window (start – end)</span>
            <WindowInput id="stay" value={campaign.stayWindow} onChange={(w) => set({ stayWindow: w })} />
          </div>
          {(errors.length > 0 || windowErrors.length > 0) && (
            <ul className="space-y-1 rounded-md bg-escalate-soft px-3 py-2 text-xs text-escalate md:col-span-2" role="alert">
              {[...new Set([...windowErrors, ...errors])].map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </CardBody>
        <div className="flex justify-end border-t border-line px-5 py-3">
          <Button onClick={onNext} disabled={!parsed.success}>
            Pull approved sources →
          </Button>
        </div>
      </Card>
    </div>
  );
}
