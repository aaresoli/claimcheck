"use server";

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadCorpus } from "@/lib/eval/corpus";
import { runEvaluation } from "@/lib/eval/harness";
import type { EvalFile } from "@/lib/eval/load";
import { effectiveRegistry, logActivity, newId, updateState } from "@/lib/runtime/store";
import { staticRegistry } from "@/lib/domain/registry";

/**
 * Re-run the evaluation over the committed corpus. Uses the committed registry (not demo overrides), so the
 * numbers are comparable run to run; a note is added if overrides exist.
 */
export async function runEvalAction(): Promise<{ ok: true; generatedAt: string; overridesIgnored: boolean }> {
  const main = runEvaluation(loadCorpus("main"), "main", staticRegistry);
  const hItems = loadCorpus("holdout");
  const holdout = hItems.length ? runEvaluation(hItems, "holdout", staticRegistry) : null;
  const file: EvalFile = { generatedAt: main.generatedAt, mode: "mock", main, holdout };
  const dir = path.join(process.cwd(), ".runtime");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "eval-latest.json"), JSON.stringify(file));
  const overridesIgnored = effectiveRegistry().sources.some((s, i) => s !== staticRegistry.sources[i]);
  await updateState((state) => logActivity(state, "evaluation", `Evaluation run: ${main.metrics.caught}/${main.metrics.plantedTotal} caught (main)`));
  revalidatePath("/evaluate");
  revalidatePath("/");
  return { ok: true, generatedAt: file.generatedAt, overridesIgnored };
}

const BlindInput = z.object({
  reviewer: z.string().trim().max(120),
  answers: z.array(z.object({ itemId: z.string(), guess: z.enum(["w-hotels", "courtyard"]) })).min(1).max(30),
});

export async function submitBlindAction(input: unknown): Promise<{ correct: number; total: number; answers: Array<{ itemId: string; truth: string; guess: string }> }> {
  const b = BlindInput.parse(input);
  const all = [...loadCorpus("main"), ...loadCorpus("holdout")];
  const answers = b.answers.map((a) => {
    const truth = all.find((x) => x.email.id === a.itemId)?.email.brandId;
    if (!truth) throw new Error("Unknown item");
    return { itemId: a.itemId, truth, guess: a.guess };
  });
  const correct = answers.filter((a) => a.truth === a.guess).length;
  await updateState((state) => {
    state.blindTests.unshift({ id: newId("BLD"), at: new Date().toISOString(), reviewer: b.reviewer || "Anonymous", answers, correct, total: answers.length });
    logActivity(state, "blind-test", `Blind brand test: ${correct}/${answers.length} correct`);
  });
  revalidatePath("/evaluate");
  return { correct, total: answers.length, answers };
}
