import { describe, expect, it } from "vitest";
import { approvalGate, MIN_JUSTIFICATION } from "@/lib/review/gate";

/** Audit item 9 (approval gate). */
describe("approval gate", () => {
  const pass = { result: "PASS" as const };
  const clarify = { result: "CLARIFY" as const };
  const escalate = { result: "ESCALATE" as const };

  it("approves when every claim passes, with no override recorded", () => {
    expect(approvalGate([pass, pass], null)).toEqual({ ok: true, unresolved: 0, override: null });
    expect(approvalGate([pass], "a justification that is long enough")).toEqual({ ok: true, unresolved: 0, override: null });
  });

  it("blocks while any CLARIFY or ESCALATE is unresolved", () => {
    expect(approvalGate([pass, clarify], null)).toMatchObject({ ok: false, unresolved: 1 });
    expect(approvalGate([escalate], "")).toMatchObject({ ok: false, unresolved: 1 });
  });

  it("blocks a justification shorter than the minimum (whitespace does not count)", () => {
    expect(approvalGate([clarify], "x".repeat(MIN_JUSTIFICATION - 1))).toMatchObject({ ok: false });
    expect(approvalGate([clarify], `   ${"x".repeat(MIN_JUSTIFICATION - 1)}    `)).toMatchObject({ ok: false });
  });

  it("allows an override with a written justification, which is returned for the audit log", () => {
    const text = "Legal confirmed by phone; ticket ESC-123 attached.";
    expect(approvalGate([clarify, escalate], `  ${text} `)).toEqual({ ok: true, unresolved: 2, override: text });
  });
});
