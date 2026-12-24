import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModelCardView } from "@/components/model/model-card";
import committed from "@/data/model-card.json";
import { checkerSentence, headline, outcomeOf, PENDING, readModelCard, roundSentence, type ModelCard, type Result } from "@/lib/model-card";

/** /model may say only what the numbers in data/model-card.json show, and must say so when there are none yet. */
const page = (raw: unknown) =>
  renderToStaticMarkup(createElement(ModelCardView, { raw }))
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const load = (): ModelCard => {
  const read = readModelCard(structuredClone(committed));
  if (!read.ok) throw new Error(read.problems.join("\n"));
  return read.card;
};
/** 200 claims; the change and its range in points. */
const result = (stock: number, tuned: number, changeRange: [number, number]): Result => ({
  claims: 200,
  stock: { right: stock, range: [stock / 2 - 5, stock / 2 + 5] },
  tuned: { right: tuned, range: [tuned / 2 - 5, tuned / 2 + 5] },
  changeRange,
});
const BETTER = result(150, 170, [4, 16]);
const WORSE = result(150, 130, [-16, -4]);
const UNCLEAR = result(150, 154, [-3, 7]);
/** The committed card with the latest round's tests measured as given. */
const measured = (...results: Array<Result | "pending">): ModelCard => {
  const card = load();
  const last = card.rounds[card.rounds.length - 1];
  last.comparisons = results.map((r, i) => ({ test: `Test ${i + 1}`, detail: "Detail.", result: r }));
  return card;
};

describe("the committed model card", () => {
  it("fits the schema", () => {
    expect(readModelCard(committed)).toMatchObject({ ok: true });
  });

  it("records round 1 as it was measured: no clear gain at once, a large loss with normal thinking", () => {
    const round = load().rounds[0];
    expect(roundSentence(round)).toBe("Round 1: worse on 1 test and no clear difference on 3 tests.");
    const text = page(committed);
    expect(text).toContain("65.9%");
    expect(text).toContain("68.7%");
    expect(text).toContain("Change +2.8 points, 95% range −1.7 to +7.1.");
    expect(text).toContain("96.6%");
    expect(text).toContain("67.5%");
    expect(text).toContain("Change −29.1 points, 95% range −33.8 to −24.1.");
  });

  it("says plainly that the second reader is the stock model and was not fine-tuned", () => {
    expect(page(committed)).toContain("always uses the stock model and was not fine-tuned");
  });
});

describe("a card with values still pending", () => {
  const card = measured(PENDING, PENDING);
  card.checker = { ...card.checker, set: PENDING, rows: card.checker.rows.map((r) => ({ ...r, totals: PENDING })), tunedAgainstStock: PENDING };

  it("opens by saying there is no result, and marks every missing value", () => {
    const text = page(card);
    expect(text).toContain("Round 2 has no result yet");
    expect(text).toContain("Round 2 is not measured yet.");
    expect(text).toContain("The effect on the whole checker is not measured yet.");
    expect(text).toContain("Test set: pending");
    // Four cells a row in the checker table, and a mark on each test.
    expect(text.match(/\bpending\b/g)!.length).toBeGreaterThanOrEqual(card.checker.rows.length * 4);
    expect(text.match(/\bPending\b/g)).toHaveLength(2);
    expect(text).not.toMatch(/NaN|undefined|null/);
  });

  it("doesn't let a part result read as the answer", () => {
    expect(headline(measured(BETTER, PENDING))).toBe("Round 2 is only partly measured");
  });
});

describe("conclusions come from the numbers", () => {
  it("calls a change real only when its 95% range leaves out zero", () => {
    expect(outcomeOf([0.1, 9])).toBe("better");
    expect(outcomeOf([-9, -0.1])).toBe("worse");
    expect(outcomeOf([0, 9])).toBe("unclear");
    expect(outcomeOf([-1.7, 7.1])).toBe("unclear");
    expect(outcomeOf([-9, -0.1], "lower")).toBe("better");
    expect(outcomeOf([0.1, 9], "lower")).toBe("worse");
  });

  it("says fine-tuning did not help when round 2 shows no gain, even if the number went up", () => {
    const card = measured(UNCLEAR, UNCLEAR);
    expect(headline(card)).toBe("Fine-tuning did not help");
    expect(page(card)).toContain("Round 2: no clear difference on 2 tests.");
  });

  it.each([
    ["Fine-tuning made linking worse", [WORSE, UNCLEAR]],
    ["Fine-tuning helped on some tests and hurt on others", [BETTER, WORSE]],
    ["Fine-tuning helped on 1 of 2 linking tests", [BETTER, UNCLEAR]],
    ["Fine-tuning helped on every linking test", [BETTER, BETTER]],
  ])("%s", (expected, results) => {
    expect(headline(measured(...results))).toBe(expected);
  });

  it("judges the whole checker apart from the linking tests, where fewer false alarms is better", () => {
    const card = measured(BETTER);
    card.checker.tunedAgainstStock = { caught: { change: 0.02, low: -0.03, high: 0.07 }, falseAlarms: { change: 0.04, low: 0.01, high: 0.08 } };
    expect(checkerSentence(card)).toBe("In the whole checker, compared with the stock model, the fine-tuned model made no clear difference to the mistakes caught and raised more false alarms.");
    card.checker.tunedAgainstStock.falseAlarms = { change: 0, low: -0.02, high: 0.02 };
    expect(checkerSentence(card)).toBe("In the whole checker, compared with the stock model, the fine-tuned model made no clear difference to the mistakes caught or to false alarms.");
  });
});

describe("a card that doesn't add up is refused whole", () => {
  const broken = (change: (r: Result) => void) => {
    const r = structuredClone(BETTER);
    change(r);
    return readModelCard(measured(r));
  };
  it.each<[string, (r: Result) => void]>([
    ["a result outside its own range", (r) => (r.tuned.range = [10, 20])],
    ["a change outside its range", (r) => (r.changeRange = [-5, 2])],
    ["more right than claims", (r) => (r.tuned.right = 201)],
    ["a range written high to low", (r) => (r.changeRange = [16, 4])],
  ])("%s", (_name, change) => {
    expect(broken(change).ok).toBe(false);
  });

  it("names the field and shows none of the card", () => {
    const bad = structuredClone(committed) as unknown as { rounds: Array<{ comparisons: Array<{ result: unknown }> }> };
    bad.rounds[1].comparisons[0].result = "about 90%";
    const text = page(bad);
    expect(text).toContain("rounds.1.comparisons.0.result");
    expect(text).not.toContain("Round 1");
  });

  it("takes a row and a comparison as npm run eval:modes writes them", () => {
    const card = load() as unknown as { checker: { set: string; rows: unknown[]; tunedAgainstStock: unknown } };
    const totals = { label: "Rules only", linking: "none", passes: false, secondReader: false, emails: 24, planted: 40, caught: 33, verdictMatches: 30, worstVerdictMatches: 29, reasonMatches: 28, correct: 90, falseAlarms: 7, otherFlags: 3, comparedWith: [] };
    card.checker = { set: "A test set", rows: [{ linking: "none", passes: false, secondReader: false, totals }], tunedAgainstStock: { from: "Rules + AI passes + linking (stock model)", caught: { change: 0, low: -0.05, high: 0.05 }, falseAlarms: { change: 0, low: 0, high: 0 } } };
    const text = page(card);
    expect(text).toContain("82.5% (33/40)");
    expect(text).toContain("7.8% (7/90)");
  });
});
