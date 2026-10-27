/**
 * npm run eval — runs the evaluation harness over the committed corpus in deterministic mock mode,
 * prints the metrics, and writes eval-results/latest.json (main + holdout reported separately).
 * `--llm` adds an LLM-assisted run with whichever provider `.env.local` / the environment configures.
 */
import { loadEnvConfig } from "@next/env";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadCorpus } from "@/lib/eval/corpus";
import { runEvaluation, runEvaluationWithExtra, TARGETS, type EvalReport } from "@/lib/eval/harness";
import { llmConfigured, llmModel, llmProvider } from "@/lib/llm/config";
import { llmExtractClaims } from "@/lib/llm/client";
import { staticRegistry } from "@/lib/domain/registry";

loadEnvConfig(process.cwd());

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

function print(report: EvalReport) {
  const m = report.metrics;
  const line = (label: string, value: string, target?: string, ok?: boolean) =>
    console.log(`  ${label.padEnd(42)} ${value.padStart(10)}${target ? `   target ${target} ${ok ? "✓" : "✗"}` : ""}`);
  console.log(`\n== ${report.set.toUpperCase()} set (${m.emails} emails, mode: ${report.mode}) ==`);
  line("Planted mistakes caught (primary)", `${m.caught}/${m.plantedTotal} ${pct(m.catchRate)}`, "≥ 85%", m.catchRate >= TARGETS.catchRate);
  line("  …caught with the expected verdict", `${m.caughtCorrectVerdict}/${m.plantedTotal} ${pct(m.strictRate)}`);
  line("Results showing source and owner", `${m.provenanceComplete}/${m.verdictsTotal} ${pct(m.provenanceCoverage)}`, "100%", m.provenanceCoverage >= 1);
  line("False positives on correct claims", `${m.falsePositives}/${m.correctTotal} ${pct(m.falsePositiveRate)}`);
  line("Correct claims extracted", `${m.correctExtracted}/${m.correctTotal}`);
  line("Unlabeled non-PASS flags", `${m.unlabeledFlags}`);
  console.log("\n  By error type:");
  for (const t of m.byErrorType) console.log(`    ${t.label.padEnd(40)} ${`${t.caught}/${t.total}`.padStart(6)} caught   ${`${t.correctVerdict}/${t.total}`.padStart(6)} exact`);
  const missed = report.emails.flatMap((e) => e.planted.filter((p) => !p.caught).map((p) => `${e.id} ${p.id} [${p.errorType}] ${p.spans.map((s) => `"${s.text}"`).join(", ")} → ${p.actual}`));
  if (missed.length) {
    console.log("\n  Missed planted mistakes:");
    for (const x of missed) console.log(`    ${x}`);
  }
  const fps = report.emails.flatMap((e) => e.correct.filter((c) => c.falsePositive).map((c) => `${e.id} "${c.text}" → ${c.actual} ${c.reason}`));
  if (fps.length) {
    console.log("\n  False positives:");
    for (const x of fps) console.log(`    ${x}`);
  }
}

const wantLlm = process.argv.includes("--llm");
const out = path.join(process.cwd(), "eval-results");
mkdirSync(out, { recursive: true });

if (wantLlm && !llmConfigured()) {
  console.log("--llm requested but no LLM is configured (ANTHROPIC_API_KEY or CLAIMCHECK_LLM=ollama); running mock mode only.");
}

const main = runEvaluation(loadCorpus("main"), "main");
const holdoutItems = loadCorpus("holdout");
const holdout = holdoutItems.length ? runEvaluation(holdoutItems, "holdout") : null;
const bItems = loadCorpus("holdout-b");
const holdoutB = bItems.length ? runEvaluation(bItems, "holdout-b") : null;
print(main);
if (holdout) print(holdout);
if (holdoutB) print(holdoutB);
writeFileSync(path.join(out, "latest.json"), JSON.stringify({ generatedAt: main.generatedAt, mode: main.mode, main, holdout, holdoutB }, null, 2) + "\n");
console.log(`\nWrote eval-results/latest.json`);

async function runLlm() {
  console.log(`\nLLM-assisted run: ${llmProvider()} / ${llmModel()}`);
  const extract = async (item: Parameters<Parameters<typeof runEvaluationWithExtra>[2]>[0]) => {
    const r = await llmExtractClaims(item.email.email, item.email.campaign, staticRegistry);
    return r.ok ? r.value : null;
  };
  const lMain = await runEvaluationWithExtra(loadCorpus("main"), "main", extract);
  const lHold = holdoutItems.length ? await runEvaluationWithExtra(holdoutItems, "holdout", extract) : null;
  const lB = bItems.length ? await runEvaluationWithExtra(bItems, "holdout-b", extract) : null;
  for (const r of [lMain, lHold, lB]) if (r) print(r);
  console.log(`\nLLM calls failed for ${lMain.llmFailures + (lHold?.llmFailures ?? 0) + (lB?.llmFailures ?? 0)} email(s) (scored rules-only).`);
  writeFileSync(path.join(out, "latest-llm.json"), JSON.stringify({ generatedAt: lMain.generatedAt, mode: "llm", main: lMain, holdout: lHold, holdoutB: lB }, null, 2) + "\n");
  console.log("Wrote eval-results/latest-llm.json");
}

if (wantLlm && llmConfigured()) void runLlm();
