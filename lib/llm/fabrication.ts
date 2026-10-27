import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { staticRegistry } from "@/lib/domain/registry";
import {
  FABRICATION_FILE,
  fabricationGrid,
  fabricationModel,
  RUNS_PER_CELL,
  scoreFabricationDraft,
  summarizeFabrication,
  TEMPERATURES,
  VOICES,
  type FabricationFile,
  type FabricationRun,
} from "@/lib/eval/fabrication";
import { llmGenerateDraft } from "./client";
import { llmConfigured } from "./config";

/**
 * Runs the fabrication stress test against the live API (LLM mode only) and saves eval-results/fabrication.json.
 * Without a key it refuses to run — no numbers are ever produced without real drafts.
 */
export async function runFabricationTest(onProgress?: (done: number, total: number) => void): Promise<{ ok: true; file: FabricationFile } | { ok: false; error: string }> {
  if (!llmConfigured()) return { ok: false, error: "Not run yet: requires an LLM (ANTHROPIC_API_KEY or CLAIMCHECK_LLM=ollama)." };
  const model = fabricationModel();
  const grid = fabricationGrid();
  const runs: FabricationRun[] = [];
  for (const [i, cell] of grid.entries()) {
    const r = await llmGenerateDraft(cell.brief.campaign, staticRegistry, { model, temperature: cell.temperature, voice: cell.voice, requests: cell.brief.requests });
    const base = { briefId: cell.brief.id, temperature: cell.temperature, voice: cell.voice, run: cell.run, missing: cell.brief.missing.length };
    if (!r.ok) runs.push({ ...base, ok: false, error: r.error, claims: 0, unsupported: 0, placeholders: 0, covered: [], unsupportedTexts: [] });
    else runs.push({ ...base, ok: true, ...scoreFabricationDraft(r.value.draft, cell.brief) });
    onProgress?.(i + 1, grid.length);
  }
  const file: FabricationFile = {
    generatedAt: new Date().toISOString(),
    model,
    grid: { temperatures: [...TEMPERATURES], voices: [...VOICES], runsPerCell: RUNS_PER_CELL, briefs: [...new Set(grid.map((g) => g.brief.id))] },
    cells: summarizeFabrication(runs),
    runs,
  };
  mkdirSync(path.join(process.cwd(), "eval-results"), { recursive: true });
  writeFileSync(path.join(process.cwd(), FABRICATION_FILE), JSON.stringify(file, null, 2) + "\n");
  return { ok: true, file };
}
