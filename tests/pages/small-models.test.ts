import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModelCardView } from "@/components/model/model-card";
import { SmallModelsSection } from "@/components/model/small-models";
import modelCard from "@/data/model-card.json";
import committed from "@/data/small-models.json";
import { PENDING } from "@/lib/model-card";
import { bestOf, duration, NOT_RUN, readSmallModels, signed, smallModelsHeadline, smallModelsSentences, type Score, type SmallModel, type SmallModels } from "@/lib/small-models";

/** Round 3 on /model may say only what data/small-models.json shows. The models in these fixtures are made up. */
const html = (raw?: unknown) => renderToStaticMarkup(createElement(SmallModelsSection, { raw }));
const words = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1");
const load = (raw: unknown): SmallModels => {
  const read = readSmallModels(raw);
  if (!read.ok) throw new Error(read.problems.join("\n"));
  return read.card;
};

/** Out of 100 claims, half of them wrong claims; the range is five points either way. */
const score = (right: number, accepted = 0, claims = 100): Score => {
  const p = (100 * right) / claims;
  return { right, claims, range: [Math.max(0, p - 5), Math.min(100, p + 5)], wrongAccepted: { accepted, of: claims / 2 } };
};
const tests = (multi: number, hard: number, project: number): SmallModels["reference"]["tests"] => ({ multi: score(multi), hard: score(hard), pooled: score(multi + hard, 0, 200), project: score(project) });
type Ranges = { pooled: [number, number]; project: [number, number] };
/** Fine-tuned from 40% on every test to the scores given; the stock 30B stand-in has 90%. */
const model = (name: string, paramsB: number, tuned: SmallModel["tuned"], gap: Ranges, change: Ranges = { pooled: [20, 60], project: [20, 60] }): SmallModel => ({
  name,
  paramsB,
  stock: tests(40, 40, 40),
  tuned,
  changeRange: change,
  againstReference: { changeRange: gap },
  trainMinutes: 75,
  speed: { secondsPerPrompt: 2, tokensPerSecond: 111 },
});
const PENDING_TESTS = { multi: PENDING, hard: PENDING, pooled: PENDING, project: PENDING } as const;
const card = (...models: SmallModel[]): SmallModels => ({
  updated: "2026-12-24",
  summary: "FAKE FIXTURE.",
  setup: { method: "Fake method", data: "Fake data", steps: PENDING, stock: "Fake stock setting", timing: "Fake timing" },
  reference: { name: "Fake Large", paramsB: 30, tests: tests(90, 90, 90), speed: { secondsPerPrompt: 8, tokensPerSecond: 22 } },
  models,
  limits: ["A fake limit."],
});
const MATCH = model("Fake Mid", 4, tests(90, 88, 88), { pooled: [-1.9, 1], project: [-6, 2] });
const LOW = model("Fake Tiny", 0.5, tests(70, 70, 60), { pooled: [-25, -15], project: [-38, -22] });

describe("the committed round 3 data", () => {
  it("fits the schema and shows on the page between round 2 and the whole checker", () => {
    expect(readSmallModels(committed)).toMatchObject({ ok: true });
    const text = words(renderToStaticMarkup(createElement(ModelCardView, { raw: modelCard })));
    const [round2, round3, checker] = ["Round 2: short worked steps", "Round 3: small models", "Does it make the checker better?"].map((t) => text.indexOf(t));
    expect(round2).toBeGreaterThan(0);
    expect(round3).toBeGreaterThan(round2);
    expect(checker).toBeGreaterThan(round3);
    expect(text).not.toMatch(/NaN|undefined|null|FAKE|EXAMPLE|invented/);
  });

  it("gives the stock 30B model the scores round 2 recorded for it", () => {
    const { reference } = load(committed);
    const round2 = modelCard.rounds[1].comparisons.map((c) => c.result as { claims: number; stock: { right: number; range: number[] }; wrongAccepted: { of: number; stock: number } });
    expect(reference.name).toBe(modelCard.model.name);
    (["multi", "hard", "project"] as const).forEach((test, i) => {
      const r = round2[i];
      expect(reference.tests[test]).toEqual({ right: r.stock.right, claims: r.claims, range: r.stock.range, wrongAccepted: { accepted: r.wrongAccepted.stock, of: r.wrongAccepted.of } });
    });
    expect(reference.tests.pooled).toMatchObject({ right: 889, claims: 902, wrongAccepted: { accepted: 3, of: 513 } });
  });
});

describe("before the results", () => {
  const empty = (name: string, paramsB: number): SmallModel => ({
    ...model(name, paramsB, PENDING_TESTS, { pooled: [0, 0], project: [0, 0] }),
    stock: PENDING_TESTS,
    changeRange: { pooled: PENDING, project: PENDING },
    againstReference: { changeRange: { pooled: PENDING, project: PENDING } },
    trainMinutes: PENDING,
    speed: PENDING,
  });

  it("says there is no result, marks each missing value and still draws the 30B model", () => {
    const raw = card(empty("Fake Tiny", 0.5), empty("Fake Mid", 4));
    const markup = html(raw);
    const text = words(markup);
    expect(text).toContain("Round 3 has no result yet");
    expect(text).toContain("The bar was set before training.");
    expect(text).toContain("stays above −2 points");
    expect(text).not.toMatch(/NaN|undefined|null|bar is|matched Fake/);
    expect(text.match(/\bpending\b/g)!.length).toBeGreaterThanOrEqual(10);
    expect(markup.match(/<circle [^>]*r="5"/g)).toHaveLength(1 + 2); // the 30B model, and two in the legend
    expect(markup).toContain("Fake Tiny: stock pending, fine-tuned pending");
  });

  it("holds the answer back while any size could still turn out best", () => {
    const text = words(html(card(MATCH, empty("Fake Tiny", 0.5))));
    expect(text).toContain("Round 3 is only partly measured");
    expect(text).not.toContain("the bar is met");
  });

  it("answers without a size that was planned and not run, and says so", () => {
    const skipped = { ...empty("Fake Big", 8), tuned: { multi: NOT_RUN, hard: NOT_RUN, pooled: NOT_RUN, project: NOT_RUN } as const };
    const text = words(html(card(MATCH, skipped)));
    expect(text).toContain("Fine-tuned Fake Mid matched stock Fake Large on the locked tests");
    expect(text).toContain("Fake Big was planned but not run on the locked tests, so the answer covers the others only.");
    expect(smallModelsHeadline(card(skipped))).toBe("Round 3 was planned but not run");
  });
});

describe("the answer comes from the numbers", () => {
  const withGap = (tuned: SmallModel["tuned"], pooled: [number, number], project: [number, number] = [-6, 2]) => card(model("Fake Mid", 4, tuned, { pooled, project }));

  it.each<[string, SmallModels]>([
    ["Fine-tuned Fake Mid matched stock Fake Large on the locked tests", withGap(tests(90, 88, 88), [-1.9, 1])],
    ["Fine-tuned Fake Mid beat stock Fake Large on the locked tests", withGap(tests(95, 95, 88), [0.1, 8])],
    ["Fine-tuned Fake Mid came close enough to stock Fake Large to meet the bar on the locked tests", withGap(tests(89, 89, 88), [-1.9, -0.1])],
    ["The tests don’t show that a small model matches stock Fake Large", withGap(tests(90, 88, 88), [-2, 1])],
    ["The tests don’t show that a small model matches stock Fake Large", withGap(tests(92, 92, 88), [-3, 6])],
    ["Even the best small model, Fake Mid, matched fewer claims than stock Fake Large", withGap(tests(80, 80, 88), [-15, -5])],
    ["Fine-tuned Fake Mid matched stock Fake Large on the locked tests, but not on this project’s emails", withGap(tests(90, 88, 60), [-1.9, 1], [-40, -20])],
  ])("%s", (expected, raw) => {
    expect(smallModelsHeadline(load(raw))).toBe(expected);
  });

  it("picks the best size by right answers on both locked tests, and the smaller one on a tie", () => {
    const best = (...models: SmallModel[]) => {
      const b = bestOf(load(card(...models)));
      return b.state === "measured" && b.best.name;
    };
    expect(best(MATCH, LOW)).toBe("Fake Mid");
    expect(best(MATCH, { ...MATCH, name: "Fake Small", paramsB: 1 })).toBe("Fake Small");
  });

  it("backs the headline with counts, the other test, wrong claims, speed and what training did", () => {
    const mid = structuredClone(MATCH);
    (mid.tuned.project as Score).wrongAccepted.accepted = 7;
    const text = smallModelsSentences(load(card(mid, { ...LOW, stock: tests(69, 70, 60), changeRange: { pooled: [-3, 4], project: [-3, 3] } }))).join(" ");
    expect(text).toContain("178 of 200 claims right (89.0%), against 180 (90.0%) for the 30B model.");
    expect(text).toContain("The difference is −1.0 points, 95% range −1.9 to +1.0, so the bar is met.");
    expect(text).toContain("it got 88.0% against 90.0%: no clear difference (95% range of the difference −6.0 to +2.0).");
    expect(text).toContain("Over all the tests it accepted 7 of 150 wrong claims, and Fake Large accepted 0.");
    expect(text).toContain("It took 2.0 s a prompt against 8.0 s, about 4.0 times as fast.");
    expect(text).toContain("On the locked tests, training helped Fake Mid and made no clear difference to Fake Tiny.");
  });

  it("says when the comparison on the project's emails or the speed is missing", () => {
    const mid: SmallModel = { ...MATCH, tuned: { ...MATCH.tuned, project: PENDING }, changeRange: { pooled: [20, 60], project: PENDING }, againstReference: { changeRange: { pooled: [-1.9, 1], project: PENDING } }, speed: NOT_RUN };
    const text = smallModelsSentences(load(card(mid))).join(" ");
    expect(text).toContain("Its comparison on this project’s emails is still pending.");
    expect(text).toContain("On the locked tests it accepted 0 of 100 wrong claims");
    expect(text).toContain("missing: it was not timed");
  });

  it("writes small changes and long times plainly", () => {
    expect(signed(-0.04)).toBe("0.0");
    expect(signed(-1.25)).toMatch(/^−1\.[23]$/);
    expect([0.4, 59.6, 75, 120].map(duration)).toEqual(["under a minute", "1 h", "1 h 15 min", "2 h"]);
  });
});

describe("the chart and the table", () => {
  const markup = html(card(MATCH, LOW));

  it("puts smaller models first and says in words what the chart draws", () => {
    expect(markup).toContain("Accuracy by model size, on a scale from 0 to 100%. Fake Tiny: stock 40.0%, fine-tuned 70.0%. Fake Mid: stock 40.0%, fine-tuned 89.0%. Fake Large: stock 90.0%.");
    expect(markup.match(/<circle [^>]*r="5"/g)).toHaveLength(5 + 2);
  });

  it("has every plotted number in the table, with counts, wrong claims, time and training", () => {
    const table = words(markup.slice(markup.indexOf("<table"), markup.indexOf("</table>")));
    for (const n of ["40.0% (80/200)", "70.0% (140/200)", "89.0% (178/200)", "90.0% (180/200)", "Multi-step 90.0%, hard 88.0%", "Locked: 0 of 100", "Emails: 0 of 50", "2.0 s", "111 tokens a second", "1 h 15 min"]) expect(table).toContain(n);
    expect(table.match(/fine-tuned/g)).toHaveLength(2);
  });

  it("keeps the chart when a stock model was not run", () => {
    const text = html(card({ ...MATCH, stock: { ...MATCH.stock, multi: NOT_RUN, hard: NOT_RUN, pooled: NOT_RUN }, changeRange: { pooled: NOT_RUN, project: [20, 60] } }));
    expect(text).toContain("Fake Mid: stock not run, fine-tuned 89.0%");
    expect(words(text)).toContain("Change from training: not run.");
  });

  it("says so when the scale doesn't start at zero", () => {
    const high = { ...MATCH, stock: tests(88, 88, 40), changeRange: { pooled: [-2, 4], project: [20, 60] } as Ranges };
    expect(words(html(card(high)))).toContain("The scale starts at 80%, not 0.");
    expect(words(markup)).not.toContain("The scale starts at");
  });
});

describe("a file that doesn't add up is refused whole", () => {
  const S = (value: string | Score) => value as Score;
  it.each<[string, string, (c: SmallModels) => void]>([
    ["more right than claims", "models.0.tuned.multi.right", (c) => (S(c.models[0].tuned.multi).right = 101)],
    ["a result outside its range", "models.0.tuned.pooled.range", (c) => (S(c.models[0].tuned.pooled).range = [10, 20])],
    ["a range written high to low", "models.0.tuned.pooled.range", (c) => (S(c.models[0].tuned.pooled).range = [95, 80])],
    ["pooled that isn't the two tests added up", "models.0.tuned.pooled", (c) => (S(c.models[0].tuned.pooled).right = 177)],
    ["pooled wrong claims that don't add up", "models.0.tuned.pooled", (c) => (S(c.models[0].tuned.hard).wrongAccepted.accepted = 1)],
    ["a model scored on fewer claims than the others", "models.0.tuned.project", (c) => (c.models[0].tuned.project = score(80, 0, 90))],
    ["a gap its scores contradict", "models.0.againstReference.changeRange.pooled", (c) => (c.models[0].againstReference.changeRange.pooled = [0.5, 3])],
    ["a training gain its scores contradict", "models.0.changeRange.project", (c) => (c.models[0].changeRange.project = [1, 2])],
    ["a gap with no score behind it", "models.0.againstReference.changeRange.project", (c) => (c.models[0].tuned.project = PENDING)],
    ["a model as large as the reference", "models.0.paramsB", (c) => (c.models[0].paramsB = 30)],
    ["the same model twice", "models.1.name", (c) => c.models.push(structuredClone(c.models[0]))],
    ["a value in words", "models.0.tuned.pooled", (c) => ((c.models[0].tuned as Record<string, unknown>).pooled = "about 90%")],
  ])("%s", (_name, path, change) => {
    const raw = card(structuredClone(MATCH));
    change(raw);
    const read = readSmallModels(raw);
    expect(read).toMatchObject({ ok: false, problems: expect.arrayContaining([expect.stringContaining(`${path}:`)]) });
    const text = words(html(raw));
    expect(text).toContain("Round 3 can’t be shown");
    expect(text).not.toContain("Fake Large");
  });
});
