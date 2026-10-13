import type { ReasonCode, Verdict } from "@/lib/domain/schemas";

/**
 * Facts about one claim, computed by the verifier. The decision table below turns them into a verdict.
 * Keeping this a pure function over booleans makes every row independently testable.
 */
export interface DecisionFlags {
  /** 1. Claim triggers a legal rule for the campaign region (unsubstantiated superlative/guarantee, EU comparison). */
  legalRule: boolean;
  /** 2. Price shown for a property with a mandatory fee, without the total price including that fee. */
  feeDisclosure: boolean;
  /** 3. Two or more approved, in-scope, date-valid sources disagree on the value. */
  sourceConflict: boolean;
  /** 4. An approved, in-scope, date-valid source contradicts the claim. */
  contradictsSource: boolean;
  /** 5. Matching source exists but is retired or its windows ended before the campaign dates. */
  expired: boolean;
  /** 6. Matching source exists but is draft, or its windows start after the campaign dates. */
  notYetValid: boolean;
  /** 7. Matching source exists but is out of scope (other property / region / brand). */
  outOfScope: boolean;
  /** 8. Campaign dates only partially covered by the source's windows. */
  partialCoverage: boolean;
  /** 9. No source of this claim type mentions it at all. */
  noSource: boolean;
  /** 10. Approved, in scope, all windows cover campaign dates, and the value matches. */
  verified: boolean;
}

export interface DecisionRow {
  rule: number;
  flag: keyof DecisionFlags;
  result: Verdict;
  reasonCode: ReasonCode;
  condition: string;
}

/** Evaluated in order; first match wins. */
export const DECISION_TABLE: readonly DecisionRow[] = [
  { rule: 1, flag: "legalRule", result: "ESCALATE", reasonCode: "LEGAL_RULE", condition: "Claim triggers a legal rule for the campaign region (e.g., unsubstantiated superlative or guarantee; EU price comparison)" },
  { rule: 2, flag: "feeDisclosure", result: "ESCALATE", reasonCode: "FEE_DISCLOSURE", condition: "Price shown for a property with a mandatory fee, and the email does not state the total price including that fee" },
  { rule: 3, flag: "sourceConflict", result: "ESCALATE", reasonCode: "SOURCE_CONFLICT", condition: "Two or more approved, in-scope, date-valid sources disagree on the value" },
  { rule: 4, flag: "contradictsSource", result: "ESCALATE", reasonCode: "CONTRADICTS_SOURCE", condition: "An approved, in-scope, date-valid source contradicts the claim" },
  { rule: 5, flag: "expired", result: "CLARIFY", reasonCode: "EXPIRED", condition: "Matching source exists but is retired or its windows ended before the send/booking/stay dates" },
  { rule: 6, flag: "notYetValid", result: "CLARIFY", reasonCode: "NOT_YET_VALID", condition: "Matching source exists but is draft, or its windows start after the campaign dates" },
  { rule: 7, flag: "outOfScope", result: "CLARIFY", reasonCode: "OUT_OF_SCOPE", condition: "Matching source exists but is out of scope (other property / region / brand)" },
  { rule: 8, flag: "partialCoverage", result: "CLARIFY", reasonCode: "PARTIAL_COVERAGE", condition: "Campaign dates only partially covered by the source's windows" },
  { rule: 9, flag: "noSource", result: "CLARIFY", reasonCode: "NO_SOURCE", condition: "No source of this claim type mentions it at all" },
  { rule: 10, flag: "verified", result: "PASS", reasonCode: "VERIFIED", condition: "Approved, in scope, all windows cover campaign dates, value matches" },
];

export interface Decision {
  result: Verdict;
  reasonCode: ReasonCode;
  rule: number;
}

/** The decision table as a pure function. If no flag is set, the claim has no usable source → CLARIFY / NO_SOURCE. */
export function decide(flags: DecisionFlags): Decision {
  for (const row of DECISION_TABLE) {
    if (flags[row.flag]) return { result: row.result, reasonCode: row.reasonCode, rule: row.rule };
  }
  return { result: "CLARIFY", reasonCode: "NO_SOURCE", rule: 9 };
}

export const NO_FLAGS: DecisionFlags = {
  legalRule: false,
  feeDisclosure: false,
  sourceConflict: false,
  contradictsSource: false,
  expired: false,
  notYetValid: false,
  outOfScope: false,
  partialCoverage: false,
  noSource: false,
  verified: false,
};
