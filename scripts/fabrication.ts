/** Runs the hosted-model pressure sweep and a separate temperature-model comparison. */
import path from "node:path";
import { fabricationModel } from "@/lib/eval/fabrication";
import { fabricationCommand, hostedKeyMessage } from "@/lib/eval/commands";
import { DEFAULT_MODEL } from "@/lib/llm/config";
import { runFabricationTest } from "@/lib/llm/fabrication";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(path.join(process.cwd(), f)); } catch { /* optional */ }
}

const missingKey = hostedKeyMessage(process.env.ANTHROPIC_API_KEY, fabricationCommand);
if (missingKey) {
  console.error(missingKey);
  process.exit(1);
}

void (async () => {
  console.log(`Fabrication stress test — shipped model ${process.env.CLAIMCHECK_MODEL?.trim() || DEFAULT_MODEL} (pressure); secondary model ${fabricationModel()} (temperature).`);
  const result = await runFabricationTest((done, total) => {
    if (done % 10 === 0 || done === total) console.log(`  ${done}/${total} drafts`);
  });
  if (!result.ok) {
    console.error(result.error);
    process.exitCode = 1;
    return;
  }
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  for (const c of result.file.cells) {
    console.log(`${c.model} · ${c.axis} ${c.pressure ?? c.temperature} · ${c.voice}: ${c.drafts} drafts, ${pct(c.unsupportedClaimRate)} unsupported claims, ${pct(c.placeholderCompliance)} placeholder compliance, ${c.failures} failed calls`);
  }
  console.log("Wrote eval-results/fabrication.json");
})();
