/**
 * Prints a Markdown table of the metrics in an eval results file (default eval-results/latest.json), so reports quote
 * computed numbers rather than hand-typed ones. Usage: tsx scripts/metrics-table.ts [file]
 */
import { readFileSync } from "node:fs";
import type { EvalFile } from "@/lib/eval/load";
import type { EvalReport } from "@/lib/eval/harness";

const file = JSON.parse(readFileSync(process.argv[2] ?? "eval-results/latest.json", "utf8")) as EvalFile;
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
const rows: Array<[string, EvalReport | null | undefined]> = [
  ["Original corpus", file.main],
  ["Corpus v2", file.v2],
  ["Original + v2", file.combined],
  ["Holdout A", file.holdout],
  ["Holdout B", file.holdoutB],
  ["Holdout C", file.holdoutC],
  ["Holdout v2", file.holdoutV2],
  ["Holdout E", file.holdoutE],
  ["Holdout F", file.holdoutF],
  ["Holdout D", file.holdoutD],
];
console.log("| Set | Emails | Planted caught (≥ 85%) | Exact verdict | False positives | Provenance (100%) | Correct claims extracted |");
console.log("|---|---|---|---|---|---|---|");
for (const [label, r] of rows) {
  if (!r) continue;
  const m = r.metrics;
  console.log(
    `| ${label} | ${m.emails} | ${m.caught} / ${m.plantedTotal} (${pct(m.caught, m.plantedTotal)}) | ${m.caughtCorrectVerdict} / ${m.plantedTotal} | ${m.falsePositives} / ${m.correctTotal} (${pct(m.falsePositives, m.correctTotal)}) | ${m.provenanceComplete} / ${m.verdictsTotal} (${pct(m.provenanceComplete, m.verdictsTotal)}) | ${m.correctExtracted} / ${m.correctTotal} |`,
  );
}
console.log(`\n_Generated ${file.generatedAt}, ${file.mode} mode._`);
