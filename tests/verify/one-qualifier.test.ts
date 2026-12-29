import { describe, expect, it } from "vitest";
import { liveEditsFor } from "@/data/live-edits";
import { scenarios } from "@/data/scenarios";
import type { AudienceSegment, Campaign, EmailDraft } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { applyAllSafeFixes } from "@/lib/review/apply-all";
import { applyFix, countSafeFixes } from "@/lib/review/apply-fix";

/** One approved qualifier per perk record and sentence, whichever card is applied (Dec 29, 2026). */
const members: AudienceSegment = { kind: "members" };
const base = scenarios.find((s) => s.id === "w-upgrade-wrong-audience")!;
const campaign: Campaign = { ...base.campaign, audienceSegment: members };
const GOLD = "for Gold Elite members and above";

const inBody = (body: string): EmailDraft => ({ subject: "Hello", preheader: "", body });
const audienceCards = (draft: EmailDraft) => {
  const { claims, verdicts } = checkEmail(draft, campaign);
  return claims.flatMap((claim, i) => (verdicts[i].reasonCode === "AUDIENCE_NOT_ELIGIBLE" ? [{ claim, fix: verdicts[i].fix }] : []));
};
const failing = (draft: EmailDraft) => {
  const { claims, verdicts } = checkEmail(draft, campaign);
  return claims.filter((_, i) => verdicts[i].result !== "PASS").map((c) => c.text);
};

/** Every card on its own, and all of them together, give `fixed`, and everything passes on the re-check. */
function expectOneEdit(draft: EmailDraft, part: "subject" | "body", claimTexts: string[], fixed: string) {
  const cards = audienceCards(draft);
  expect(cards.map((c) => c.claim.text)).toEqual(claimTexts);
  for (const { claim, fix } of cards) {
    const edited = applyFix(draft, claim, fix);
    expect(edited[part], `the card for "${claim.text}"`).toBe(fixed);
    expect(failing(edited)).toEqual([]);
  }
  const { claims, verdicts } = checkEmail(draft, campaign);
  expect(countSafeFixes(draft, claims, verdicts)).toBe(1);
  const all = applyAllSafeFixes(draft, campaign);
  expect(all.draft[part]).toBe(fixed);
  expect(all.applied).toHaveLength(1);
  expect(all.remaining).toEqual([]);
  expect(failing(all.draft)).toEqual([]);
}

describe("one audience qualifier per perk and sentence", () => {
  it("two claims, one perk: once, after the last claim", () => {
    expectOneEdit(inBody("You will also enjoy 2 pm late checkout."), "body", ["2 pm", "late checkout"], `You will also enjoy 2 pm late checkout ${GOLD}.`);
  });

  it("three claims, one perk", () => {
    expectOneEdit(
      inBody("Late checkout is on us, so enjoy late checkout until 2 pm."),
      "body",
      ["Late checkout", "late checkout", "until 2 pm"],
      `Late checkout is on us, so enjoy late checkout until 2 pm ${GOLD}.`,
    );
  });

  it("one claim keeps its own replacement", () => {
    const draft = inBody("Enjoy late checkout.");
    expectOneEdit(draft, "body", ["late checkout"], `Enjoy late checkout ${GOLD}.`);
    expect(audienceCards(draft)[0].fix).toMatchObject({ kind: "replace", replacement: `late checkout ${GOLD}`, sourceIds: ["SRC-LOY-LATE-CO"] });
  });

  it("the subject line", () => {
    expectOneEdit({ subject: "Enjoy 2 pm late checkout", preheader: "", body: "See you soon." }, "subject", ["2 pm", "late checkout"], `Enjoy 2 pm late checkout ${GOLD}`);
  });

  it("two perks in one sentence: one qualifier each", () => {
    const draft = inBody("Enjoy a room upgrade and 2 pm late checkout, subject to availability.");
    const cards = audienceCards(draft);
    expect(cards.map(({ claim, fix }) => applyFix(draft, claim, fix).body)).toEqual([
      `Enjoy a room upgrade ${GOLD} and 2 pm late checkout, subject to availability.`,
      `Enjoy a room upgrade and 2 pm late checkout ${GOLD}, subject to availability.`,
      `Enjoy a room upgrade and 2 pm late checkout ${GOLD}, subject to availability.`,
    ]);
    for (const { claim, fix } of cards) expect(failing(applyFix(draft, claim, fix))).toEqual([]);
    const { claims, verdicts } = checkEmail(draft, campaign);
    expect(countSafeFixes(draft, claims, verdicts)).toBe(2);
    const all = applyAllSafeFixes(draft, campaign);
    expect(all.draft.body).toBe(`Enjoy a room upgrade ${GOLD} and 2 pm late checkout ${GOLD}, subject to availability.`);
    expect(all.applied).toHaveLength(2);
    expect(failing(all.draft)).toEqual([]);
  });

  it("the same perk in two sentences: each sentence gets its own", () => {
    const all = applyAllSafeFixes(inBody("Enjoy 2 pm late checkout. Sunday means 2 pm late checkout."), campaign);
    expect(all.draft.body).toBe(`Enjoy 2 pm late checkout ${GOLD}. Sunday means 2 pm late checkout ${GOLD}.`);
    expect(all.remaining).toEqual([]);
  });

  it("the demo's marketer edit: two safe fixes, a readable late-checkout line, only the two removals left", () => {
    const lines = liveEditsFor(scenarios[0].campaign.propertyId)[0].insert.trim();
    const c: Campaign = { ...scenarios[0].campaign, audienceSegment: members };
    const { claims, verdicts } = checkEmail(inBody(lines), c);
    expect(countSafeFixes(inBody(lines), claims, verdicts)).toBe(2);
    const all = applyAllSafeFixes(inBody(lines), c);
    expect(all.applied.map((a) => a.before)).toEqual(["$289 per night", "late checkout"]);
    expect(all.draft.body).toContain(`you will also enjoy 2 pm late checkout ${GOLD}. Rooms from $324 per night total`);
    expect(all.remaining.map((r) => r.claimText)).toEqual(["Valet parking", "1,000 bonus points", "every stay"]);
  });
});
