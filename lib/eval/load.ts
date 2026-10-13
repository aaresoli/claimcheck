import { readFileSync } from "node:fs";
import path from "node:path";
import type { EvalReport } from "./harness";

export interface EvalFile {
  generatedAt: string;
  mode: "mock" | "llm";
  main: EvalReport;
  holdout: EvalReport | null;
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
