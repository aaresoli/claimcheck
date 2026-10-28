import { TIER_MENTION } from "@/data/lexicon";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, EmailDraft, EmailPart } from "@/lib/domain/schemas";
import {
  extractBrandTerms,
  extractDates,
  extractFeatures,
  extractGenericFree,
  extractLinks,
  extractMechanics,
  extractMoney,
  extractMultipliers,
  extractNoFee,
  extractOfferRefs,
  extractPercent,
  extractPlaceholders,
  extractPoints,
  extractRestricted,
  extractRetiredTerms,
  type RawClaim,
} from "./families";
import { escapeRegExp, splitSentences, type Sentence } from "./text";

export interface ExtractOptions {
  registry?: Registry;
  campaign?: Campaign;
  /** Reference date for inferring years in "Dec 18 – Jan 3"; defaults to the campaign send date. */
  referenceDate?: string;
  /** The unreviewed-sentence safety net (default on). Off only for the ablation study (lib/eval/ablation.ts). */
  safetyNet?: boolean;
}

export const PARTS: EmailPart[] = ["subject", "preheader", "body"];

/** Keep the higher-priority (then longer) claim when spans overlap. */
export function resolveOverlaps<T extends { start: number; end: number; priority: number }>(claims: T[]): T[] {
  const sorted = [...claims].sort((a, b) => b.priority - a.priority || b.end - b.start - (a.end - a.start) || a.start - b.start);
  const kept: T[] = [];
  for (const c of sorted) {
    if (kept.some((k) => c.start < k.end && k.start < c.end)) continue;
    kept.push(c);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/* Safety net: claim-like sentences that produced no claim at all go to a person instead of passing silently. */
const NET_FREE = /\b(?:free|complimentary|included|on us|on the house|at no (?:extra )?(?:charge|cost))\b/i;
const NET_SUPERLATIVE = /\b(?:best|lowest|cheapest|finest|greatest|hottest|biggest|largest|most (?:affordable|popular|luxurious|exclusive)|#1|number one|unbeatable|unmatched|unrivall?ed|world[- ]class)\b/i;
const NET_GUARANTEE = /\bguarantee[ds]?\b|\bmoney back\b/i;
const NET_PRICE = /[$€]\s?\d|\b\d+(?:[.,]\d+)?\s?(?:USD|EUR|dollars|euros)\b|\b(?:USD|EUR)\s?\d/i;
const NET_FACILITY = /\bour\s+(?:[\w-]+\s+){0,2}?(?:pool|spa|gym|sauna|tub|lounge|bar|rooftop|restaurant|terrace|garden|beach|marina|golf course|tennis courts?|club|cinema|library|concierge|butler|chef|deck|garage|shuttle|valet|hammam)s?\b/i;
/**
 * The noun list above is closed, so "access to our helipad" passed silently. A sentence that offers guests access to
 * "our <anything>" promises a facility whatever it is called (people, channels and the hotel itself excepted).
 * Release 4, from a mutation-test survivor; measured on held-out words and sentence frames (DECISIONS.md).
 */
const NET_OUR_ACCESS =
  /\b(?:access to|use of|enjoy|relax (?:in|at|by)|unwind (?:in|at|by)|visit|explore|try)\s+our\s+(?!(?:team|staff|crew|people|guests?|members?|website|site|app|newsletter|emails?|hotels?|city|town|neighbou?rhood|hospitality|welcome)\b)[a-z][\w-]*/i;
const NET_BOILERPLATE = /\b(?:taxes|fees|taxes and fees)\s+(?:are\s+)?(?:included|extra)\b|subject to availability|terms (?:and conditions )?apply|unsubscribe|manage preferences|you are receiving/i;

export function unreviewedSentences(sentences: Sentence[], claims: Array<{ start: number; end: number }>): RawClaim[] {
  const out: RawClaim[] = [];
  for (const s of sentences) {
    if (NET_BOILERPLATE.test(s.text)) continue;
    if (claims.some((c) => c.start < s.end && s.start < c.end)) continue;
    const free = NET_FREE.test(s.text);
    const facility = NET_FACILITY.test(s.text) || NET_OUR_ACCESS.test(s.text);
    if (!(free || facility || NET_SUPERLATIVE.test(s.text) || NET_GUARANTEE.test(s.text) || NET_PRICE.test(s.text))) continue;
    out.push({
      start: s.start,
      end: s.end,
      claimType: facility ? "property_fact" : "offer",
      value: { kind: "feature", featureId: null, name: "unreviewed sentence", complimentary: free, unreviewed: true },
      confidence: 0.4,
      priority: 0,
    });
  }
  return out;
}

/** Room type names compare without qualifiers: "King (weekday)" is a King. */
export function roomTypeKey(roomType: string): string {
  return roomType.replace(/\s*\(.*?\)\s*/g, " ").trim().toLowerCase();
}

/**
 * The registry room type named closest before `offset` in the sentence (else the first one after it); the longest name
 * wins where names overlap ("Wonderful King" over "King"). Plural forms count ("Spectacular Suites").
 */
function nearestRoomType(text: string, sentence: Sentence | undefined, offset: number, roomTypes: string[]): string | undefined {
  if (!sentence) return undefined;
  const hits: Array<{ start: number; end: number; name: string }> = [];
  for (const name of roomTypes) {
    const re = new RegExp(`(?<![\\w])${escapeRegExp(name)}s?(?![\\w])`, "gi");
    for (const m of text.slice(sentence.start, sentence.end).matchAll(re)) hits.push({ start: sentence.start + m.index!, end: sentence.start + m.index! + m[0].length, name });
  }
  const kept = hits
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .filter((h, i, all) => !all.slice(0, i).some((k) => h.start < k.end && k.start < h.end));
  const before = kept.filter((h) => h.end <= offset).sort((a, b) => b.end - a.end)[0];
  return (before ?? kept.filter((h) => h.start >= offset).sort((a, b) => a.start - b.start)[0])?.name;
}

function sentenceIndex(sentences: Sentence[], offset: number): number {
  const s = sentences.find((x) => offset >= x.start && offset < x.end);
  return s ? s.index : sentences.length - 1;
}

/** Rule-based claim extraction for one email part. */
export function extractPart(text: string, part: EmailPart, opts: ExtractOptions = {}): Claim[] {
  const registry = opts.registry ?? staticRegistry;
  const reference = opts.referenceDate ?? opts.campaign?.sendDate ?? new Date().toISOString().slice(0, 10);
  const sentences = splitSentences(text);

  const raw: RawClaim[] = [
    ...extractPlaceholders(text),
    ...extractLinks(text),
    ...extractRestricted(text, sentences),
    ...extractOfferRefs(text, registry.sources),
    ...extractMoney(text, sentences),
    ...extractMechanics(text),
    ...extractMultipliers(text),
    ...extractPoints(text),
    ...extractPercent(text, sentences),
    ...extractNoFee(text),
    ...extractDates(text, sentences, reference),
    ...extractBrandTerms(text, registry.brands),
    ...extractRetiredTerms(text, registry.sources),
    ...extractFeatures(text, sentences, registry.features),
    ...extractGenericFree(text, registry.features),
  ];
  const kept = resolveOverlaps(raw);
  if (opts.safetyNet !== false) kept.push(...unreviewedSentences(sentences, kept));
  kept.sort((a, b) => a.start - b.start);

  // Link claims to registry sources named in the same sentence (e.g., "Holiday Weekend Takeover … 20% off").
  const refsBySentence = new Map<number, string[]>();
  for (const c of kept) {
    if (!c.refs?.length) continue;
    const i = sentenceIndex(sentences, c.start);
    refsBySentence.set(i, [...new Set([...(refsBySentence.get(i) ?? []), ...c.refs])]);
  }
  const sourceById = new Map(registry.sources.map((s) => [s.id, s]));
  const roomTypes = [...new Set(registry.sources.flatMap((s) => (s.claimType === "rate" ? [roomTypeKey(s.value.roomType)] : [])))];

  return kept.map((c) => {
    const si = sentenceIndex(sentences, c.start);
    const sentenceRefs = refsBySentence.get(si) ?? [];
    const subjectRefs = c.refs?.length ? c.refs : sentenceRefs;
    let value = c.value;
    let claimType = c.claimType;
    if (value.kind === "money" && value.role === "rate" && value.per !== "night") {
      // A non-nightly price in a sentence that names a package is the package price.
      const pkg = subjectRefs.some((id) => {
        const s = sourceById.get(id);
        return s?.claimType === "offer" && s.value.packagePrice;
      });
      if (pkg) {
        value = { ...value, role: "package" };
        claimType = "offer";
      }
    }
    // "Wonderful King rooms are $289": a nightly price is checked against the room type the sentence names.
    if (value.kind === "money" && value.role === "rate") {
      const roomType = nearestRoomType(text, sentences.find((s) => s.index === si), c.start, roomTypes);
      if (roomType) value = { ...value, roomType };
    }
    // "Platinum Elite members get …": tier-limited benefits and exception substitutes need the tier the copy names.
    if ((value.kind === "feature" || (value.kind === "money" && value.role === "credit") || (value.kind === "percent" && value.bonusPoints)) && !value.tier) {
      const tier = TIER_MENTION.exec(sentences.find((s) => s.index === si)?.text ?? "")?.[1];
      if (tier) value = { ...value, tier };
    }
    if (value.kind === "percent" && value.member) {
      // A named offer in the sentence wins over a generic "member" mention.
      const namesOffer = subjectRefs.some((id) => sourceById.get(id)?.claimType === "offer");
      if (namesOffer) {
        value = { ...value, member: false };
        claimType = "offer";
      }
    }
    const textSlice = text.slice(c.start, c.end);
    return {
      id: `${part}-${c.start}-${c.end}`,
      part,
      start: c.start,
      end: c.end,
      text: textSlice,
      sentenceId: `${part}:${si}`,
      claimType,
      value,
      subjectRefs,
      confidence: c.confidence,
      extractor: "rules" as const,
    };
  });
}

/** Extract every claim from subject, preheader and body. Deterministic. */
export function extractClaims(draft: EmailDraft, opts: ExtractOptions = {}): Claim[] {
  return PARTS.flatMap((part) => extractPart(draft[part], part, opts));
}
