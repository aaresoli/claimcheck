import { describe, expect, it } from "vitest";
import { buildBlindSet, mask } from "@/lib/eval/blind";
import { loadCorpus } from "@/lib/eval/corpus";
import { brands } from "@/data/brands";
import { properties } from "@/data/properties";
import { createBlindSession, readBlindSession } from "@/lib/eval/blind-store";
import { submitBlindAction } from "@/app/actions/eval";

describe("brand blind test", () => {
  const items = [...loadCorpus("main"), ...loadCorpus("holdout")];
  it("masks brand names, hotel names and exclusive terms", () => {
    expect(mask("Stay at W Riverton with your W Insider, or Courtyard by Marriott and The Bistro.")).toBe(
      "Stay at [Hotel] with your [brand term], or [Brand] and [brand term].",
    );
  });

  it("produces a reproducible set with no brand identifiers left", () => {
    const a = buildBlindSet(items, 42, 8);
    expect(a.map((x) => x.itemId)).toEqual(buildBlindSet(items, 42, 8).map((x) => x.itemId));
    for (const it of a) {
      const text = `${it.draft.subject} ${it.draft.preheader} ${it.draft.body}`;
      for (const p of properties) expect(text).not.toContain(p.name);
      for (const b of brands) for (const t of b.exclusiveTerms) expect(text.toLowerCase()).not.toContain(t.toLowerCase());
      expect(text).not.toMatch(/\bCourtyard\b|W Hotels/);
    }
  });

  it("binds submissions to server-issued sessions, requiring exact 8 items each once", async () => {
    const blindSet = buildBlindSet(items, 12345, 8);
    const itemIds = blindSet.map((i) => i.itemId);
    expect(itemIds).toHaveLength(8);

    const session = await createBlindSession({ itemIds });
    expect(session.id).toBeDefined();
    expect(session.status).toBe("open");

    // 1. Rejects wrong items (e.g. invalid item id not in session)
    await expect(
      submitBlindAction({
        blindSessionId: session.id,
        reviewer: "Tester",
        answers: itemIds.map((id, idx) => ({
          itemId: idx === 0 ? "wrong-item-id" : id,
          guess: brands[0].id,
        })),
      }),
    ).rejects.toThrow(/Answers must contain exactly the 8 items issued/);

    // 2. Rejects duplicate items
    await expect(
      submitBlindAction({
        blindSessionId: session.id,
        reviewer: "Tester",
        answers: [
          ...itemIds.slice(0, 7).map((id) => ({ itemId: id, guess: brands[0].id })),
          { itemId: itemIds[0], guess: brands[0].id }, // duplicate
        ],
      }),
    ).rejects.toThrow(/Answers must contain exactly the 8 items issued/);

    // 3. Rejects fewer than 8 items
    await expect(
      submitBlindAction({
        blindSessionId: session.id,
        reviewer: "Tester",
        answers: itemIds.slice(0, 7).map((id) => ({ itemId: id, guess: brands[0].id })),
      }),
    ).rejects.toThrow(/Answers must contain exactly the 8 items issued/);

    // 4. Valid submission succeeds
    const result = await submitBlindAction({
      blindSessionId: session.id,
      reviewer: "Tester",
      answers: itemIds.map((id) => ({ itemId: id, guess: brands[0].id })),
    });
    expect(result.total).toBe(8);
    expect(result.answers).toHaveLength(8);

    // Session is now marked completed
    const completed = readBlindSession(session.id);
    expect(completed?.status).toBe("completed");
    expect(completed?.completedAt).toBeDefined();

    // 5. Rejects resubmitting to a completed session
    await expect(
      submitBlindAction({
        blindSessionId: session.id,
        reviewer: "Tester",
        answers: itemIds.map((id) => ({ itemId: id, guess: brands[0].id })),
      }),
    ).rejects.toThrow(/Blind test session is not open or invalid/);

    // 6. Rejects unknown session id
    await expect(
      submitBlindAction({
        blindSessionId: "00000000-0000-4000-8000-000000000000",
        reviewer: "Tester",
        answers: itemIds.map((id) => ({ itemId: id, guess: brands[0].id })),
      }),
    ).rejects.toThrow(/Blind test session is not open or invalid/);
  });
});
