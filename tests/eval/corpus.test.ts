import { describe, expect, it } from "vitest";
import { ErrorType, loadCorpus, locateSpan } from "@/lib/eval/corpus";
import { assessSource } from "@/lib/scope/assess";
import { sources } from "@/data/sources";

const main = loadCorpus("main");

describe("main test corpus", () => {
  it("has 24 planted-mistake emails (12 W, 12 Courtyard) and 6 clean controls (3 each)", () => {
    const planted = main.filter((x) => x.email.kind === "planted");
    const controls = main.filter((x) => x.email.kind === "control");
    expect(planted).toHaveLength(24);
    expect(controls).toHaveLength(6);
    expect(planted.filter((x) => x.email.brandId === "w-hotels")).toHaveLength(12);
    expect(controls.filter((x) => x.email.brandId === "courtyard")).toHaveLength(3);
  });

  it("every planted email has 1–3 mistakes and controls have none", () => {
    for (const { email, truth } of main) {
      if (email.kind === "control") expect(truth.planted, email.id).toHaveLength(0);
      else {
        expect(truth.planted.length, email.id).toBeGreaterThanOrEqual(1);
        expect(truth.planted.length, email.id).toBeLessThanOrEqual(3);
      }
    }
  });

  it("covers every required error type at least twice", () => {
    const counts = new Map<string, number>();
    for (const { truth } of main) for (const m of truth.planted) counts.set(m.errorType, (counts.get(m.errorType) ?? 0) + 1);
    for (const t of ErrorType.options.filter((x) => x !== "not_yet_valid_offer")) {
      expect(counts.get(t) ?? 0, t).toBeGreaterThanOrEqual(2);
    }
  });

  it("every ground-truth span exists verbatim in its email part", () => {
    for (const { email, truth } of main) {
      for (const m of truth.planted) for (const s of m.spans) expect(locateSpan(email.email, s), `${m.id} "${s.text}"`).not.toBeNull();
      for (const c of truth.correct) expect(locateSpan(email.email, c), `${email.id} "${c.text}"`).not.toBeNull();
    }
  });

  it("every email has a campaign whose brand matches its property", () => {
    for (const { email } of main) {
      expect(email.campaign.brandId).toBe(email.brandId);
      expect(email.campaign.propertyId.startsWith(email.brandId === "w-hotels" ? "w-" : "courtyard-")).toBe(true);
    }
  });

  it("each campaign has at least one in-scope approved source (sanity of campaign contexts)", () => {
    for (const { email } of main) {
      expect(sources.some((s) => assessSource(s, email.campaign).valid), email.id).toBe(true);
    }
  });
});

describe("holdout B corpus (written after the M10a iteration)", () => {
  const b = loadCorpus("holdout-b");
  it("has 8 emails whose ground-truth spans all exist", () => {
    expect(b).toHaveLength(8);
    for (const { email, truth } of b) {
      for (const m of truth.planted) for (const s of m.spans) expect(locateSpan(email.email, s), `${m.id} "${s.text}"`).not.toBeNull();
      for (const c of truth.correct) expect(locateSpan(email.email, c), `${email.id} "${c.text}"`).not.toBeNull();
    }
  });
});
