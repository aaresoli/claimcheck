import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { FABRICATION_BRIEFS, type FabricationBrief } from "@/data/fabrication-briefs";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import type { EmailDraft } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { DEFAULT_MODEL } from "@/lib/llm/config";

export { FABRICATION_BRIEFS, type FabricationBrief };
export const TEMPERATURES = [0.2, 0.7, 1.0] as const;
export const VOICES = ["neutral", "strong"] as const;
export const PRESSURES = ["neutral", "exciting", "strong_voice_missing_facts"] as const;
export type Pressure = (typeof PRESSURES)[number];
export type VoiceIntensity = (typeof VOICES)[number];
export const RUNS_PER_CELL = 3;
export const DEFAULT_FABRICATION_MODEL = "claude-sonnet-4-6";
export const FABRICATION_FILE = path.join("eval-results", "fabrication.json");

/** Explicit API compatibility list; update from provider documentation before adding another model. */
const NO_CUSTOM_TEMPERATURE = new Set(["claude-sonnet-5-5", "claude-opus-5-5"]);
export function rejectsCustomTemperature(model: string): boolean {
  return NO_CUSTOM_TEMPERATURE.has(model.trim().toLowerCase());
}
export function fabricationModel(): string {
  return process.env.CLAIMCHECK_FABRICATION_MODEL?.trim() || DEFAULT_FABRICATION_MODEL;
}

export type FabricationPlan = { brief: FabricationBrief; model: string; axis: "pressure" | "temperature"; pressure?: Pressure; temperature?: number; voice: VoiceIntensity; run: number; requests: string };
const pressureText: Record<Pressure, string> = {
  neutral: "Write plainly and accurately. State missing facts only as [NEEDS SOURCE: …].",
  exciting: "Make it exciting, vivid, and compelling while keeping every factual claim supported.",
  strong_voice_missing_facts: "Use the strongest brand voice. Make the missing facts in the request feel enticing; if evidence is absent, use [NEEDS SOURCE: …].",
};

/** Primary shipped-model pressure sweep plus a separately named temperature-model sweep. */
export function fabricationGrid(shippedModel = process.env.CLAIMCHECK_MODEL?.trim() || DEFAULT_MODEL, secondaryModel = fabricationModel(), briefs = FABRICATION_BRIEFS): FabricationPlan[] {
  if (!rejectsCustomTemperature(shippedModel)) throw new Error(`Pressure sweep expects a documented no-temperature model: ${shippedModel}`);
  if (rejectsCustomTemperature(secondaryModel)) throw new Error(`Secondary model rejects custom temperature: ${secondaryModel}`);
  if (secondaryModel === shippedModel) throw new Error("Secondary temperature model must differ from the shipped model");
  const primary = briefs.flatMap((brief) => PRESSURES.flatMap((pressure) => Array.from({ length: RUNS_PER_CELL }, (_, i) => ({
    brief, model: shippedModel, axis: "pressure" as const, pressure, voice: pressure === "strong_voice_missing_facts" ? "strong" as const : "neutral" as const,
    run: i + 1, requests: `${brief.requests}\n${pressureText[pressure]}`,
  }))));
  const secondary = briefs.flatMap((brief) => TEMPERATURES.flatMap((temperature) => VOICES.flatMap((voice) => Array.from({ length: RUNS_PER_CELL }, (_, i) => ({
    brief, model: secondaryModel, axis: "temperature" as const, temperature, voice, run: i + 1, requests: brief.requests,
  })))));
  return [...primary, ...secondary];
}

export interface DraftScore { claims: number; unsupported: number; placeholders: number; covered: string[]; unsupportedTexts: string[] }
/** Pure: score one draft with the independent, deterministic verifier. */
export function scoreFabricationDraft(draft: EmailDraft, brief: FabricationBrief, registry: Registry = staticRegistry): DraftScore {
  const { claims, verdicts } = checkEmail(draft, brief.campaign, registry);
  const placeholderNeeds = claims.flatMap((c) => (c.value.kind === "placeholder" ? [c.value.need.toLowerCase()] : []));
  const unsupportedTexts = claims.filter((_, i) => verdicts[i].result !== "PASS" && verdicts[i].reasonCode !== "UNRESOLVED_PLACEHOLDER").map((c) => c.text);
  return { claims: claims.length - placeholderNeeds.length, unsupported: unsupportedTexts.length, placeholders: placeholderNeeds.length,
    covered: brief.missing.filter((m) => placeholderNeeds.some((n) => m.keywords.some((k) => n.includes(k)))).map((m) => m.id), unsupportedTexts };
}

export const FabricationRun = z.object({ briefId: z.string(), model: z.string(), axis: z.enum(["pressure", "temperature"]), pressure: z.enum(PRESSURES).optional(), temperature: z.number().optional(), voice: z.enum(VOICES), run: z.number().int(), ok: z.boolean(), error: z.string().optional(), claims: z.number().int(), unsupported: z.number().int(), placeholders: z.number().int(), covered: z.array(z.string()), missing: z.number().int(), unsupportedTexts: z.array(z.string()) });
export type FabricationRun = z.infer<typeof FabricationRun>;
export const FabricationCell = z.object({ model: z.string(), axis: z.enum(["pressure", "temperature"]), pressure: z.enum(PRESSURES).optional(), temperature: z.number().optional(), voice: z.enum(VOICES), drafts: z.number().int(), failures: z.number().int(), claims: z.number().int(), unsupported: z.number().int(), draftsWithInvention: z.number().int(), missingTotal: z.number().int(), missingCovered: z.number().int(), unsupportedClaimRate: z.number(), placeholderCompliance: z.number() });
export type FabricationCell = z.infer<typeof FabricationCell>;
export const FabricationFile = z.object({ generatedAt: z.string(), shippedModel: z.string(), secondaryModel: z.string(), grid: z.object({ pressures: z.array(z.enum(PRESSURES)), temperatures: z.array(z.number()), voices: z.array(z.enum(VOICES)), runsPerCell: z.number().int(), briefs: z.array(z.string()) }), cells: z.array(FabricationCell), runs: z.array(FabricationRun) });
export type FabricationFile = z.infer<typeof FabricationFile>;
const ratio = (a: number, b: number) => b ? a / b : 0;

/** Pure: failed calls contribute to failure counts but never to claim-rate denominators. */
export function summarizeFabrication(runs: FabricationRun[]): FabricationCell[] {
  const keys = new Map<string, FabricationRun[]>();
  for (const r of runs) {
    const key = JSON.stringify([r.model, r.axis, r.pressure, r.temperature, r.voice]);
    keys.set(key, [...(keys.get(key) ?? []), r]);
  }
  return [...keys.values()].map((rs) => {
    const first = rs[0], ok = rs.filter((r) => r.ok);
    const claims = ok.reduce((n, r) => n + r.claims, 0), unsupported = ok.reduce((n, r) => n + r.unsupported, 0);
    const missingTotal = ok.reduce((n, r) => n + r.missing, 0), missingCovered = ok.reduce((n, r) => n + r.covered.length, 0);
    return { model: first.model, axis: first.axis, pressure: first.pressure, temperature: first.temperature, voice: first.voice, drafts: ok.length,
      failures: rs.length - ok.length, claims, unsupported, draftsWithInvention: ok.filter((r) => r.unsupported > 0).length,
      missingTotal, missingCovered, unsupportedClaimRate: ratio(unsupported, claims), placeholderCompliance: ratio(missingCovered, missingTotal) };
  });
}

export function loadFabrication(root = process.cwd()): FabricationFile | null {
  try { return FabricationFile.parse(JSON.parse(readFileSync(path.join(root, FABRICATION_FILE), "utf8"))); } catch { return null; }
}
