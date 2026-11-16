import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";

/**
 * Audit Nov 15, C2: a count stated directly before an included item ("20 welcome cocktails") is a quantity detail, backed
 * only when the source states the same number of that item (lib/extract/detail-net.ts, lib/verify/detail.ts). Sentences
 * are invented; the offer is the W Riverton holiday offer (20% off, one welcome cocktail per guest).
 */
const W = scenarios.find((s) => s.id === "w-destination-fee")!.campaign;
const H: Campaign = { ...W, offerIntent: "holiday", sendDate: "2026-11-10", bookingWindow: { start: "2026-11-10", end: "2026-12-15" }, stayWindow: { start: "2026-12-18", end: "2027-01-03" } };
const FOOTER = "\n\nW Riverton · 100 Harbor Street, Riverton\nUnsubscribe | Manage preferences";
function check(body: string) {
  const draft: EmailDraft = { subject: "Holiday at the harbor", preheader: "", body: body + FOOTER };
  const r = checkEmail(draft, H);
  return r.claims.map((c, i) => ({ claim: c, verdict: r.verdicts[i] })).filter((x) => x.claim.part === "body" && x.claim.start < body.length);
}

describe("a count before an included item", () => {
  it("is checked against the count the source states", () => {
    for (const body of [
      "Holiday Weekend Takeover takes 20% off and adds 20 welcome cocktails per guest.",
      "Holiday Weekend Takeover takes 20% off and adds two welcome cocktails per guest.",
    ]) {
      const rows = check(body);
      const count = rows.find((x) => x.claim.value.kind === "feature" && x.claim.value.detail === "quantity");
      expect(count, body).toBeDefined();
      expect(count!.verdict.result).not.toBe("PASS");
    }
  });

  it("passes when the source states that count", () => {
    const rows = check("Holiday Weekend Takeover takes 20% off and adds one welcome cocktail per guest.");
    expect(rows.every((x) => x.verdict.result === "PASS")).toBe(true);
  });

  it("unchanged: an included item with no count adds no detail", () => {
    const rows = check("Holiday Weekend Takeover takes 20% off and adds a welcome cocktail per guest.");
    expect(rows.some((x) => x.claim.value.kind === "feature" && x.claim.value.detail === "quantity")).toBe(false);
  });
});
