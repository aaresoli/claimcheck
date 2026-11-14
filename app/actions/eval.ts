"use server";

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ALL_CORPUS_SETS, loadCorpus } from "@/lib/eval/corpus";
import { runEvaluation, runEvaluationWithExtra } from "@/lib/eval/harness";
import { llmConfigured, llmModel, llmProvider } from "@/lib/llm/config";
import { addLinkSummary, linkingEnabled, llmCheckAndLink, NO_LINK_TOTALS, type LinkTotals } from "@/lib/link";
import { runFabricationTest } from "@/lib/llm/fabrication";
import type { EvalFile } from "@/lib/eval/load";
import { effectiveRegistry, logActivity, newId, updateState } from "@/lib/runtime/store";
import { staticRegistry } from "@/lib/domain/registry";
import { brands } from "@/data/brands";
import { saveStudyBlind } from "@/lib/eval/study-store";
import { runtimeDir } from "@/lib/runtime/paths";

/**
 * Re-run the evaluation over the committed corpus. Uses the committed registry (not demo overrides), so the
 * numbers are comparable run to run; a note is added if overrides exist.
 */
export async function runEvalAction(input: unknown = {}): Promise<{ ok: true; generatedAt: string; overridesIgnored: boolean; note?: string }> {
  const { llm } = z.object({ llm: z.boolean().default(false) }).parse(input ?? {});
  const hItems = loadCorpus("holdout");
  const bItems = loadCorpus("holdout-b");
  const cItems = loadCorpus("holdout-c");
  const v2Items = loadCorpus("v2");
  const hv2Items = loadCorpus("holdout-v2");
  const eItems = loadCorpus("holdout-e");
  const fItems = loadCorpus("holdout-f");
  const dItems = loadCorpus("holdout-d");
  const iItems = loadCorpus("holdout-i");
  const jItems = loadCorpus("holdout-j");
  const kItems = loadCorpus("holdout-k");
  const lItems = loadCorpus("holdout-l");
  const mItems = loadCorpus("holdout-m");
  const nItems = loadCorpus("holdout-n");
  const oItems = loadCorpus("holdout-o");
  const pItems = loadCorpus("holdout-p");
  const qItems = loadCorpus("holdout-q");
  const rItems = loadCorpus("holdout-r");
  let file: EvalFile;
  let note: string | undefined;
  if (llm && llmConfigured()) {
    // Both LLM passes (extraction + sentence pass), combined exactly as the review check combines them, then source
    // linking as the review check runs it (off with CLAIMCHECK_LINK=off).
    let partial = 0;
    let linkTotals: LinkTotals = NO_LINK_TOTALS;
    const extract = async (item: (typeof hItems)[number]) => {
      const r = await llmCheckAndLink(item.email.email, item.email.campaign, staticRegistry);
      if (!r.ok) return null;
      if (!r.value.check.extraction.ok || !r.value.check.sentencePass.ok) partial += 1;
      linkTotals = addLinkSummary(linkTotals, r.value.summary);
      return { claims: r.value.check.claims, links: r.value.links };
    };
    const main = await runEvaluationWithExtra(loadCorpus("main"), "main", extract);
    const holdout = hItems.length ? await runEvaluationWithExtra(hItems, "holdout", extract) : null;
    const holdoutB = bItems.length ? await runEvaluationWithExtra(bItems, "holdout-b", extract) : null;
    const holdoutC = cItems.length ? await runEvaluationWithExtra(cItems, "holdout-c", extract) : null;
    const v2 = v2Items.length ? await runEvaluationWithExtra(v2Items, "v2", extract) : null;
    const holdoutV2 = hv2Items.length ? await runEvaluationWithExtra(hv2Items, "holdout-v2", extract) : null;
    const holdoutE = eItems.length ? await runEvaluationWithExtra(eItems, "holdout-e", extract) : null;
    const holdoutF = fItems.length ? await runEvaluationWithExtra(fItems, "holdout-f", extract) : null;
    const holdoutD = dItems.length ? await runEvaluationWithExtra(dItems, "holdout-d", extract) : null;
    const holdoutI = iItems.length ? await runEvaluationWithExtra(iItems, "holdout-i", extract) : null;
    const holdoutJ = jItems.length ? await runEvaluationWithExtra(jItems, "holdout-j", extract) : null;
    const holdoutK = kItems.length ? await runEvaluationWithExtra(kItems, "holdout-k", extract) : null;
    const holdoutL = lItems.length ? await runEvaluationWithExtra(lItems, "holdout-l", extract) : null;
    const holdoutM = mItems.length ? await runEvaluationWithExtra(mItems, "holdout-m", extract) : null;
    const holdoutN = nItems.length ? await runEvaluationWithExtra(nItems, "holdout-n", extract) : null;
    const holdoutO = oItems.length ? await runEvaluationWithExtra(oItems, "holdout-o", extract) : null;
    const holdoutP = pItems.length ? await runEvaluationWithExtra(pItems, "holdout-p", extract) : null;
    const holdoutQ = qItems.length ? await runEvaluationWithExtra(qItems, "holdout-q", extract) : null;
    const holdoutR = rItems.length ? await runEvaluationWithExtra(rItems, "holdout-r", extract) : null;
    const combined = v2 ? await runEvaluationWithExtra([...loadCorpus("main"), ...v2Items], "combined", extract) : null;
    const failures = [main, holdout, holdoutB, holdoutC, v2, holdoutV2, holdoutE, holdoutF, holdoutD, holdoutI, holdoutJ, holdoutK, holdoutL, holdoutM, holdoutN, holdoutO, holdoutP, holdoutQ, holdoutR].reduce((n, r) => n + (r?.llmFailures ?? 0), 0);
    const notes = [
      ...(failures ? [`Both LLM passes failed for ${failures} email(s); those were scored rules-only.`] : []),
      ...(partial ? [`One of the two LLM passes failed for ${partial} email run(s); those were scored with the other pass and rules.`] : []),
      ...(linkTotals.failed ? [`AI source linking failed for ${linkTotals.failed} email run(s); those kept their unlinked results.`] : []),
    ];
    if (notes.length) note = notes.join(" ");
    file = { generatedAt: main.generatedAt, mode: "llm", provider: llmProvider() ?? undefined, model: llmModel(), sentencePass: true, linking: { ran: linkingEnabled(), bySet: { all: linkTotals } }, main, v2, combined, holdout, holdoutB, holdoutC, holdoutV2, holdoutE, holdoutF, holdoutD, holdoutI, holdoutJ, holdoutK, holdoutL, holdoutM, holdoutN, holdoutO, holdoutP, holdoutQ, holdoutR };
  } else {
    const main = runEvaluation(loadCorpus("main"), "main", staticRegistry);
    const holdout = hItems.length ? runEvaluation(hItems, "holdout", staticRegistry) : null;
    const holdoutB = bItems.length ? runEvaluation(bItems, "holdout-b", staticRegistry) : null;
    const holdoutC = cItems.length ? runEvaluation(cItems, "holdout-c", staticRegistry) : null;
    const v2 = v2Items.length ? runEvaluation(v2Items, "v2", staticRegistry) : null;
    const combined = v2Items.length ? runEvaluation([...loadCorpus("main"), ...v2Items], "combined", staticRegistry) : null;
    const holdoutV2 = hv2Items.length ? runEvaluation(hv2Items, "holdout-v2", staticRegistry) : null;
    const holdoutE = eItems.length ? runEvaluation(eItems, "holdout-e", staticRegistry) : null;
    const holdoutF = fItems.length ? runEvaluation(fItems, "holdout-f", staticRegistry) : null;
    const holdoutD = dItems.length ? runEvaluation(dItems, "holdout-d", staticRegistry) : null;
    const holdoutI = iItems.length ? runEvaluation(iItems, "holdout-i", staticRegistry) : null;
    const holdoutJ = jItems.length ? runEvaluation(jItems, "holdout-j", staticRegistry) : null;
    const holdoutK = kItems.length ? runEvaluation(kItems, "holdout-k", staticRegistry) : null;
    const holdoutL = lItems.length ? runEvaluation(lItems, "holdout-l", staticRegistry) : null;
    const holdoutM = mItems.length ? runEvaluation(mItems, "holdout-m", staticRegistry) : null;
    const holdoutN = nItems.length ? runEvaluation(nItems, "holdout-n", staticRegistry) : null;
    const holdoutO = oItems.length ? runEvaluation(oItems, "holdout-o", staticRegistry) : null;
    const holdoutP = pItems.length ? runEvaluation(pItems, "holdout-p", staticRegistry) : null;
    const holdoutQ = qItems.length ? runEvaluation(qItems, "holdout-q", staticRegistry) : null;
    const holdoutR = rItems.length ? runEvaluation(rItems, "holdout-r", staticRegistry) : null;
    file = { generatedAt: main.generatedAt, mode: "mock", main, v2, combined, holdout, holdoutB, holdoutC, holdoutV2, holdoutE, holdoutF, holdoutD, holdoutI, holdoutJ, holdoutK, holdoutL, holdoutM, holdoutN, holdoutO, holdoutP, holdoutQ, holdoutR };
  }
  const main = file.main;
  const dir = runtimeDir();
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "eval-latest.json"), JSON.stringify(file));
  const overridesIgnored = effectiveRegistry().sources.some((s, i) => s !== staticRegistry.sources[i]);
  await updateState((state) => logActivity(state, "evaluation", `Evaluation run: ${main.metrics.caught}/${main.metrics.plantedTotal} caught (main)`));
  revalidatePath("/evaluate");
  revalidatePath("/");
  return { ok: true, generatedAt: file.generatedAt, overridesIgnored, note };
}

import { createBlindSession, readBlindSession, completeBlindSession } from "@/lib/eval/blind-store";

export async function createBlindSessionAction(input: { itemIds: string[]; studySessionId?: string }) {
  const parsed = z.object({
    itemIds: z.array(z.string().min(1)).min(1),
    studySessionId: z.string().uuid().optional(),
  }).parse(input);
  return (await createBlindSession(parsed)).id;
}

const BlindAnswerSchema = z.object({
  itemId: z.string().min(1, "Item ID is required"),
  guess: z.string().refine((g) => brands.some((b) => b.id === g), "Unknown brand"),
});

const BlindInput = z.object({
  blindSessionId: z.string().uuid("A server-issued blind session ID is required"),
  reviewer: z.string().trim().max(120),
  studySessionId: z.string().uuid().optional(),
  answers: z.array(BlindAnswerSchema).min(1),
});

export async function submitBlindAction(input: unknown): Promise<{ correct: number; total: number; answers: Array<{ itemId: string; truth: string; guess: string }> }> {
  const b = BlindInput.parse(input);
  const session = readBlindSession(b.blindSessionId);
  if (!session || session.status !== "open") {
    throw new Error("Blind test session is not open or invalid");
  }

  const answerItemIds = new Set(b.answers.map((a) => a.itemId));
  if (
    b.answers.length !== session.itemIds.length ||
    answerItemIds.size !== session.itemIds.length ||
    session.itemIds.some((id) => !answerItemIds.has(id))
  ) {
    throw new Error("Answers must contain exactly the 8 items issued for this session, each once");
  }

  const all = ALL_CORPUS_SETS.flatMap((set) => loadCorpus(set));
  const answers = b.answers.map((a) => {
    const truth = all.find((x) => x.email.id === a.itemId)?.email.brandId;
    if (!truth) throw new Error("Unknown item");
    return { itemId: a.itemId, truth, guess: a.guess };
  });
  const correct = answers.filter((a) => a.truth === a.guess).length;

  await completeBlindSession(b.blindSessionId);

  await updateState((state) => {
    state.blindTests.unshift({ id: newId("BLD"), at: new Date().toISOString(), reviewer: b.reviewer || "Anonymous", answers, correct, total: answers.length });
    logActivity(state, "blind-test", `Blind brand test: ${correct}/${answers.length} correct`);
  });
  if (b.studySessionId) await saveStudyBlind(b.studySessionId, { at: new Date().toISOString(), answers, correct, total: answers.length });
  try {
    revalidatePath("/evaluate");
  } catch {
    /* ignore outside request context (e.g. unit tests) */
  }
  return { correct, total: answers.length, answers };
}

/** Fabrication stress test (F6c): local or hosted model; saves eval-results/fabrication.json so results display without a model later. */
export async function runFabricationAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await runFabricationTest();
  if (!r.ok) return r;
  await updateState((state) => logActivity(state, "evaluation", `Fabrication stress test: ${r.file.runs.length} drafts with ${r.file.shippedModel === r.file.secondaryModel ? r.file.shippedModel : `${r.file.shippedModel} and ${r.file.secondaryModel}`} (${r.file.provider === "ollama" ? "local" : "hosted"})`));
  revalidatePath("/evaluate");
  return { ok: true };
}
