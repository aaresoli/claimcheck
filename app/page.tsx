import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { FlowSteps } from "@/components/flow-steps";
import { VerdictLegend } from "@/components/verdict-legend";
import { loadFirstRuns, loadHoldoutLFirstRun, loadLatestEval } from "@/lib/eval/load";
import { TARGETS } from "@/lib/eval/harness";
import { formatInterval, wilson } from "@/lib/eval/stats";
import { cn } from "@/lib/cn";
import { SCQ } from "@/data/scq";
import { inventory } from "@/data/inventory";
import { staticRegistry } from "@/lib/domain/registry";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

function Metric({ label, value, target, ok, note }: { label: string; value: string; target: string; ok: boolean; note: string }) {
  return (
    <div className="rounded-xl border border-line bg-paper p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-ink">{value}</p>
      <p className="mt-1 text-xs text-muted">
        <span aria-hidden className={cn("mr-1", ok ? "text-pass" : "text-escalate")}>{ok ? "✓" : "✗"}</span>
        target {target} · {note}
      </p>
    </div>
  );
}

export default function OverviewPage() {
  const latest = loadLatestEval();
  const main = latest?.file.main.metrics;
  // The newest held-out set's frozen first run (scored once, before any feedback), not its current re-run.
  const holdoutLFirst = loadHoldoutLFirstRun();
  const hold = holdoutLFirst?.report.metrics ?? latest?.file.holdoutV2?.metrics ?? latest?.file.holdoutC?.metrics;
  const holdLabel = holdoutLFirst ? "Caught on blind Holdout L (frozen first run)" : latest?.file.holdoutV2 ? "Caught on Holdout v2" : "Caught on Holdout C";
  const combined = latest?.file.combined?.metrics;
  const managed = staticRegistry.properties.filter((p) => p.operatingModel === "managed").length;
  const approvedCount = staticRegistry.sources.filter((s) => s.status === "approved").length;
  const legal = staticRegistry.sources.filter((s) => s.claimType === "legal_rule");
  const publicCount = staticRegistry.sources.filter((s) => s.provenance.kind === "PUBLIC").length;
  const firstRuns = loadFirstRuns() ?? [];
  const freshRuns = firstRuns.filter((f) => f.kind === "fresh");
  const freshCaught = freshRuns.reduce((sum, f) => sum + f.metrics.caught, 0);
  const freshPlanted = freshRuns.reduce((sum, f) => sum + f.metrics.plantedTotal, 0);
  const firstRunNote = freshPlanted > 0 ? `${freshCaught}/${freshPlanted} (${pct(freshCaught / freshPlanted)})` : "pending";
  const newTypeRuns = firstRuns.filter((f) => f.kind === "new-types");
  const newTypeCaught = newTypeRuns.reduce((sum, f) => sum + f.metrics.caught, 0);
  const newTypePlanted = newTypeRuns.reduce((sum, f) => sum + f.metrics.plantedTotal, 0);
  const newTypeNote = newTypePlanted > 0 ? `${newTypeCaught}/${newTypePlanted} (${pct(newTypeCaught / newTypePlanted)})` : "pending";
  return (
    <div className="space-y-12">
      <section className="grid items-center gap-8 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <p className="mb-2 text-xs font-semibold tracking-wider text-accent uppercase">ClaimCheck · temporal authority checks for brand marketing emails</p>
          <h1 className="text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">
            Making AI sound like the brand is easy. Proving every claim is current, approved and in scope is the hard part.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-ink-soft">
            How do we help property marketers get approved content out faster, while showing who backs each claim and whether it is still current before anything is sent?
            ClaimCheck checks every price, fee, offer, loyalty perk and hotel fact in a promo email against an authority registry — for <strong>this hotel</strong>, <strong>this region</strong>, and the{" "}
            <strong>send, booking and stay dates</strong>.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href="/review">Start a review</ButtonLink>
            <ButtonLink href="/how-it-works" variant="secondary">
              How it works
            </ButtonLink>
          </div>
          <p className="mt-4 text-xs text-muted">
            Scope: promotional emails · W Hotels and Courtyard by Marriott · one test city (fictional “Riverton”: a managed W, a franchised and a managed Courtyard) plus one EU
            sample hotel for EU rules · public and sample data only.
          </p>
        </div>
        <div className="space-y-3 rounded-2xl border border-line bg-paper p-5 shadow-sm lg:col-span-2">
          <p className="text-sm font-semibold text-ink">Live results from the latest evaluation</p>
          <p className="rounded-lg bg-canvas p-2.5 text-xs leading-5 text-muted ring-1 ring-line">
            <strong className="text-ink">Scope note:</strong> Earlier first-run catch on fresh phrasing: {firstRunNote}; on new error types: {newTypeNote}. {holdoutLFirst && `Codex-authored Holdout L (blind): ${holdoutLFirst.report.metrics.caught}/${holdoutLFirst.report.metrics.plantedTotal} on its first run.`} These are small sample sets; independent validation is pending.
          </p>
          {main ? (
            <>
              <Metric
                label={combined ? "Planted mistakes caught (original + v2 corpus)" : "Planted mistakes caught (main corpus)"}
                value={pct((combined ?? main).catchRate)}
                target="≥ 85%"
                ok={(combined ?? main).catchRate >= TARGETS.catchRate}
                note={`${(combined ?? main).caught}/${(combined ?? main).plantedTotal} in ${(combined ?? main).emails} emails · 95% CI ${formatInterval(wilson((combined ?? main).caught, (combined ?? main).plantedTotal))}`}
              />
              {hold && (
                <Metric
                  label={holdLabel}
                  value={pct(hold.catchRate)}
                  target="≥ 85%"
                  ok={hold.catchRate >= TARGETS.catchRate}
                  note={`${hold.caught}/${hold.plantedTotal} in ${hold.emails} emails · 95% CI ${formatInterval(wilson(hold.caught, hold.plantedTotal))}`}
                />
              )}
              <Metric
                label="Results showing source and owner"
                value={pct((combined ?? main).provenanceCoverage)}
                target="100%"
                ok={(combined ?? main).provenanceCoverage >= 1}
                note={`${(combined ?? main).provenanceComplete}/${(combined ?? main).verdictsTotal} · ${(combined ?? main).provenanceWithSource} cite a source · ${(combined ?? main).provenanceNoSourceExplicit} state 'no source found'`}
              />
              <Link href="/evaluate" className="block text-sm text-accent hover:underline">
                Full evaluation, failure modes and human study →
              </Link>
              <Link href="/research" className="block text-sm text-accent hover:underline">
                How strong is this evidence? Research notes →
              </Link>
            </>
          ) : (
            <p className="text-sm text-muted">No evaluation yet — run it on the Evaluate page.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="glance-h">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="glance-h" className="text-lg font-semibold text-ink">
            The authority registry behind every verdict
          </h2>
          <p className="text-xs text-muted">Sample data modeled on public structures — not Marriott data or systems.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            [String(staticRegistry.properties.length), "hotels", `${managed} managed · ${staticRegistry.properties.length - managed} franchised`, "/review"],
            [String(staticRegistry.brands.length), "brand packs", staticRegistry.brands.map((b) => b.shortName).join(" · "), "/brand"],
            [String(staticRegistry.sources.length), "approved, draft & retired sources", `${approvedCount} approved today`, "/sources"],
            [String(legal.length), "legal rules", `${[...new Set(legal.flatMap((s) => s.scope.regions))].join(" + ")} rule sets · ${publicCount} public citations`, "/sources?inventory=INV-LEGAL"],
            [String(staticRegistry.owners.length), "owner roles", "one per content type × operating model", "/data-sources"],
            [String(inventory.length), "data sources inventoried", "enterprise · property · governance", "/data-sources"],
          ].map(([n, label, note, href]) => (
            <Link key={label} href={href} className="group rounded-xl border border-line bg-paper p-4 transition hover:border-ink-soft hover:shadow-sm">
              <p className="text-2xl font-semibold text-ink tabular-nums">{n}</p>
              <p className="text-sm font-medium text-ink-soft group-hover:text-ink">{label}</p>
              <p className="mt-1 text-[11px] leading-4 text-muted">{note}</p>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="scq-h" className="rounded-2xl border border-line bg-paper p-6 shadow-sm">
        <h2 id="scq-h" className="mb-4 text-lg font-semibold text-ink">
          Situation → Complication → Question
        </h2>
        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr_1fr]">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-accent uppercase">Situation</p>
            <p className="mt-2 text-sm leading-6 text-ink-soft">{SCQ.situation}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-escalate uppercase">Complication</p>
            <ul className="mt-2 space-y-2">
              {SCQ.complication.map((c) => (
                <li key={c.title} className="text-sm leading-6 text-ink-soft">
                  <strong className="text-ink">{c.title}.</strong> {c.body}
                </li>
              ))}
            </ul>
            <Link href="/why" className="mt-2 inline-block text-xs text-accent hover:underline">
              The cases behind this →
            </Link>
          </div>
          <div className="h-fit rounded-xl bg-canvas p-4 ring-1 ring-line">
            <p className="text-[11px] font-semibold tracking-wider text-pass uppercase">Question</p>
            <p className="mt-2 text-base leading-7 font-medium text-ink">{SCQ.question}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="flow-h">
        <h2 id="flow-h" className="mb-4 text-lg font-semibold text-ink">
          The review flow
        </h2>
        <FlowSteps />
      </section>

      <section aria-labelledby="verdicts-h">
        <h2 id="verdicts-h" className="mb-4 text-lg font-semibold text-ink">
          Every claim gets exactly one result — always with its source and owner
        </h2>
        <VerdictLegend />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["Never invents", "If ClaimCheck can't confirm a price, offer, perk or fact, it asks the owner or escalates. Suggested fixes only use approved values."],
          ["A human decides", "ClaimCheck never sends email. A reviewer approves, and the export carries an audit record of every claim, source, owner and date checked."],
          ["One owner per content type", "Rates & fees, loyalty perks, promotions, property facts, brand rules, legal rules and links each route to their own owner — the owner's own staff at a franchised hotel."],
        ].map(([t, b]) => (
          <div key={t} className="rounded-xl border border-line bg-paper p-5">
            <p className="text-sm font-semibold text-ink">{t}</p>
            <p className="mt-1 text-sm leading-6 text-muted">{b}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
