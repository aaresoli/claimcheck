import { describe, expect, it } from "vitest";
import { formatInterval, pooled, wilson } from "@/lib/eval/stats";

describe("Wilson score interval", () => {
  it("matches hand-computed values", () => {
    // 47/47: the lower bound is n / (n + z²).
    const all = wilson(47, 47);
    expect(all.low).toBeCloseTo(47 / (47 + 1.959963984540054 ** 2), 10);
    expect(all.high).toBe(1);
    // 0/190: the upper bound is z² / (n + z²).
    const none = wilson(0, 190);
    expect(none.low).toBe(0);
    expect(none.high).toBeCloseTo(1.959963984540054 ** 2 / (190 + 1.959963984540054 ** 2), 10);
    // 37/57 ≈ 64.9% (51.9–76.0%).
    const mid = wilson(37, 57);
    expect(mid.p).toBeCloseTo(0.6491, 4);
    expect(mid.low).toBeCloseTo(0.5194, 3);
    expect(mid.high).toBeCloseTo(0.76, 3);
  });

  it("stays inside [0, 1], contains the point estimate, and narrows as n grows", () => {
    for (const [k, n] of [
      [0, 1],
      [1, 1],
      [3, 15],
      [15, 15],
      [117, 117],
      [5, 462],
    ]) {
      const i = wilson(k, n);
      expect(i.low).toBeGreaterThanOrEqual(0);
      expect(i.high).toBeLessThanOrEqual(1);
      expect(i.low <= i.p && i.p <= i.high).toBe(true);
    }
    expect(wilson(15, 15).low).toBeLessThan(wilson(150, 150).low);
    expect(wilson(0, 0)).toMatchObject({ low: 0, high: 1 });
  });

  it("pools parts and formats intervals", () => {
    expect(pooled([{ k: 11, n: 15 }, { k: 8, n: 12 }, { k: 3, n: 15 }, { k: 15, n: 15 }])).toMatchObject({ k: 37, n: 57 });
    expect(formatInterval(wilson(47, 47))).toBe("92.4–100%");
    expect(formatInterval(wilson(0, 190))).toBe("0–2.0%");
  });
});

describe("exact-verdict definitions", () => {
  it("counts a planted mistake under 'most severe' only when its worst overlapping verdict is the expected one", async () => {
    const { mostSevereVerdictMatches, summarize } = await import("@/lib/eval/harness");
    type P = Parameters<typeof mostSevereVerdictMatches>[0][number]["planted"][number];
    const planted = (expectedVerdict: P["expectedVerdict"], actual: P["actual"], correctVerdict: boolean, caught = actual !== "PASS" && actual !== "MISSED"): P => ({
      id: "x", errorType: "wrong_price", expectedVerdict, expectedReason: "", note: "", spans: [], extracted: actual !== "MISSED", caught, correctVerdict, actual, actualReasons: [],
    });
    const emails = [
      // Expected CLARIFY; one overlapping claim is CLARIFY, another ESCALATE: exact under "any", not under "most severe".
      { planted: [planted("CLARIFY", "ESCALATE", true), planted("ESCALATE", "ESCALATE", true)] },
      { planted: [planted("CLARIFY", "CLARIFY", true), planted("ESCALATE", "MISSED", false)] },
    ];
    expect(mostSevereVerdictMatches(emails)).toBe(2);
    const full = emails.map((e, i) => ({ id: `E${i}`, kind: "planted", brandId: "b", subject: "", planted: e.planted, correct: [], claims: 0, verdictCounts: { PASS: 0, CLARIFY: 0, ESCALATE: 0 }, unlabeledFlags: [], provenanceComplete: 0 }));
    expect(summarize(full).caughtCorrectVerdict).toBe(3);
  });
});
