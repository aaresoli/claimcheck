import type { ClaimType, ReasonCode, Verdict } from "./schemas";

export const CLAIM_TYPE_LABEL: Record<ClaimType, string> = {
  rate: "Rate",
  fee: "Fee",
  offer: "Offer",
  loyalty_perk: "Loyalty perk",
  property_fact: "Property fact",
  brand_rule: "Brand rule",
  legal_rule: "Legal",
  link: "Link",
};

export const VERDICT_LABEL: Record<Verdict, string> = {
  PASS: "Pass",
  CLARIFY: "Clarify",
  ESCALATE: "Escalate",
};

export const VERDICT_HINT: Record<Verdict, string> = {
  PASS: "Current, approved, in-scope source and the value matches.",
  CLARIFY: "Missing, expired or not-yet-valid information — ask the owner.",
  ESCALATE: "Conflict, contradiction or a legal rule — a person decides.",
};

export const REASON_LABEL: Record<ReasonCode, string> = {
  LEGAL_RULE: "Legal rule applies",
  FEE_DISCLOSURE: "Total price with mandatory fee not shown",
  SOURCE_CONFLICT: "Approved sources conflict",
  CONTRADICTS_SOURCE: "Contradicts an approved source",
  EXPIRED: "Source expired or retired",
  NOT_YET_VALID: "Source not yet valid",
  OUT_OF_SCOPE: "Source out of scope",
  PARTIAL_COVERAGE: "Dates only partially covered",
  NO_SOURCE: "No source found",
  VERIFIED: "Verified",
};
