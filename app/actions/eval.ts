"use server";

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadCorpus } from "@/lib/eval/corpus";
import { runEvaluation, runEvaluationWithExtra } from "@/lib/eval/harness";
import { llmConfigured } from "@/lib/llm/config";
import { llmExtractClaims } from "@/lib/llm/client";
import type { EvalFile } from "@/lib/eval/load";
import { effectiveRegistry, logActivity, newId, updateState } from "@/lib/runtime/store";
import { staticRegistry } from "@/lib/domain/registry";

/**
 * Re-run the evaluation over the committed corpus. Uses the committed registry (not demo overrides), so the
 * numbers are comparable run to run; a note is added if overrides exist.
 */
export async function runEvalAction(input: unknown = {}): Promise<{ ok: true; generatedAt: string; overridesIgnored: boolean; note?: string }> {
  const { llm } = z.object({ llm: z.boolean().default(false) }).parse(input ?? {});
  const hItems = loadCorpus("holdout");
  const bItems = loadCorpus("holdout-b");
  const cItems = loadCorpus("holdout-c");
  let file: EvalFile;
  let note: string | undefined;
  if (llm && llmConfigured()) {
    const extract = async (item: (typeof hItems)[number]) => {
      const r = await llmExtractClaims(item.email.email, item.email.campaign, staticRegistry);
      return r.ok ? r.value : null;
    };
    const main = await runEvaluationWithExtra(loadCorpus("main"), "main", extract);
    const holdout = hItems.length ? await runEvaluationWithExtra(hItems, "holdout", extract) : null;
    const holdoutB = bItems.length ? await runEvaluationWithExtra(bItems, "holdout-b", extract) : null;
    const holdoutC = cItems.length ? await runEvaluationWithExtra(cItems, "holdout-c", extract) : null;
    const failures = main.llmFailures + (holdout?.llmFailures ?? 0) + (holdoutB?.llmFailures ?? 0) + (holdoutC?.llmFailures ?? 0);
    if (failures) note = `LLM extraction failed for ${failures} email(s); those were scored rules-only.`;
    file = { generatedAt: main.generatedAt, mode: "llm", main, holdout, holdoutB, holdoutC };
  } else {
    const main = runEvaluation(loadCorpus("main"), "main", staticRegistry);
    const holdout = hItems.length ? runEvaluation(hItems, "holdout", staticRegistry) : null;
    const holdoutB = bItems.length ? runEvaluation(bItems, "holdout-b", staticRegistry) : null;
    const holdoutC = cItems.length ? runEvaluation(cItems, "holdout-c", staticRegistry) : null;
    file = { generatedAt: main.generatedAt, mode: "mock", main, holdout, holdoutB, holdoutC };
  }
  const main = file.main;
  const dir = path.join(process.cwd(), ".runtime");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "eval-latest.json"), JSON.stringify(file));
  const overridesIgnored = effectiveRegistry().sources.some((s, i) => s !== staticRegistry.sources[i]);
  await updateState((state) => logActivity(state, "evaluation", `Evaluation run: ${main.metrics.caught}/${main.metrics.plantedTotal} caught (main)`));
  revalidatePath("/evaluate");
  revalidatePath("/");
  return { ok: true, generatedAt: file.generatedAt, overridesIgnored, note };
}

const BlindInput = z.object({
  reviewer: z.string().trim().max(120),
  answers: z.array(z.object({ itemId: z.string(), guess: z.enum(["w-hotels", "courtyard"]) })).min(1).max(30),
});

export async function submitBlindAction(input: unknown): Promise<{ correct: number; total: number; answers: Array<{ itemId: string; truth: string; guess: string }> }> {
  const b = BlindInput.parse(input);
  const all = [...loadCorpus("main"), ...loadCorpus("holdout"), ...loadCorpus("holdout-b"), ...loadCorpus("holdout-c")];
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
