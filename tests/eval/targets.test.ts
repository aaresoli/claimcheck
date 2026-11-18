import { describe, expect, it } from "vitest";
import { committedTargets, type TargetInputs } from "@/lib/eval/targets";
import type { StudySession } from "@/lib/eval/study";
import { corpusReports } from "@/lib/eval/load";
import { readFileSync } from "node:fs";

const base: TargetInputs = {
  blind: { name: "Blind Holdout R", rules: { caught: 43, planted: 51 }, model: { caught: 46, planted: 51 } },
  provenance: { complete: 3674, total: 3674, sets: 18 },
  study: [],
  voiceProxy: { floor: 4, n: 257, ownPass: 237, otherPass: 122 },
};
const row = (i: TargetInputs, id: string) => committedTargets(i).find((r) => r.id === id)!;

describe("committed targets scorecard", () => {
  it("lists the five targets of the evaluation plan in order", () => {
    expect(committedTargets(base).map((r) => r.id)).toEqual(["catch_rate", "provenance", "brand_tell", "review_time", "usefulness"]);
  });

  it("a catch rate whose interval straddles 85% is not shown to be met, in either mode", () => {
    const r = row(base, "catch_rate");
    expect(r.status).toBe("not_shown");
    expect(r.result).toBe("84.3% rules only · 90.2% with the local model");
    expect(r.note).toMatch(/43\/51 rules only \(95% CI 72\.0–91\.8%\)/);
    expect(r.note).toMatch(/intervals span the target/);
  });

  it("is met only when an interval clears the target, and below only when every interval is under it", () => {
    expect(row({ ...base, blind: { name: "X", rules: { caught: 51, planted: 51 } } }, "catch_rate").status).toBe("met");
    expect(row({ ...base, blind: { name: "X", rules: { caught: 20, planted: 51 }, model: { caught: 30, planted: 51 } } }, "catch_rate").status).toBe("below");
    expect(row({ ...base, blind: undefined }, "catch_rate").status).toBe("not_measured");
  });

  it("provenance is met only at 100%", () => {
    expect(row(base, "provenance")).toMatchObject({ status: "met", result: "100%" });
    expect(row({ ...base, provenance: { complete: 99, total: 100, sets: 1 } }, "provenance").status).toBe("below");
  });

  it("with no study sessions the three human measures are not measured, and the voice proxy is labelled as one", () => {
    for (const id of ["brand_tell", "review_time", "usefulness"]) expect(row(base, id).status, id).toBe("not_measured");
    expect(row(base, "brand_tell").note).toMatch(/Machine proxy only: at the 4\.0 voice floor, 237 of 257/);
    expect(row(base, "review_time").note).toMatch(/not a measurement/);
  });

  it("study sessions fill the human measures in", () => {
    const session = {
      id: "s1",
      participantIndex: 0,
      participantCode: "P01",
      consentAt: "2026-11-20T15:00:00.000Z",
      assignments: [],
      responses: [
        { emailId: "e1", condition: "tool", durationMs: 4 * 60000, marks: [], note: "", usefulness: 5, caughtIds: [], plantedTotal: 1, falseFlags: 0, completedAt: "2026-11-20T15:10:00.000Z" },
        { emailId: "e2", condition: "manual", durationMs: 9 * 60000, marks: [], note: "", caughtIds: [], plantedTotal: 1, falseFlags: 0, completedAt: "2026-11-20T15:20:00.000Z" },
      ],
      blind: { at: "2026-11-20T15:30:00.000Z", answers: [], correct: 7, total: 8 },
    } as unknown as StudySession;
    const rows = committedTargets({ ...base, study: [session] });
    expect(rows.find((r) => r.id === "brand_tell")).toMatchObject({ status: "met", result: "87.5%" });
    // Only reviews with ClaimCheck count towards the review-time target.
    expect(rows.find((r) => r.id === "review_time")).toMatchObject({ status: "met", result: "4.0 min" });
    expect(rows.find((r) => r.id === "usefulness")).toMatchObject({ status: "met", result: "5.0 / 5" });
  });

  it("the committed results give 100% provenance over every scored set", () => {
    const file = JSON.parse(readFileSync("eval-results/latest.json", "utf8"));
    const reports = corpusReports(file);
    const complete = reports.reduce((n, r) => n + r.metrics.provenanceComplete, 0);
    const total = reports.reduce((n, r) => n + r.metrics.verdictsTotal, 0);
    expect(total).toBeGreaterThan(3000);
    expect(row({ ...base, provenance: { complete, total, sets: reports.length } }, "provenance").status).toBe("met");
  });
});
