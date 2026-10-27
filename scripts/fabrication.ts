/**
 * npm run eval:fabrication — fabrication stress test (LLM mode only): 5 briefs with deliberately missing facts ×
 * temperature {0.2, 0.7, 1.0} × voice {neutral, strong} × 3 runs = 90 drafts. Writes eval-results/fabrication.json.
 * Without an LLM configured (ANTHROPIC_API_KEY or CLAIMCHECK_LLM=ollama) it does nothing and says so.
 */
import path from "node:path";
import { fabricationModel } from "@/lib/eval/fabrication";
import { runFabricationTest } from "@/lib/llm/fabrication";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(path.join(process.cwd(), f));
  } catch {
    /* optional */
  }
}

(async () => {
  console.log(`Fabrication stress test — model ${fabricationModel()} (set CLAIMCHECK_FABRICATION_MODEL to change; it must accept 'temperature').`);
  const r = await runFabricationTest((done, total) => {
    if (done % 10 === 0 || done === total) console.log(`  ${done}/${total} drafts`);
  });
  if (!r.ok) {
    console.log(r.error);
    return;
  }
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log("\n  temp  voice    drafts  unsupported-claim rate  drafts w/ invention  placeholder compliance  failures");
  for (const c of r.file.cells) {
    console.log(`  ${c.temperature.toFixed(1)}   ${c.voice.padEnd(8)} ${String(c.drafts).padStart(6)}  ${pct(c.unsupportedClaimRate).padStart(22)}  ${`${c.draftsWithInvention}/${c.drafts}`.padStart(19)}  ${pct(c.placeholderCompliance).padStart(22)}  ${String(c.failures).padStart(8)}`);
  }
  console.log("\nWrote eval-results/fabrication.json");
})();
