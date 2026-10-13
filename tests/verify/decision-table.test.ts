import { describe, expect, it } from "vitest";
import { DECISION_TABLE, decide, NO_FLAGS, type DecisionFlags } from "@/lib/verify/decision-table";

const only = (flag: keyof DecisionFlags): DecisionFlags => ({ ...NO_FLAGS, [flag]: true });

describe("decision table — every row", () => {
  const expected: Array<[keyof DecisionFlags, string, string, number]> = [
    ["legalRule", "ESCALATE", "LEGAL_RULE", 1],
    ["feeDisclosure", "ESCALATE", "FEE_DISCLOSURE", 2],
    ["sourceConflict", "ESCALATE", "SOURCE_CONFLICT", 3],
    ["contradictsSource", "ESCALATE", "CONTRADICTS_SOURCE", 4],
    ["expired", "CLARIFY", "EXPIRED", 5],
    ["notYetValid", "CLARIFY", "NOT_YET_VALID", 6],
    ["outOfScope", "CLARIFY", "OUT_OF_SCOPE", 7],
    ["partialCoverage", "CLARIFY", "PARTIAL_COVERAGE", 8],
    ["noSource", "CLARIFY", "NO_SOURCE", 9],
    ["verified", "PASS", "VERIFIED", 10],
  ];
  it.each(expected)("row for %s → %s / %s", (flag, result, reason, rule) => {
    expect(decide(only(flag))).toEqual({ result, reasonCode: reason, rule });
  });

  it("has exactly 10 rows in the specified order", () => {
    expect(DECISION_TABLE.map((r) => r.rule)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe("decision table — first match wins", () => {
  it("each row beats every later row", () => {
    const flags = DECISION_TABLE.map((r) => r.flag);
    for (let i = 0; i < flags.length; i++) {
      for (let j = i + 1; j < flags.length; j++) {
        const d = decide({ ...NO_FLAGS, [flags[i]]: true, [flags[j]]: true });
        expect(d.rule, `${flags[i]} vs ${flags[j]}`).toBe(i + 1);
      }
    }
  });

  it("legal rule escalates even when the value is verified", () => {
    expect(decide({ ...NO_FLAGS, legalRule: true, verified: true }).reasonCode).toBe("LEGAL_RULE");
  });

  it("fee disclosure escalates even when the price matches the approved rate", () => {
    expect(decide({ ...NO_FLAGS, feeDisclosure: true, verified: true }).reasonCode).toBe("FEE_DISCLOSURE");
  });

  it("a conflict escalates even if one of the sources matches", () => {
    expect(decide({ ...NO_FLAGS, sourceConflict: true, verified: true }).result).toBe("ESCALATE");
  });

  it("expired outranks out-of-scope (a source that is both)", () => {
    expect(decide({ ...NO_FLAGS, expired: true, outOfScope: true }).reasonCode).toBe("EXPIRED");
  });

  it("no flags at all → CLARIFY / NO_SOURCE (never PASS by default)", () => {
    expect(decide(NO_FLAGS)).toEqual({ result: "CLARIFY", reasonCode: "NO_SOURCE", rule: 9 });
  });

  it("is a pure function (same input, same output, input untouched)", () => {
    const f = { ...NO_FLAGS, partialCoverage: true };
    const copy = { ...f };
    expect(decide(f)).toEqual(decide(f));
    expect(f).toEqual(copy);
  });
});
