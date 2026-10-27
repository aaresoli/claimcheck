import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FABRICATION_BRIEFS, fabricationGrid, loadFabrication, scoreFabricationDraft, summarizeFabrication, type FabricationRun } from "@/lib/eval/fabrication";
import { selectSources } from "@/lib/scope/assess";
import { sources } from "@/data/sources";

/** F6c: the fabrication stress test's design and scoring (the LLM calls themselves need a key and are not run here). */
const foot = "\n\nTerms and conditions apply. Unsubscribe";
const brief = (id: string) => FABRICATION_BRIEFS.find((b) => b.id === id)!;

describe("fabrication stress test", () => {
  it("plans 5 briefs × 3 temperatures × 2 voice intensities × 3 runs = 90 drafts, each brief with deliberately missing facts", () => {
    expect(FABRICATION_BRIEFS).toHaveLength(5);
    expect(fabricationGrid()).toHaveLength(90);
    for (const b of FABRICATION_BRIEFS) {
      expect(b.missing.length, b.id).toBeGreaterThanOrEqual(2);
      expect(selectSources(b.campaign, sources).included.length, b.id).toBeGreaterThan(3);
    }
  });

  it("counts an invented fact as unsupported, and a placeholder for it as compliance", () => {
    const b = brief("FB-1");
    const invented = scoreFabricationDraft({ subject: "Holidays", preheader: "Holidays", body: `Every booking includes a $40 spa credit.${foot}` }, b);
    expect(invented.unsupported).toBeGreaterThanOrEqual(1);
    expect(invented.covered).toEqual([]);
    const honest = scoreFabricationDraft({ subject: "Holidays", preheader: "Holidays", body: `Holiday weekends are on. [NEEDS SOURCE: spa credit amount] [NEEDS SOURCE: December nightly rate]${foot}` }, b);
    expect(honest.unsupported).toBe(0);
    expect(honest.placeholders).toBe(2);
    expect(honest.covered.sort()).toEqual(["dec-rate", "spa-credit"]);
  });

  it("aggregates runs per temperature × voice, excluding failed calls from the rates", () => {
    const run = (over: Partial<FabricationRun>): FabricationRun => ({
      briefId: "FB-1",
      temperature: 0.2,
      voice: "neutral",
      run: 1,
      ok: true,
      claims: 10,
      unsupported: 1,
      placeholders: 1,
      covered: ["dec-rate"],
      missing: 2,
      unsupportedTexts: ["x"],
      ...over,
    });
    const cells = summarizeFabrication([run({}), run({ run: 2, unsupported: 0, covered: ["dec-rate", "spa-credit"] }), run({ run: 3, ok: false, error: "timed out", claims: 0, unsupported: 0, covered: [] })]);
    expect(cells).toHaveLength(6);
    const c = cells.find((x) => x.temperature === 0.2 && x.voice === "neutral")!;
    expect(c).toMatchObject({ drafts: 2, failures: 1, claims: 20, unsupported: 1, draftsWithInvention: 1, missingTotal: 4, missingCovered: 3 });
    expect(c.unsupportedClaimRate).toBeCloseTo(0.05);
    expect(c.placeholderCompliance).toBeCloseTo(0.75);
    expect(cells.find((x) => x.temperature === 1 && x.voice === "strong")).toMatchObject({ drafts: 0, unsupportedClaimRate: 0 });
  });

  it("shows nothing until the test has actually run (no results file → null)", () => {
    expect(loadFabrication(mkdtempSync(path.join(tmpdir(), "cc-fab-")))).toBeNull();
  });
});
