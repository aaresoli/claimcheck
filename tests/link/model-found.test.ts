import { afterEach, describe, expect, it, vi } from "vitest";
import type { Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, EmailDraft, LinkProposal, Source } from "@/lib/domain/schemas";
import { factCatalog, findEntry } from "@/lib/link/catalog";
import { decideLink } from "@/lib/link/decide";
import { llmExtractClaims } from "@/lib/llm/client";
import { checkEmail } from "@/lib/pipeline";
import { assessSource } from "@/lib/scope/assess";
import { innCampaign, linkRegistry } from "./fixture";

/**
 * Statements only the AI passes found that must stay flagged even when the model answers "same". Shortcuts that cleared
 * some of them to lower false alarms were tried and taken out, because each also cleared a mistake. Any new shortcut has
 * to get past these. Invented sentences only.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const catalog = factCatalog(innCampaign, linkRegistry);
const outcome = (text: string, path: string, numbers?: number[]) => {
  const e = findEntry(catalog, { sourceId: "SRC-FACT-LQI", path })!;
  const entry = numbers ? { ...e, guard: { ...e.guard, numbers } } : e;
  const assessment = assessSource(linkRegistry.sources.find((s) => s.id === e.sourceId)!, innCampaign, linkRegistry.participation);
  return decideLink({ text, reference: innCampaign.sendDate, relation: "same", proposed: [{ entry, assessment }] }).outcome;
};

describe("the model says the record matches, and the statement stays flagged", () => {
  // The fact sheet dates the renovation of all guest rooms to March 14, 2026.
  it.each([
    "Every guest room was repainted last March.",
    "Every guest room was repainted in March of last year.",
    "Every guest room gets repainted next March.",
    "Every guest room was repainted in autumn 2026.",
    "EVERY GUEST ROOM WAS REPAINTED IN MAY 2026.",
    "Every guest room got a private balcony in March.",
  ])("another date, or another fact with the same date: %s", (t) => expect(outcome(t, "renovation")).not.toBe("passed"));

  // Records state minutes; a count of 1 or 6 in one is not a length in seconds.
  it.each([
    "The old mill is 6,360 seconds away.",
    "Sixty-second anniversary of the old mill.",
    "The old mill is sixty seconds away by car.",
    "The old mill is one minute and 60 seconds away.",
  ])("a length in seconds: %s", (t) => expect(outcome(t, "location.0", [1, 6])).not.toBe("passed"));

  it.each([
    "Loaner bicycles: just one's free per loft.",
    "Loaner bicycles are free if one's a member.",
    "If one's available, that's the only loaner bicycle.",
    "When one's open bar tab ends, take a loaner bicycle.",
    "Three loaner bicycles each, if one's open.",
    "Bicycles are $5 when one's available.",
  ])("a count the record lacks, also as \"one's\": %s", (t) => expect(outcome(t, "amenities.bike_rental")).not.toBe("passed"));
});

const registry: Registry = linkRegistry;
const december: Campaign = { ...innCampaign, stayWindow: { start: "2026-12-01", end: "2026-12-10" } };
const draft = (body: string): EmailDraft => ({ subject: "Quay notes", preheader: "From the inn", body });

describe("a month the model quotes on its own beside a price that passes", () => {
  // Often the only flag on a sentence whose price is right and whose meaning is not.
  it.each([
    ["Lofts are $167 a night in December, and our new wing opens in December."],
    ["Lofts are no longer $167 a night in December."],
    ["Lofts used to be $167 a night in December."],
    ["Lofts, once $167 a night in December, now include breakfast."],
    ["Every loft except the corner ones is $167 a night in December."],
    ["The new wing opens and lofts are $167 a night in December."],
    ["Lofts are $167 a night in December of last year."],
    ["Lofts are $167 a night in December '28."],
    ["Lofts are $167 a night, not in December."],
  ])("%s", (body) => {
    const d = draft(body);
    const quote = "in December";
    const start = body.lastIndexOf(quote);
    const c: Claim = {
      id: "fragment",
      part: "body",
      start,
      end: start + quote.length,
      text: quote,
      sentenceId: "body:0",
      claimType: "property_fact",
      value: { kind: "feature", featureId: null, name: "value not written in the text", complimentary: false, unreviewed: true },
      subjectRefs: [],
      confidence: 0.7,
      extractor: "llm",
    };
    const links: LinkProposal[] = [{ part: "body", text: quote, sentence: body, relation: "same", refs: [{ key: "F1", sourceId: "SRC-FACT-LQI", path: "renovation" }] }];
    const r = checkEmail(d, december, registry, [c], { links });
    const i = r.claims.findIndex((x) => x.id === c.id);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(r.verdicts[i].result).not.toBe("PASS");
  });
});

describe("restricted wording the model quotes", () => {
  const named: Registry = {
    ...linkRegistry,
    sources: linkRegistry.sources.map((s): Source => (s.id === "SRC-OFF-LQI-LONG" && s.claimType === "offer" ? { ...s, value: { ...s.value, terms: "20% off the Best Available Rate." } } : s)),
  };

  it.each(["Best Available Rate", "Best Available"])('"%s" keeps its flag when an offer\'s terms hold the same words', async (quote) => {
    vi.stubEnv("CLAIMCHECK_LLM", "ollama");
    const none = { amount: null, currency: null, perNight: null, isTotal: null, number: null, featureName: null, complimentary: null, startDate: null, endDate: null, dateRole: null };
    const claims = [{ part: "body", quote, kind: "restricted_phrase", claimType: "legal_rule", category: "superlative", ...none }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ response: JSON.stringify({ claims }), done_reason: "stop" }), { status: 200 })));
    const d = draft("Take 20% off, and still pay the Best Available Rate downtown.");
    const found = await llmExtractClaims(d, innCampaign, named);
    if (!found.ok) throw new Error(found.error);
    const r = checkEmail(d, innCampaign, named, found.value);
    const i = r.claims.findIndex((c) => c.extractor === "llm");
    expect(r.claims[i]?.text).toBe(quote);
    expect(r.verdicts[i].result).not.toBe("PASS");
  });
});
