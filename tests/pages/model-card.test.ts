import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModelCardView } from "@/components/model/model-card";
import { BlindResult } from "@/components/overview/blind-result";
import committed from "@/data/model-card.json";
import { checkerSentence, headline, laterBlindSet, outcomeOf, PENDING, readModelCard, roundSentence, type ModelCard, type Result } from "@/lib/model-card";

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

/** The whole checker scored with stock and fine-tuned linking, over 50 mistakes and 100 correct claims. */
const scored = (stock: { caught: number; falseAlarms: number }, tuned: { caught: number; falseAlarms: number }): ModelCard["checker"] => {
  const totals = (t: typeof stock) => ({ planted: 50, verdictMatches: 20, reasonMatches: 20, correct: 100, ...t });
  return { set: "A test set", rows: [{ linking: "stock", passes: true, secondReader: false, totals: totals(stock) }, { linking: "tuned", passes: true, secondReader: false, totals: totals(tuned) }], tunedAgainstStock: PENDING };
};

describe("the committed model card", () => {
  it("fits the schema", () => {
    expect(readModelCard(committed)).toMatchObject({ ok: true });
  });

  it("records round 1 as it was measured: no clear gain at once, a large loss when it may reason", () => {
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

  it("records round 2 as it was measured, and why the tuned model still stays off", () => {
    const card = load();
    expect(headline(card)).toBe("In round 2, fine-tuning helped on 1 of 3 linking tests");
    expect(roundSentence(card.rounds[1])).toBe("Round 2: better than the stock model on 1 test and no clear difference on 2 tests.");
    const text = page(committed);
    expect(text).toContain("Change +1.8 points, 95% range +0.6 to +3.3.");
    expect(text).toContain("Change +1.1 points, 95% range −0.2 to +2.5.");
    expect(text).toContain("Round 2 missed its own bar by one claim, so it stays off");
  });

  it("records the blind run of the whole checker: no clear difference from the tuned model", () => {
    const { checker } = load();
    expect(checkerSentence(load())).toBe(
      "In the whole checker, compared with the stock model, the fine-tuned model made no clear difference to the mistakes caught or to false alarms.",
    );
    const caught = checker.rows.map((r) => (r.totals === PENDING ? PENDING : [r.totals.caught, r.totals.falseAlarms]));
    expect(caught).toEqual([[71, 50], [88, 79], [86, 80], [95, 81], [95, 82]]);
  });

  it("says how much the models were allowed to reason, which was little", () => {
    expect(page(committed)).toContain("Multi-step claims, with low reasoning effort");
    expect(JSON.stringify(committed)).not.toMatch(/normal thinking|usually does|free to reason/);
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
    expect(headline(card)).toBe("In round 2, fine-tuning did not help");
    expect(page(card)).toContain("Round 2: no clear difference on 2 tests.");
  });

  it.each([
    ["In round 2, fine-tuning made linking worse", [WORSE, UNCLEAR]],
    ["In round 2, fine-tuning helped on some tests and hurt on others", [BETTER, WORSE]],
    ["In round 2, fine-tuning helped on 1 of 2 linking tests", [BETTER, UNCLEAR]],
    ["In round 2, fine-tuning helped on every linking test", [BETTER, BETTER]],
  ])("%s", (expected, results) => {
    expect(headline(measured(...results))).toBe(expected);
  });

  it("judges the whole checker apart from the linking tests, where fewer false alarms is better", () => {
    const card = measured(BETTER);
    card.checker = { ...card.checker, rows: card.checker.rows.map((r) => ({ ...r, totals: PENDING })), tunedAgainstStock: PENDING };
    expect(checkerSentence(card)).toBe("The effect on the whole checker is not measured yet.");
    card.checker = scored({ caught: 40, falseAlarms: 10 }, { caught: 41, falseAlarms: 14 });
    expect(checkerSentence(card)).toBe("The whole checker has been scored with both linking models, but the range of the difference is still pending.");
    card.checker.tunedAgainstStock = { caught: { change: 0.02, low: -0.03, high: 0.07 }, falseAlarms: { change: 0.04, low: 0.01, high: 0.08 } };
    expect(readModelCard(card)).toMatchObject({ ok: true });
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

  it("a conclusion about the whole checker that its own rows contradict", () => {
    const wrong = (tunedAgainstStock: ModelCard["checker"]["tunedAgainstStock"], checker = scored({ caught: 40, falseAlarms: 10 }, { caught: 30, falseAlarms: 10 })) => {
      const card = measured(BETTER);
      card.checker = { ...checker, tunedAgainstStock };
      return readModelCard(card);
    };
    const NONE = { change: 0, low: -0.05, high: 0.05 };
    // Fine-tuned 30 of 50, stock 40 of 50: the card can't say it caught more.
    expect(wrong({ caught: { change: 0.2, low: 0.05, high: 0.35 }, falseAlarms: NONE })).toMatchObject({ ok: false, problems: [expect.stringContaining("checker.tunedAgainstStock")] });
    expect(wrong({ caught: { change: -0.2, low: -0.35, high: -0.05 }, falseAlarms: NONE })).toMatchObject({ ok: true });
    expect(wrong({ caught: { change: -0.2, low: -0.35, high: -0.05 }, falseAlarms: { change: -0.1, low: -0.2, high: -0.01 } })).toMatchObject({ ok: false });
    // No measured pair to compare, or two rows over different emails.
    expect(wrong({ caught: NONE, falseAlarms: NONE }, { ...load().checker })).toMatchObject({ ok: false });
    const other = scored({ caught: 40, falseAlarms: 10 }, { caught: 40, falseAlarms: 10 });
    (other.rows[1].totals as { planted: number }).planted = 60;
    expect(wrong({ caught: NONE, falseAlarms: NONE }, other)).toMatchObject({ ok: false });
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
    const linked = (linking: string, caught: number) => ({ linking, passes: true, secondReader: false, totals: { ...totals, linking, passes: true, caught } });
    card.checker = {
      set: "A test set",
      rows: [{ linking: "none", passes: false, secondReader: false, totals }, linked("stock", 35), linked("tuned", 36)],
      tunedAgainstStock: { from: "Rules + AI passes + linking (stock model)", caught: { change: 1 / 40, low: -0.05, high: 0.08 }, falseAlarms: { change: 0, low: 0, high: 0 } },
    };
    const text = page(card);
    expect(text).toContain("82.5% (33/40)");
    expect(text).toContain("7.8% (7/90)");
  });
});

describe("the blind result on the Overview, /evaluate and the public site", () => {
  const blind = { emails: 18, caught: 43, planted: 51, flagged: 30, correct: 305 };
  const text = (raw: unknown) =>
    renderToStaticMarkup(createElement(BlindResult, { ...blind, later: laterBlindSet(raw) }))
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ");

  it("shows the later blind set beside the headline set, from the model card", () => {
    const shown = text(committed);
    expect(shown).toContain("On blind set S, scored later, the rules alone caught 71 of 95.");
    expect(shown).toContain("95 of 95 were caught, with 81 of 481 true claims flagged");
    expect(shown).toContain("the rules alone reached 84% here and 75% on blind set S");
  });

  it("leaves the later set out when the card is broken or not measured", () => {
    const pending = structuredClone(committed) as { checker: { rows: Array<{ totals: unknown }> } };
    pending.checker.rows[0].totals = PENDING;
    for (const raw of [{}, pending]) {
      expect(laterBlindSet(raw)).toBeNull();
      expect(text(raw)).toContain("the rules alone reached 84% here.");
    }
  });
});
