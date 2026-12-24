import { afterEach, describe, expect, it, vi } from "vitest";
import type { Campaign, Claim, EmailDraft, LinkProposal, Source } from "@/lib/domain/schemas";
import type { Registry } from "@/lib/domain/registry";
import { applyLinks, linkTargets } from "@/lib/link/apply";
import { factCatalog, findEntry, type CatalogEntry } from "@/lib/link/catalog";
import { decideLink } from "@/lib/link/decide";
import { figuresIn, plainFigures, statesSameDate } from "@/lib/link/guards";
import { llmExtractClaims } from "@/lib/llm/client";
import { checkEmail } from "@/lib/pipeline";
import { assessSource } from "@/lib/scope/assess";
import { verifyClaims } from "@/lib/verify/verify";
import { innCampaign, inn, linkRegistry } from "./fixture";

/**
 * Statements only the AI passes found: reading them no worse than the rules read their own, so a correct one isn't sent
 * to a person over wording. Each fix has its limit beside it. Invented sentences and hotel only.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const catalog = factCatalog(innCampaign, linkRegistry);
const entry = (path: string): CatalogEntry => findEntry(catalog, { sourceId: "SRC-FACT-LQI", path })!;
const run = (text: string, entries: CatalogEntry[], modelFound = true, relation: "same" | "conflicts" = "same") =>
  decideLink({
    text,
    reference: innCampaign.sendDate,
    relation,
    modelFound,
    proposed: entries.map((e) => ({ entry: e, assessment: assessSource(linkRegistry.sources.find((s) => s.id === e.sourceId)!, innCampaign, linkRegistry.participation) })),
  });

describe("figures in a model-found statement", () => {
  const numbers = (t: string) => figuresIn(plainFigures(t), innCampaign.sendDate).numbers;

  it("reads a length in seconds as whole minutes, and nothing else as one", () => {
    expect(numbers("The mill is 540 seconds away.")).toEqual([9]);
    expect(numbers("The mill is a hundred and twenty seconds away.")).not.toEqual([9]);
    expect(numbers("Check-in takes 45 seconds.")).toEqual([45]);
    expect(numbers("Be one of the first sixty guests.")).toContain(60);
  });

  it("does not count the pronoun, but still counts the number", () => {
    expect(numbers("A loaner bicycle, if one's free.")).toEqual([]);
    expect(numbers("One bicycle per loft.")).toEqual([1]);
  });

  it("still fails on a wrong length, and reads a rule-found statement the stricter way", () => {
    const mill = entry("location.0");
    expect(run("The old mill is 540 seconds away.", [mill]).outcome).toBe("passed");
    expect(run("The old mill is 300 seconds away.", [mill]).outcome).toBe("closest_record");
    expect(run("The old mill is 540 seconds away.", [mill], false).outcome).toBe("closest_record");
  });
});

describe("a dated fact told in other words", () => {
  const works = entry("renovation");

  it("is recognised by its date and one of its own words", () => {
    expect(run("Every guest room was repainted in March.", [works]).outcome).toBe("passed");
    expect(run("Every guest room was repainted in 2026.", [works]).outcome).toBe("passed");
  });

  it("is not recognised by another month or year, by a date alone, or by a word alone", () => {
    for (const t of ["Every guest room was repainted in May.", "Every guest room was repainted in 2024.", "Every guest room was repainted in March 2025.", "Repainted in March.", "Every guest room was repainted."])
      expect(run(t, [works]).outcome, t).toBe("unchanged");
  });

  it("a month without a year means the last one, not one long past", () => {
    const old = { ...works, guard: { ...works.guard, dates: ["2023-03-14"] } };
    expect(statesSameDate("Every guest room was repainted in March.", innCampaign.sendDate, old)).toBe(false);
    expect(statesSameDate("Every guest room was repainted in March 2023.", innCampaign.sendDate, old)).toBe(true);
  });

  it("never applies to a statement a rule found, to an undated record, or beside a record that shares a term", () => {
    expect(run("Every guest room was repainted in March.", [works], false).outcome).toBe("unchanged");
    expect(run("Every guest room was repainted in March.", [entry("amenities.mobile_key")]).outcome).toBe("unchanged");
    const both = run("Every guest room got a bicycle in March.", [entry("amenities.bike_rental"), works]);
    expect(both.dropped.map((p) => p.entry.key)).toEqual([works.key]);
  });
});

/* A price and its month, with the month quoted again on its own by the model. */
const rateOf = (amount: number) => linkRegistry.sources.map((s): Source => (s.id === "SRC-RATE-LQI-LOFT" && s.claimType === "rate" ? { ...s, value: { ...s.value, amount } } : s));
const registry: Registry = { ...linkRegistry, sources: rateOf(167) };
const campaign: Campaign = { ...innCampaign, stayWindow: { start: "2026-12-01", end: "2026-12-10" } };
const draft = (body: string): EmailDraft => ({ subject: "Quay notes", preheader: "From the inn", body });
const fragment = (d: EmailDraft, text: string, from = 0): Claim => {
  const start = d.body.indexOf(text, from);
  return {
    id: `llm-body-${start}-${start + text.length}`,
    part: "body",
    start,
    end: start + text.length,
    text,
    sentenceId: "body:0",
    claimType: "property_fact",
    value: { kind: "feature", featureId: null, name: "value not written in the text", complimentary: false, unreviewed: true },
    subjectRefs: [],
    confidence: 0.7,
    extractor: "llm",
  };
};
/** The fragment's verdict once link answers are applied; the one answer here is about another sentence. */
const other: LinkProposal = { part: "body", text: "x", sentence: "x", relation: "same", refs: [{ key: "x", sourceId: "SRC-FACT-LQI" }] };
const verdictFor = (d: EmailDraft, c: Claim, reg = registry, links = [other]) => {
  const r = checkEmail(d, campaign, reg, [c], { links });
  return r.verdicts[r.claims.findIndex((x) => x.id === c.id)];
};

describe("a month quoted on its own beside the price it belongs to", () => {
  const d = draft(`Lofts at ${inn.name} are $167 a night in December, plus taxes and fees.`);

  it("takes the verdict of the passed price", () => {
    const r = checkEmail(d, campaign, registry);
    const price = r.claims.findIndex((c) => c.value.kind === "money");
    expect(r.claims[price].value).toMatchObject({ stayMonth: 12 });
    expect(r.verdicts[price].result).toBe("PASS");
    const c = fragment(d, "in December");
    expect(verdictFor(d, c)).toMatchObject({ claimId: c.id, result: "PASS", matchedSourceIds: r.verdicts[price].matchedSourceIds });
  });

  it("is still a question when the price fails, the month differs or more than a month is quoted", () => {
    expect(verdictFor(d, fragment(d, "in December"), { ...linkRegistry, sources: rateOf(171) }).result).toBe("CLARIFY");
    const more = draft(`Lofts at ${inn.name} are $167 a night in December, plus taxes and fees, and quieter in December evenings.`);
    expect(verdictFor(more, fragment(more, "in December evenings")).result).toBe("CLARIFY");
    const two = draft(`Lofts at ${inn.name} are $167 a night in December, plus taxes and fees, and quieter still in February.`);
    expect(verdictFor(two, fragment(two, "in February")).result).toBe("CLARIFY");
  });

  it("is still listed for linking, so the model is asked the same question", () => {
    const c = fragment(d, "in December");
    const r = checkEmail(d, campaign, registry, [c]);
    expect(linkTargets(d, r.claims, r.verdicts).map((t) => t.claim.id)).toContain(c.id);
  });

  it("gets the same result when stored claims are rechecked without the full check", () => {
    const c = fragment(d, "in December");
    const r = checkEmail(d, campaign, registry, [c], { links: [other] });
    const again = applyLinks(d, campaign, registry, r.claims, verifyClaims(r.claims, campaign, registry), [other]).verdicts;
    expect(again.map((v) => [v.claimId, v.result, v.reasonCode])).toEqual(r.verdicts.map((v) => [v.claimId, v.result, v.reasonCode]));
  });
});

describe("a recorded name with a superlative word in it", () => {
  const named: Registry = {
    ...linkRegistry,
    sources: linkRegistry.sources.map((s): Source =>
      s.id === "SRC-OFF-LQI-LONG" && s.claimType === "offer"
        ? { ...s, value: { ...s.value, terms: "A credit on top of the Quay Best Tariff." } }
        : s.id === "SRC-OFF-LQI-AUTUMN" && s.claimType === "offer"
          ? { ...s, value: { ...s.value, terms: "17% off the Harvest Best Tariff." } }
          : s,
    ),
  };
  async function found(body: string, quote: string) {
    vi.stubEnv("CLAIMCHECK_LLM", "ollama");
    const none = { amount: null, currency: null, perNight: null, isTotal: null, number: null, featureName: null, complimentary: null, startDate: null, endDate: null, dateRole: null };
    const claims = [{ part: "body", quote, kind: "restricted_phrase", claimType: "legal_rule", category: "superlative", ...none }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ response: JSON.stringify({ claims }), done_reason: "stop" }), { status: 200 })));
    const r = await llmExtractClaims(draft(body), innCampaign, named);
    if (!r.ok) throw new Error(r.error);
    return r.value.map((c) => c.text);
  }

  it("is a name when a valid offer's record uses it word for word", async () => {
    expect(await found("Book the Quay Best Tariff today.", "Quay Best Tariff")).toEqual([]);
  });

  it("is still a claim in lower case, with more words, or when only an expired record uses it", async () => {
    expect(await found("Book the quay best tariff today.", "quay best tariff")).toEqual(["quay best tariff"]);
    expect(await found("The Quay Best Tariff On The Coast.", "Quay Best Tariff On The Coast")).toHaveLength(1);
    expect(await found("Book the Harvest Best Tariff today.", "Harvest Best Tariff")).toHaveLength(1);
  });
});
