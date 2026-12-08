import { describe, expect, it } from "vitest";
import type { Claim, EmailDraft, SuggestedFix } from "@/lib/domain/schemas";
import { applyFix, countFlaggedSentences, removeFlaggedSentences } from "@/lib/verify/apply-fix";

const body = "Rooms are ready. Parking is free. Earn points on every stay. Book now.";
const draft = { subject: "Hi", preheader: "", body } as EmailDraft;
const at = (text: string): Claim => ({ id: text, part: "body", text, start: body.indexOf(text), end: body.indexOf(text) + text.length }) as unknown as Claim;
const remove = { kind: "remove_sentence", description: "Remove it." } as unknown as SuggestedFix;
const replace = { kind: "replace", replacement: "x", description: "Replace it." } as unknown as SuggestedFix;

describe("Remove flagged sentences in one pass", () => {
  const claims = [at("Rooms"), at("Parking"), at("points"), at("every stay")];
  const verdicts = [
    { result: "PASS", fix: remove },
    { result: "ESCALATE", fix: remove },
    { result: "CLARIFY", fix: replace },
    { result: "CLARIFY", fix: remove },
  ];

  it("removes every non-PASS remove_sentence sentence once, matching one-at-a-time removal", () => {
    expect(countFlaggedSentences(draft, claims, verdicts)).toBe(2);
    const { draft: next, removed } = removeFlaggedSentences(draft, claims, verdicts);
    expect(removed).toBe(2);
    expect(next.body).toBe("Rooms are ready. Book now.");
    // Same text as removing the later sentence, then the earlier one, with a re-check in between.
    const stepwise = applyFix(applyFix(draft, claims[3], remove), claims[1], remove);
    expect(next.body).toBe(stepwise.body);
  });

  it("counts a sentence once when two flagged claims share it, and does nothing when none is flagged", () => {
    const shared = [at("points"), at("every stay")];
    expect(countFlaggedSentences(draft, shared, [{ result: "CLARIFY", fix: remove }, { result: "CLARIFY", fix: remove }])).toBe(1);
    expect(removeFlaggedSentences(draft, claims, verdicts.map((v) => ({ ...v, result: "PASS" })))).toEqual({ draft, removed: 0 });
  });
});
