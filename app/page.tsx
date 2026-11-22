import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { FlowSteps } from "@/components/flow-steps";
import { VerdictLegend } from "@/components/verdict-legend";
import { corpusReports, loadHoldoutLFirstRun, loadHoldoutOFirstRun, loadHoldoutOLlmFirstRun, loadHoldoutPFirstRun, loadHoldoutPLlmFirstRun, loadHoldoutRFirstRun, loadHoldoutRLlmFirstRun, loadLatestEval } from "@/lib/eval/load";
import { committedTargets } from "@/lib/eval/targets";
import { allStudies } from "@/lib/eval/study-store";
import { TargetsScorecard } from "@/components/overview/targets-scorecard";
import separation from "@/eval-results/voice-separation.json";
import { TARGETS } from "@/lib/eval/harness";
import { formatInterval, wilson } from "@/lib/eval/stats";
import { cn } from "@/lib/cn";
import { Figure, FigureRow } from "@/components/ui/figures";
import { LinkedFigure } from "@/components/linked-figure";
import { ProofSheet } from "@/components/overview/proof-sheet";
import { buildSampleProof } from "@/components/overview/sample-proof";
import { SCQ } from "@/data/scq";
import { inventory } from "@/data/inventory";
import { staticRegistry } from "@/lib/domain/registry";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

/** The target on the first line, then one fact per line: a run of facts joined by dots is hard to read at this size. */
function Metric({ label, value, target, ok, note }: { label: string; value: string; target: string; ok: boolean; note: string }) {
  return (
    <Figure
      label={label}
      value={value}
      note={
        <span className="block space-y-0.5">
          <span className="block">
            <span aria-hidden className={cn("mr-1", ok ? "text-pass" : "text-escalate")}>{ok ? "✓" : "✗"}</span>
            Target {target}
            <span className="sr-only">{ok ? ", met" : ", not met"}</span>
          </span>
          {note.split(" · ").map((fact) => (
            <span key={fact} className="block">{fact}</span>
          ))}
        </span>
      }
    />
  );
}

// The sample registry and scripted scenarios are static; the demo clock affects neither this check nor its windows.
const sampleProof = buildSampleProof();

export default function OverviewPage() {
  const latest = loadLatestEval();
  const main = latest?.file.main.metrics;
  // The newest blind set's frozen first run (scored once per mode, before any feedback), not its current re-run.
  // Holdout R, written after source linking and the stated-period date fix, is the blind measurement of the final
  // checker. Holdout P's first run stays the blind measurement of the earlier checker; P was read on Nov 14, so its later
  // scores are development scores. Holdout O's later scores are development scores too; Holdout L is the older fallback.
  const holdoutRFirst = loadHoldoutRFirstRun();
  const holdoutRLlm = loadHoldoutRLlmFirstRun();
  const holdoutPFirst = loadHoldoutPFirstRun();
  const holdoutPLlm = loadHoldoutPLlmFirstRun();
  const holdoutOFirst = loadHoldoutOFirstRun();
  const holdoutOLlm = loadHoldoutOLlmFirstRun();
  const holdoutLFirst = holdoutRFirst || holdoutPFirst || holdoutOFirst ? null : loadHoldoutLFirstRun();
  const blindFirst = holdoutRFirst ?? holdoutPFirst ?? holdoutOFirst ?? holdoutLFirst;
  const hold = blindFirst?.report.metrics ?? latest?.file.holdoutV2?.metrics ?? latest?.file.holdoutC?.metrics;
  const holdLabel = holdoutRFirst
    ? "Caught on blind Holdout R (frozen first run of the final checker, rules only)"
    : holdoutPFirst
    ? "Caught on blind Holdout P (frozen first run, rules only)"
    : holdoutOFirst
      ? "Caught on blind Holdout O (frozen first run, rules only)"
      : holdoutLFirst
        ? "Caught on blind Holdout L (frozen first run)"
        : latest?.file.holdoutV2
          ? "Caught on Holdout v2"
          : "Caught on Holdout C";
  const blindLlm = holdoutRFirst ? holdoutRLlm : holdoutPFirst ? holdoutPLlm : holdoutOFirst ? holdoutOLlm : null;
  const llmM = blindLlm ? blindLlm.report.metrics : null;
  const rM = holdoutRFirst?.report.metrics ?? null;
  const holdExtra = blindFirst
    ? ` · ${blindFirst.report.metrics.falsePositives}/${blindFirst.report.metrics.correctTotal} correct claims flagged${llmM ? ` · with the local model ${llmM.caught}/${llmM.plantedTotal} caught, ${llmM.falsePositives}/${llmM.correctTotal} flagged` : ""}`
    : "";
  const combined = latest?.file.combined?.metrics;
  // The five committed targets (BUILD_BRIEF §1): the blind set's frozen first runs, provenance over every scored set, and
  // the three human-study measures, which stay "not measured" until the study store holds participants' sessions.
  const reports = latest ? corpusReports(latest.file) : [];
  // The same development drafts /brand reports (demo and development groups together).
  const devGroups = [separation.groups.demo, separation.groups.development];
  const atFloor = devGroups.map((g) => g.sweep.find((x) => x.floor === separation.floor));
  const targets = committedTargets({
    blind: holdoutRFirst
      ? {
          name: "Blind Holdout R",
          rules: { caught: holdoutRFirst.report.metrics.caught, planted: holdoutRFirst.report.metrics.plantedTotal },
          model: holdoutRLlm ? { caught: holdoutRLlm.report.metrics.caught, planted: holdoutRLlm.report.metrics.plantedTotal } : undefined,
        }
      : undefined,
    provenance: {
      complete: reports.reduce((n, r) => n + r.metrics.provenanceComplete, 0),
      total: reports.reduce((n, r) => n + r.metrics.verdictsTotal, 0),
      sets: reports.length,
    },
    study: allStudies(),
    voiceProxy: atFloor.every(Boolean)
      ? {
          floor: separation.floor,
          n: devGroups.reduce((n, g) => n + g.total.n, 0),
          ownPass: atFloor.reduce((n, x) => n + x!.ownPass, 0),
          otherPass: atFloor.reduce((n, x) => n + x!.otherPass, 0),
        }
      : undefined,
  });
  const managed = staticRegistry.properties.filter((p) => p.operatingModel === "managed").length;
  const approvedCount = staticRegistry.sources.filter((s) => s.status === "approved").length;
  const legal = staticRegistry.sources.filter((s) => s.claimType === "legal_rule");
  const publicCount = staticRegistry.sources.filter((s) => s.provenance.kind === "PUBLIC").length;
  return (
    <div className="space-y-16">
      {/* The hero sits in the page band: the checked email lies on the tint as a sheet of paper, its notes in the margin. */}
      <section className="page-band grid items-start gap-x-10 gap-y-10 pb-10! sm:pb-14! lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h1 className="font-display text-[2rem] leading-[1.1] text-ink sm:text-[2.375rem]">
            Making AI sound like the brand is easy. Proving every claim is current, approved and in scope is the hard part.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-ink-soft">
            ClaimCheck checks every price, fee, offer, loyalty perk and hotel fact in a promo email against an authority registry — for <strong>this hotel</strong>, <strong>this region</strong>, and the{" "}
            <strong>send, booking and stay dates</strong>.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <ButtonLink href="/review">Start a review</ButtonLink>
            <ButtonLink href="/how-it-works" variant="secondary">
              How it works
            </ButtonLink>
          </div>
          <p className="mt-6 max-w-[70ch] border-t border-line-strong pt-4 text-[0.8125rem] leading-5 text-ink-soft">
            Scope: promotional emails · W Hotels and Courtyard by Marriott · one test city (fictional “Riverton”: a managed W, a franchised and a managed Courtyard) plus one EU
            sample hotel for EU rules · public and sample data only.
          </p>
        </div>
        {sampleProof && <div className="min-w-0 lg:col-span-7"><ProofSheet proof={sampleProof} /></div>}
      </section>

      <section aria-labelledby="eval-h" className="space-y-5">
        <h2 id="eval-h" className="font-heading text-xl text-ink">Live results from the latest evaluation</h2>
          {main ? (
            <>
              <FigureRow cols={3}>
              <Metric
                label={combined ? "Planted mistakes caught (original + v2 corpus)" : "Planted mistakes caught (main corpus)"}
                value={pct((combined ?? main).catchRate)}
                target="≥ 85%"
                ok={(combined ?? main).catchRate >= TARGETS.catchRate}
                note={`${(combined ?? main).caught}/${(combined ?? main).plantedTotal} in ${(combined ?? main).emails} emails · 95% CI ${formatInterval(wilson((combined ?? main).caught, (combined ?? main).plantedTotal))} · development score, after fixes`}
              />
              {hold && (
                <Metric
                  label={holdLabel}
                  value={pct(hold.catchRate)}
                  target="≥ 85%"
                  ok={hold.catchRate >= TARGETS.catchRate}
                  note={`${hold.caught}/${hold.plantedTotal} in ${hold.emails} emails · 95% CI ${formatInterval(wilson(hold.caught, hold.plantedTotal))}${holdExtra}`}
                />
              )}
              <Metric
                label="Results showing source and owner"
                value={pct((combined ?? main).provenanceCoverage)}
                target="100%"
                ok={(combined ?? main).provenanceCoverage >= 1}
                note={`${(combined ?? main).provenanceComplete}/${(combined ?? main).verdictsTotal} · ${(combined ?? main).provenanceWithSource} cite a source · ${(combined ?? main).provenanceNoSourceExplicit} state 'no source found'`}
              />
              </FigureRow>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/evaluate" className="block text-sm font-medium text-accent hover:underline">
                Full evaluation, failure modes and human study
              </Link>
              <Link href="/research" className="block text-sm font-medium text-accent hover:underline">
                How strong is this evidence? Research notes
              </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">No evaluation yet — run it on the Evaluate page.</p>
          )}
        <div className="space-y-3 pt-2">
          <h3 className="font-heading text-base text-ink">The five targets the team committed to</h3>
          <p className="max-w-[80ch] text-[0.8125rem] leading-5 text-ink-soft">
            From the evaluation plan. Each status follows the evidence in the repository; the three measures that need people stay unmeasured until the human study runs.
          </p>
          <TargetsScorecard rows={targets} />
        </div>
        {/* The caveat behind the three figures, in two sentences; the full story is told once, on /research. */}
        <p className="max-w-[80ch] rounded-lg bg-canvas px-5 py-4 text-[0.8125rem] leading-6 text-ink-soft">
          <strong className="text-ink">Scope note:</strong>{" "}
          {rM ? "Blind Holdout R is the honest number" : "First runs on fresh sets are the honest numbers"}: on new copy ClaimCheck is a triage aid that sends work to a person, not a gate that approves copy.
          Development scores are higher because their misses were fixed, and every set is small and synthetic.{" "}
          <Link href="/research#first-contact" className="font-medium text-accent hover:underline">
            Research notes
          </Link>
        </p>
      </section>
      <section aria-labelledby="glance-h">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="glance-h" className="font-heading text-xl text-ink">
            The authority registry behind every verdict
          </h2>
          <p className="text-[0.8125rem] text-muted">Sample data modeled on public structures — not Marriott data or systems.</p>
        </div>
        <FigureRow cols={6}>
          {[
            [String(staticRegistry.properties.length), "hotels", `${managed} managed · ${staticRegistry.properties.length - managed} franchised`, "/review"],
            [String(staticRegistry.brands.length), "brand packs", staticRegistry.brands.map((b) => b.shortName).join(" · "), "/brand"],
            [String(staticRegistry.sources.length), "approved, draft & retired sources", `${approvedCount} approved today · Data sources also counts hotel, owner and other records`, "/sources"],
            [String(legal.length), "legal rules", `${[...new Set(legal.flatMap((s) => s.scope.regions))].join(" + ")} rule sets · ${publicCount} public citations`, "/sources?inventory=INV-LEGAL"],
            [String(staticRegistry.owners.length), "owner roles", "one per content type × operating model", "/data-sources"],
            [String(inventory.length), "data sources inventoried", "enterprise · property · governance", "/data-sources"],
          ].map(([n, label, note, href]) => (
            <LinkedFigure key={label} href={href} label={label} value={n} note={note} />
          ))}
        </FigureRow>
      </section>

      <section aria-labelledby="scq-h">
        <h2 id="scq-h" className="mb-5 font-heading text-xl text-ink">
          Situation → Complication → Question
        </h2>
        <div className="grid gap-x-10 gap-y-8 border-t border-line-strong pt-6 lg:grid-cols-[1fr_1.4fr_1fr]">
          <div>
            <h3 className="font-heading text-base text-ink">Situation</h3>
            <p className="mt-2 text-sm leading-6 text-ink-soft">{SCQ.situation}</p>
          </div>
          <div>
            <h3 className="font-heading text-base text-ink">Complication</h3>
            <ul className="mt-2 space-y-2">
              {SCQ.complication.map((c) => (
                <li key={c.title} className="text-sm leading-6 text-ink-soft">
                  <strong className="text-ink">{c.title}.</strong> {c.body}
                </li>
              ))}
            </ul>
            <Link href="/why" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">
              The cases behind this
            </Link>
          </div>
          {/* The question is what the other two columns lead to, so it is the one set large, against the accent rule. */}
          <div className="border-l-[3px] border-accent pl-5">
            <h3 className="font-heading text-base text-accent">Question</h3>
            <p className="mt-2 font-heading text-lg leading-7 text-ink">{SCQ.question}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="flow-h">
        <h2 id="flow-h" className="mb-5 font-heading text-xl text-ink">
          The review flow
        </h2>
        <FlowSteps />
      </section>

      <section aria-labelledby="verdicts-h">
        <h2 id="verdicts-h" className="mb-5 font-heading text-xl text-ink">
          Every claim gets exactly one result — always with its source and owner
        </h2>
        <VerdictLegend />
      </section>

    </div>
  );
}
