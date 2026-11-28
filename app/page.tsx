import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { FlowSteps } from "@/components/flow-steps";
import { VerdictLegend } from "@/components/verdict-legend";
import { corpusReports, loadHoldoutRFirstRun, loadHoldoutRLlmFirstRun, loadLatestEval } from "@/lib/eval/load";
import { committedTargets } from "@/lib/eval/targets";
import { allStudies } from "@/lib/eval/study-store";
import { TargetsScorecard } from "@/components/overview/targets-scorecard";
import separation from "@/eval-results/voice-separation.json";
import { FigureRow } from "@/components/ui/figures";
import { LinkedFigure } from "@/components/linked-figure";
import { ProofSheet } from "@/components/overview/proof-sheet";
import { buildSampleProof } from "@/components/overview/sample-proof";
import { SCQ } from "@/data/scq";
import { inventory } from "@/data/inventory";
import { staticRegistry } from "@/lib/domain/registry";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

// The sample registry and scripted scenarios are static; the demo clock affects neither this check nor its windows.
const sampleProof = buildSampleProof();

export default function OverviewPage() {
  const latest = loadLatestEval();
  const main = latest?.file.main.metrics;
  // Holdout R's frozen first runs (scored once per mode, before any feedback), not its current re-run: written after
  // source linking and the stated-period date fix, it is the blind measurement of the final checker. Earlier blind sets'
  // later scores are development scores, so the overview shows only R; /research tells the history.
  const holdoutRFirst = loadHoldoutRFirstRun();
  const holdoutRLlm = loadHoldoutRLlmFirstRun();
  const rM = holdoutRFirst?.report.metrics ?? null;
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
        <div className="space-y-2">
          <h2 id="eval-h" className="font-heading text-xl text-ink">Where the evidence stands</h2>
          <p className="max-w-[80ch] text-[0.9375rem] leading-7 text-ink-soft">
            Measured against the five targets in the evaluation plan, on sets written blind and scored once. Each status follows the evidence in the repository.
          </p>
        </div>
        <div className="space-y-3">
          <h3 className="font-heading text-base text-ink">The five targets the team committed to</h3>
          <TargetsScorecard rows={targets} />
        </div>
        {/* The caveat behind the scorecard in two sentences, then the false alarms; the full story is told once, on /research. */}
        <div className="max-w-[80ch] space-y-2 rounded-lg bg-canvas px-5 py-4 text-[0.8125rem] leading-6 text-ink-soft">
          <p>
            <strong className="text-ink">Scope note:</strong>{" "}
            {rM ? "Blind Holdout R is the honest number" : "First runs on fresh sets are the honest numbers"}: on new copy ClaimCheck is a triage aid that sends work to a person, not a gate that approves copy.
            Every set is small and synthetic, and the three measures that need people stay unmeasured until the human study runs.
          </p>
          {rM && (
            <p>
              <strong className="text-ink">False alarms on the same blind set:</strong> {rM.falsePositives} of {rM.correctTotal} correct claims flagged rules only
              {holdoutRLlm ? `, ${holdoutRLlm.report.metrics.falsePositives} of ${holdoutRLlm.report.metrics.correctTotal} with the local model` : ""}. Each sends a correct claim to a person to confirm: it costs review time, not a wrong approval.
            </p>
          )}
          {main && (
            <p>
              <strong className="text-ink">Development score, for comparison:</strong> {(combined ?? main).caught} of {(combined ?? main).plantedTotal} planted mistakes caught on the{" "}
              {combined ? "original and v2 corpus" : "main corpus"} ({pct((combined ?? main).catchRate)}). Those sets&apos; misses were fixed, so this is not evidence for the target.
            </p>
          )}
          <p className="flex flex-wrap gap-x-6 gap-y-1 pt-1">
            <Link href="/evaluate" className="font-medium text-accent hover:underline">
              Full evaluation, failure modes and human study
            </Link>
            <Link href="/research#first-contact" className="font-medium text-accent hover:underline">
              How strong is this evidence? Research notes
            </Link>
          </p>
        </div>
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
