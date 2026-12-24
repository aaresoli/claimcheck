import { expect, it } from "vitest";
import { gateSet } from "../../scripts/record-llm-fixtures";

/** The LLM regression gate on development set Q; see llm-replay.test.ts. */
it("LLM regression gate, holdout-q: every request has a recorded answer and no score is worse than the baseline", async () => {
  const { problems } = await gateSet("holdout-q");
  expect(problems, problems.join("\n")).toEqual([]);
}, 60_000);
