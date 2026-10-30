import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { staticRegistry } from "@/lib/domain/registry";
import {
  FABRICATION_FILE,
  fabricationGrid,
  fabricationModel,
  PRESSURES,
  RUNS_PER_CELL,
  scoreFabricationDraft,
  summarizeFabrication,
  TEMPERATURES,
  VOICES,
  type FabricationFile,
  type FabricationRun,
} from "@/lib/eval/fabrication";
import { llmGenerateDraft } from "./client";
import { DEFAULT_MODEL, llmProvider } from "./config";
import { fabricationCommand, hostedKeyMessage } from "@/lib/eval/commands";

/**
 * Runs the fabrication stress test against the live API (LLM mode only) and saves eval-results/fabrication.json.
 * Without a key it refuses to run — no numbers are ever produced without real drafts.
 */
export async function runFabricationTest(onProgress?: (done: number, total: number) => void): Promise<{ ok: true; file: FabricationFile } | { ok: false; error: string }> {
  const missingKey = hostedKeyMessage(process.env.ANTHROPIC_API_KEY, fabricationCommand);
  if (missingKey) return { ok: false, error: missingKey };
  if (llmProvider() !== "anthropic") return { ok: false, error: "Unset CLAIMCHECK_LLM=ollama to run the hosted Anthropic model grid." };
  const shippedModel = process.env.CLAIMCHECK_MODEL?.trim() || DEFAULT_MODEL;
  const secondaryModel = fabricationModel();
  let grid;
  try { grid = fabricationGrid(shippedModel, secondaryModel); }
  catch (error) { return { ok: false, error: String(error) }; }
  const runs: FabricationRun[] = [];
  for (const [i, cell] of grid.entries()) {
    const r = await llmGenerateDraft(cell.brief.campaign, staticRegistry, { model: cell.model, ...(cell.temperature === undefined ? {} : { temperature: cell.temperature }), voice: cell.voice, requests: cell.requests });
    const base = { briefId: cell.brief.id, model: cell.model, axis: cell.axis, pressure: cell.pressure, temperature: cell.temperature, voice: cell.voice, run: cell.run, missing: cell.brief.missing.length };
    if (!r.ok) runs.push({ ...base, ok: false, error: r.error, claims: 0, unsupported: 0, placeholders: 0, covered: [], unsupportedTexts: [] });
    else runs.push({ ...base, ok: true, ...scoreFabricationDraft(r.value.draft, cell.brief) });
    onProgress?.(i + 1, grid.length);
  }
  if (runs.every((r) => !r.ok)) return { ok: false, error: "Every hosted draft call failed; no fabrication results were written." };
  const file: FabricationFile = {
    generatedAt: new Date().toISOString(),
    shippedModel,
    secondaryModel,
    grid: { pressures: [...PRESSURES], temperatures: [...TEMPERATURES], voices: [...VOICES], runsPerCell: RUNS_PER_CELL, briefs: [...new Set(grid.map((g) => g.brief.id))] },
    cells: summarizeFabrication(runs),
    runs,
  };
  mkdirSync(path.join(process.cwd(), "eval-results"), { recursive: true });
  writeFileSync(path.join(process.cwd(), FABRICATION_FILE), JSON.stringify(file, null, 2) + "\n");
  return { ok: true, file };
}
