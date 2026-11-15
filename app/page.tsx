import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { FlowSteps } from "@/components/flow-steps";
import { VerdictLegend } from "@/components/verdict-legend";
import { loadFirstRuns, loadHoldoutLFirstRun, loadHoldoutOFirstRun, loadHoldoutOLlmFirstRun, loadHoldoutPFirstRun, loadHoldoutPLlmFirstRun, loadHoldoutPSecondRun, loadHoldoutPSecondRunLlm, loadHoldoutRFirstRun, loadHoldoutRLlmFirstRun, loadLatestEval } from "@/lib/eval/load";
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

function Metric({ label, value, target, ok, note }: { label: string; value: string; target: string; ok: boolean; note: string }) {
  return <Figure label={label} value={value} note={<><span aria-hidden className={cn("mr-1", ok ? "text-pass" : "text-escalate")}>{ok ? "✓" : "✗"}</span>target {target} · {note}</>} />;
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
  // Holdout P scored again after source linking: shown beside the first run, never in its place (not a first run).
  const pSecond = loadHoldoutPSecondRun()?.report.metrics ?? null;
  const pSecondLlm = loadHoldoutPSecondRunLlm()?.report.metrics ?? null;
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
  const oLlmM = holdoutOLlm?.report.metrics ?? null;
  const pLlmM = holdoutPLlm?.report.metrics ?? null;
  const rM = holdoutRFirst?.report.metrics ?? null;
  const rLlmM = holdoutRLlm?.report.metrics ?? null;
  // Development scores at the final checker: Holdout P was read on Nov 14 to find the date-coverage cause.
  const pNow = latest?.file.holdoutP?.metrics ?? null;
  // "Shown to meet" the target needs the whole 95% interval at or above it, not just the point estimate.
  const intervalVsTarget = (m: { caught: number; plantedTotal: number }) =>
    wilson(m.caught, m.plantedTotal).low >= TARGETS.catchRate ? "with its whole 95% interval at or above the 85% target" : "so the 85% target is not shown to be met";
  const oneIn = (m: { falsePositives: number; correctTotal: number }) => (m.falsePositives > 0 ? `about 1 in ${Math.round(m.correctTotal / m.falsePositives)}` : "none");
  const vsTarget = (m: { catchRate: number }) => (m.catchRate >= TARGETS.catchRate ? "at or above the 85% target" : "below the 85% target");
  const holdExtra = blindFirst
    ? ` · ${blindFirst.report.metrics.falsePositives}/${blindFirst.report.metrics.correctTotal} correct claims flagged${llmM ? ` · with the local model ${llmM.caught}/${llmM.plantedTotal} caught, ${llmM.falsePositives}/${llmM.correctTotal} flagged` : ""}`
    : "";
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
    <div className="space-y-16">
      {/* The hero sits in the page band: the checked email lies on the tint as a sheet of paper, its notes in the margin. */}
      <section className="page-band grid items-start gap-x-10 gap-y-10 pb-10! sm:pb-14! lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h1 className="font-display text-[2rem] leading-[1.1] text-ink sm:text-[2.375rem]">
            Making AI sound like the brand is easy. Proving every claim is current, approved and in scope is the hard part.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-ink-soft">
            How do we help property marketers get approved content out faster, while showing who backs each claim and whether it is still current before anything is sent?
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
                Full evaluation, failure modes and human study →
              </Link>
              <Link href="/research" className="block text-sm font-medium text-accent hover:underline">
                How strong is this evidence? Research notes →
              </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">No evaluation yet — run it on the Evaluate page.</p>
          )}
        {/* The caveats behind the three figures, set as running text in two columns so they can actually be read. */}
        <p className="rounded-lg bg-canvas px-5 py-4 text-[0.8125rem] leading-6 text-ink-soft md:columns-2 md:gap-10">
            <strong className="text-ink">Scope note:</strong> Earlier first-run catch on fresh phrasing: {firstRunNote}; on new error types: {newTypeNote}. {rM
              ? `Holdout R, written blind by Claude Opus 5.5 after source linking and the stated-period date fix and scored once per mode with no checker change, is the blind measurement of the final checker: ${rM.caught}/${rM.plantedTotal} caught rules only (95% CI ${formatInterval(wilson(rM.caught, rM.plantedTotal))})${rLlmM ? ` and ${rLlmM.caught}/${rLlmM.plantedTotal} with the local model and linking (${formatInterval(wilson(rLlmM.caught, rLlmM.plantedTotal))})` : ""}, ${intervalVsTarget(rLlmM ?? rM)}. It flagged ${rM.falsePositives}/${rM.correctTotal} correct claims rules only${rLlmM ? ` and ${rLlmM.falsePositives}/${rLlmM.correctTotal} with the local model` : ""}, ${oneIn(rM)} true claims, so on new copy it is still a triage aid that sends work to a person, not a gate that approves copy.${holdoutPFirst ? ` Holdout P's first run, written blind before those changes, measured the earlier checker: ${holdoutPFirst.report.metrics.caught}/${holdoutPFirst.report.metrics.plantedTotal} caught and ${holdoutPFirst.report.metrics.falsePositives}/${holdoutPFirst.report.metrics.correctTotal} flagged rules only${pLlmM ? `, ${pLlmM.caught}/${pLlmM.plantedTotal} and ${pLlmM.falsePositives}/${pLlmM.correctTotal} with the local model` : ""}. They are different sets, so this is not a strict before and after, and the intervals overlap except for the model's false alarms.` : ""}${pSecond ? ` Holdout P's second run, after source linking, is not a first run: ${pSecond.caught}/${pSecond.plantedTotal} caught and ${pSecond.falsePositives}/${pSecond.correctTotal} flagged rules only${pSecondLlm ? `, ${pSecondLlm.caught}/${pSecondLlm.plantedTotal} and ${pSecondLlm.falsePositives}/${pSecondLlm.correctTotal} with the local model and linking` : ""}; the intervals overlap, so neither change is established.` : ""}${pNow ? ` Holdout P was then read to find the cause of its date false alarms, so its current scores (${pNow.caught}/${pNow.plantedTotal} caught, ${pNow.falsePositives}/${pNow.correctTotal} flagged rules only) are development scores.` : ""}${holdoutOFirst ? ` Earlier blind Holdout O caught ${holdoutOFirst.report.metrics.caught}/${holdoutOFirst.report.metrics.plantedTotal} on its first run${oLlmM ? ` (${oLlmM.caught}/${oLlmM.plantedTotal} with the local model)` : ""}; its failures were fixed afterwards, so its current scores are development scores.` : ""}`
              : holdoutPFirst
              ? `Holdout P, written blind by Claude Opus 5.5 after the Holdout O fixes and scored once per mode with no checker change: ${holdoutPFirst.report.metrics.caught}/${holdoutPFirst.report.metrics.plantedTotal} rules only${pLlmM ? `, ${pLlmM.caught}/${pLlmM.plantedTotal} with the local model` : ""}, ${vsTarget(holdoutPFirst.report.metrics)}. It flagged ${holdoutPFirst.report.metrics.falsePositives}/${holdoutPFirst.report.metrics.correctTotal} correct claims rules only${pLlmM ? ` and ${pLlmM.falsePositives}/${pLlmM.correctTotal} with the local model` : ""}, so on new copy it is a triage aid that sends work to a person, not a gate that approves copy.${pSecond ? ` Second run, after source linking; not a first run: ${pSecond.caught}/${pSecond.plantedTotal} caught and ${pSecond.falsePositives}/${pSecond.correctTotal} flagged rules only${pSecondLlm ? `, ${pSecondLlm.caught}/${pSecondLlm.plantedTotal} and ${pSecondLlm.falsePositives}/${pSecondLlm.correctTotal} with the local model and linking` : ""}; the intervals overlap, so neither change is established.` : ""}${holdoutOFirst ? ` Earlier blind Holdout O caught ${holdoutOFirst.report.metrics.caught}/${holdoutOFirst.report.metrics.plantedTotal} on its first run${oLlmM ? ` (${oLlmM.caught}/${oLlmM.plantedTotal} with the local model)` : ""}; its failures were fixed afterwards, so its current scores are development scores.` : ""}`
              : holdoutOFirst
              ? `Holdout O, written blind by Claude Opus 5.5 and scored once per mode with no checker change: ${holdoutOFirst.report.metrics.caught}/${holdoutOFirst.report.metrics.plantedTotal} rules only${oLlmM ? `, ${oLlmM.caught}/${oLlmM.plantedTotal} with the local model` : ""}, ${vsTarget(holdoutOFirst.report.metrics)}; its failures were fixed afterwards, so its current scores are development scores.`
              : holdoutLFirst && `Codex-authored Holdout L (blind): ${holdoutLFirst.report.metrics.caught}/${holdoutLFirst.report.metrics.plantedTotal} on its first run.`}{" "}
            These are small synthetic sample sets; independent validation on real copy is pending.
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
            [String(staticRegistry.sources.length), "approved, draft & retired sources", `${approvedCount} approved today`, "/sources"],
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
              The cases behind this →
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

      <section className="grid gap-6 border-t border-line-strong pt-8 md:grid-cols-3">
        {[
          ["Never invents", "If ClaimCheck can't confirm a price, offer, perk or fact, it asks the owner or escalates. Suggested fixes only use approved values."],
          ["A human decides", "ClaimCheck never sends email. A reviewer approves, and the export carries an audit record of every claim, source, owner and date checked."],
          ["One owner per content type", "Rates & fees, loyalty perks, promotions, property facts, brand rules, legal rules and links each route to their own owner — the owner's own staff at a franchised hotel."],
        ].map(([t, b]) => (
          <div key={t} className="border-t border-line pt-5 first:border-t-0 first:pt-0 md:border-t-0 md:border-l md:pt-0 md:pl-6 md:first:border-l-0 md:first:pl-0">
            <p className="font-heading text-base text-ink">{t}</p>
            <p className="mt-1.5 text-sm leading-6 text-ink-soft">{b}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
