import { describe, expect, it } from "vitest";
import { z } from "zod";
import { brands } from "@/data/brands";
import { features } from "@/data/features";
import { DEFAULT_OWNER_BY_CLAIM_TYPE, owners } from "@/data/owners";
import { properties } from "@/data/properties";
import { sources } from "@/data/sources";
import { restrictedPhrasePatterns } from "@/data/lexicon";
import { Brand, ClaimType, Feature, Owner, Property, Source } from "@/lib/domain/schemas";

describe("static data validates against the Zod schemas", () => {
  it("owners", () => expect(() => z.array(Owner).parse(owners)).not.toThrow());
  it("brands", () => expect(() => z.array(Brand).parse(brands)).not.toThrow());
  it("features", () => expect(() => z.array(Feature).parse(features)).not.toThrow());
  it("properties", () => expect(() => z.array(Property).parse(properties)).not.toThrow());
  it("sources", () => {
    const result = z.array(Source).safeParse(sources);
    if (!result.success) throw new Error(z.prettifyError(result.error));
  });
});

describe("referential integrity", () => {
  const ownerIds = new Set(owners.map((o) => o.id));
  const propertyIds = new Set(properties.map((p) => p.id));
  const featureIds = new Set(features.map((f) => f.id));

  it("has 35–50 sources with unique ids", () => {
    expect(sources.length).toBeGreaterThanOrEqual(35);
    expect(sources.length).toBeLessThanOrEqual(50);
    expect(new Set(sources.map((s) => s.id)).size).toBe(sources.length);
  });

  it("every source has a known owner who owns that claim type", () => {
    for (const s of sources) {
      expect(ownerIds.has(s.ownerId), s.id).toBe(true);
      const owner = owners.find((o) => o.id === s.ownerId)!;
      expect(owner.owns, s.id).toContain(s.claimType);
    }
  });

  it("each claim type has exactly one owner (and it is the default owner)", () => {
    for (const ct of ClaimType.options) {
      const owning = owners.filter((o) => o.owns.includes(ct));
      expect(owning, ct).toHaveLength(1);
      expect(DEFAULT_OWNER_BY_CLAIM_TYPE[ct]).toBe(owning[0].id);
    }
  });

  it("source scopes reference known properties consistent with brand and region", () => {
    for (const s of sources) {
      for (const pid of s.scope.propertyIds) {
        expect(propertyIds.has(pid), `${s.id} → ${pid}`).toBe(true);
        const p = properties.find((x) => x.id === pid)!;
        if (s.scope.brandIds.length) expect(s.scope.brandIds, s.id).toContain(p.brandId);
        if (s.scope.regions.length) expect(s.scope.regions, s.id).toContain(p.region);
      }
    }
  });

  it("feature references resolve", () => {
    for (const p of properties) for (const a of p.amenities) expect(featureIds.has(a.featureId), `${p.id}:${a.featureId}`).toBe(true);
    for (const s of sources) {
      if (s.claimType === "offer") for (const f of s.value.includes) expect(featureIds.has(f), `${s.id}:${f}`).toBe(true);
      if (s.claimType === "loyalty_perk" && s.value.featureId) expect(featureIds.has(s.value.featureId), s.id).toBe(true);
    }
  });

  it("property fact sheets mirror the property amenity lists", () => {
    for (const p of properties) {
      const sheet = sources.find((s) => s.claimType === "property_fact" && s.scope.propertyIds.includes(p.id));
      expect(sheet, p.id).toBeDefined();
      if (sheet?.claimType === "property_fact") expect(sheet.value.amenities).toEqual(p.amenities);
    }
  });

  it("mandatory fees on properties have an approved fee source with the same amount", () => {
    for (const p of properties) {
      const feeSources = sources.filter((s) => s.claimType === "fee" && s.scope.propertyIds.includes(p.id));
      const mandatory = feeSources.find((s) => s.claimType === "fee" && s.value.kind === "mandatory");
      if (p.mandatoryFee) {
        expect(mandatory?.claimType === "fee" && mandatory.value.amount).toBe(p.mandatoryFee.amount);
      } else {
        expect(mandatory, p.id).toBeUndefined();
      }
    }
  });

  it("windows and statuses cover the scenarios the brief requires", () => {
    expect(sources.some((s) => s.claimType === "rate" && s.status === "draft" && s.stayWindow?.start.startsWith("2026-12"))).toBe(true);
    expect(sources.some((s) => s.claimType === "offer" && s.status === "retired")).toBe(true);
    expect(sources.some((s) => s.claimType === "offer" && s.publishWindow.start > "2026-12-31")).toBe(true);
    const keys = new Map<string, number>();
    for (const s of sources.filter((x) => x.status === "approved")) keys.set(s.subjectKey, (keys.get(s.subjectKey) ?? 0) + 1);
    expect([...keys.values()].some((n) => n >= 2)).toBe(true); // deliberate conflict
  });

  it("PUBLIC provenance always carries a URL and citation; everything else is labeled SAMPLE", () => {
    for (const s of sources) {
      if (s.provenance.kind === "PUBLIC") {
        expect(s.provenance.url.startsWith("https://")).toBe(true);
        expect(s.provenance.citation.length).toBeGreaterThan(10);
      } else {
        expect(s.provenance.kind).toBe("SAMPLE");
      }
    }
  });

  it("brand exclusive terms match the exclusive-terms brand rules", () => {
    for (const b of brands) {
      const rule = sources.find((s) => s.claimType === "brand_rule" && s.value.ruleKind === "exclusive_terms" && s.value.exclusiveTo === b.id);
      expect(rule?.claimType === "brand_rule" && rule.value.ruleKind === "exclusive_terms" && rule.value.terms).toEqual(b.exclusiveTerms);
    }
  });

  it("lexicon patterns compile", () => {
    for (const p of restrictedPhrasePatterns) expect(() => new RegExp(p.pattern, "i")).not.toThrow();
    for (const b of brands) for (const el of b.requiredElements) for (const p of el.patterns) expect(() => new RegExp(p, "i")).not.toThrow();
  });
});
