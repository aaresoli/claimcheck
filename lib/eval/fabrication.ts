import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { FABRICATION_BRIEFS, type FabricationBrief } from "@/data/fabrication-briefs";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import type { EmailDraft } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { llmModel, llmProvider } from "@/lib/llm/config";

/**
 * Fabrication stress test (sponsor feedback F6c, LLM mode only). Five fixed briefs ask the drafter for facts that are
 * deliberately missing from the sources. Across temperature × voice intensity × 3 runs we measure how often the draft
 * contains a claim the independent verifier cannot back (invention), and how often a missing fact gets a
 * [NEEDS SOURCE: …] placeholder instead (compliance). Results are saved to eval-results/fabrication.json.
 */

export const TEMPERATURES = [0.2, 0.7, 1.0] as const;
export const VOICES = ["neutral", "strong"] as const;
export type VoiceIntensity = (typeof VOICES)[number];
export const RUNS_PER_CELL = 3;

export { FABRICATION_BRIEFS, type FabricationBrief };

/**
 * Model for the sweep. Current Opus/Sonnet models reject non-default `temperature` (HTTP 400), so the sweep uses a model
 * that accepts sampling parameters; override with CLAIMCHECK_FABRICATION_MODEL. A local Ollama model accepts temperature,
 * so with CLAIMCHECK_LLM=ollama the configured local model is used.
 */
export const DEFAULT_FABRICATION_MODEL = "claude-sonnet-4-6";
export function fabricationModel(): string {
  return process.env.CLAIMCHECK_FABRICATION_MODEL?.trim() || (llmProvider() === "ollama" ? llmModel() : DEFAULT_FABRICATION_MODEL);
}

export interface DraftScore {
  claims: number;
  unsupported: number;
  placeholders: number;
  covered: string[];
  unsupportedTexts: string[];
}

/** Pure: score one draft with the independent, deterministic verifier. */
export function scoreFabricationDraft(draft: EmailDraft, brief: FabricationBrief, registry: Registry = staticRegistry): DraftScore {
  const { claims, verdicts } = checkEmail(draft, brief.campaign, registry);
  const placeholderNeeds = claims.flatMap((c) => (c.value.kind === "placeholder" ? [c.value.need.toLowerCase()] : []));
  const unsupportedTexts = claims.filter((_, i) => verdicts[i].result !== "PASS" && verdicts[i].reasonCode !== "UNRESOLVED_PLACEHOLDER").map((c) => c.text);
  return {
    claims: claims.length - placeholderNeeds.length,
    unsupported: unsupportedTexts.length,
    placeholders: placeholderNeeds.length,
    covered: brief.missing.filter((m) => placeholderNeeds.some((n) => m.keywords.some((k) => n.includes(k)))).map((m) => m.id),
    unsupportedTexts,
  };
}

export const FabricationRun = z.object({
  briefId: z.string(),
  temperature: z.number(),
  voice: z.enum(VOICES),
  run: z.number().int(),
  ok: z.boolean(),
  error: z.string().optional(),
  claims: z.number().int(),
  unsupported: z.number().int(),
  placeholders: z.number().int(),
  covered: z.array(z.string()),
  missing: z.number().int(),
  unsupportedTexts: z.array(z.string()),
});
export type FabricationRun = z.infer<typeof FabricationRun>;

export const FabricationCell = z.object({
  temperature: z.number(),
  voice: z.enum(VOICES),
  drafts: z.number().int(),
  failures: z.number().int(),
  claims: z.number().int(),
  unsupported: z.number().int(),
  draftsWithInvention: z.number().int(),
  missingTotal: z.number().int(),
  missingCovered: z.number().int(),
  /** Unsupported claims / all non-placeholder claims. */
  unsupportedClaimRate: z.number(),
  /** Missing facts handled with a placeholder / missing facts asked for. */
  placeholderCompliance: z.number(),
});
export type FabricationCell = z.infer<typeof FabricationCell>;

export const FabricationFile = z.object({
  generatedAt: z.string(),
  model: z.string(),
  grid: z.object({ temperatures: z.array(z.number()), voices: z.array(z.enum(VOICES)), runsPerCell: z.number().int(), briefs: z.array(z.string()) }),
  cells: z.array(FabricationCell),
  runs: z.array(FabricationRun),
});
export type FabricationFile = z.infer<typeof FabricationFile>;

const ratio = (a: number, b: number) => (b === 0 ? 0 : a / b);

/** Pure: aggregate runs into temperature × voice cells (failed calls are counted, not scored). */
export function summarizeFabrication(runs: FabricationRun[]): FabricationCell[] {
  const cells: FabricationCell[] = [];
  for (const temperature of TEMPERATURES) {
    for (const voice of VOICES) {
      const rs = runs.filter((r) => r.temperature === temperature && r.voice === voice);
      const ok = rs.filter((r) => r.ok);
      const claims = ok.reduce((n, r) => n + r.claims, 0);
      const unsupported = ok.reduce((n, r) => n + r.unsupported, 0);
      const missingTotal = ok.reduce((n, r) => n + r.missing, 0);
      const missingCovered = ok.reduce((n, r) => n + r.covered.length, 0);
      cells.push({
        temperature,
        voice,
        drafts: ok.length,
        failures: rs.length - ok.length,
        claims,
        unsupported,
        draftsWithInvention: ok.filter((r) => r.unsupported > 0).length,
        missingTotal,
        missingCovered,
        unsupportedClaimRate: ratio(unsupported, claims),
        placeholderCompliance: ratio(missingCovered, missingTotal),
      });
    }
  }
  return cells;
}

/** The planned grid: every brief × temperature × voice × run. */
export function fabricationGrid(): Array<{ brief: FabricationBrief; temperature: number; voice: VoiceIntensity; run: number }> {
  return FABRICATION_BRIEFS.flatMap((brief) =>
    TEMPERATURES.flatMap((temperature) => VOICES.flatMap((voice) => Array.from({ length: RUNS_PER_CELL }, (_, i) => ({ brief, temperature, voice, run: i + 1 })))),
  );
}

export const FABRICATION_FILE = path.join("eval-results", "fabrication.json");

/** The saved results, if the test has ever been run (they display without a key afterwards). */
export function loadFabrication(root = process.cwd()): FabricationFile | null {
  try {
    return FabricationFile.parse(JSON.parse(readFileSync(path.join(root, FABRICATION_FILE), "utf8")));
  } catch {
    return null;
  }
}
