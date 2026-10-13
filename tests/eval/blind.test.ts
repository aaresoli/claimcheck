import { describe, expect, it } from "vitest";
import { buildBlindSet, mask } from "@/lib/eval/blind";
import { loadCorpus } from "@/lib/eval/corpus";
import { brands } from "@/data/brands";
import { properties } from "@/data/properties";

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
});
