import { readFileSync } from "node:fs";
import path from "node:path";
import type { EvalReport } from "./harness";

export interface EvalFile {
  generatedAt: string;
  mode: "mock" | "llm";
  main: EvalReport;
  holdout: EvalReport | null;
  /** Fresh holdout written after the M10a extractor iteration (absent in older result files). */
  holdoutB?: EvalReport | null;
  /** Holdout C, written before the holdout-B fixes (absent in older result files). */
  holdoutC?: EvalReport | null;
  /** Corpus v2: sponsor-feedback error types (links, exceptions, opt-ins, placeholders, edits after a check). */
  v2?: EvalReport | null;
}

/** Latest evaluation: a run triggered from the UI (/.runtime) if present, else the committed eval-results/latest.json. */
export function loadLatestEval(): { file: EvalFile; origin: "runtime" | "committed" } | null {
  const candidates: Array<[string, "runtime" | "committed"]> = [
    [path.join(process.cwd(), ".runtime", "eval-latest.json"), "runtime"],
    [path.join(process.cwd(), "eval-results", "latest.json"), "committed"],
  ];
  for (const [p, origin] of candidates) {
    try {
      return { file: JSON.parse(readFileSync(p, "utf8")) as EvalFile, origin };
    } catch {
      /* try next */
    }
  }
  return null;
}

/** First-run results recorded before the M10a extractor iteration (the uncontaminated holdout baseline). */
export function loadBaselineBeforeM10(): EvalFile | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "eval-results", "baseline-before-m10.json"), "utf8")) as EvalFile;
  } catch {
    return null;
  }
}
