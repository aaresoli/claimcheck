import { getBrand, staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Brand, BrandId, EmailDraft, EmailPart } from "@/lib/domain/schemas";
import { TONE_DIMENSIONS, toneScore, type ToneDimensionId } from "./tone";

export interface VoiceEvidence { part: EmailPart; start: number; end: number; text: string }
export interface VoiceDimension {
  id: string; label: string; layer: "mechanics" | "tone"; score: number; explanation: string;
  evidence: VoiceEvidence[]; suggestion?: string; estimate?: "heuristic" | "llm"; position?: number; target?: number;
}
export interface VoiceScore {
  brandId: BrandId; overall: number; mechanics: number; tone: number;
  dimensions: VoiceDimension[]; scorer: "heuristic" | "llm";
}
const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));
const round = (n: number) => Math.round(n * 10) / 10;
const mean = (ds: VoiceDimension[]) => ds.reduce((n, d) => n + d.score, 0) / ds.length;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function phraseMatches(draft: EmailDraft, phrase: string): VoiceEvidence[] {
  const re = new RegExp(`(?<![\\w])${escape(phrase)}(?![\\w])`, "gi");
  return (["subject", "preheader", "body"] as const).flatMap((part) =>
    [...draft[part].matchAll(re)].map((m) => ({ part, start: m.index, end: m.index + m[0].length, text: m[0] })));
}
const countPhrase = (text: string, phrase: string) => (text.match(new RegExp(`(?<![\\w])${escape(phrase)}(?![\\w])`, "gi")) ?? []).length;
const wordCount = (s: string) => (s.match(/[A-Za-z0-9'’-]+/g) ?? []).length;
function sentences(draft: EmailDraft): VoiceEvidence[] {
  return [...draft.body.matchAll(/[^.!?\n]+[.!?]?/g)].map((m) => {
    const raw = m[0], leading = raw.length - raw.trimStart().length, text = raw.trim();
    return { part: "body" as const, start: m.index + leading, end: m.index + leading + text.length, text };
  }).filter((s) => /[A-Za-z]/.test(s.text));
}
function regexMatches(draft: EmailDraft, re: RegExp): VoiceEvidence[] {
  return (["subject", "preheader", "body"] as const).flatMap((part) =>
    [...draft[part].matchAll(re)].map((m) => ({ part, start: m.index, end: m.index + m[0].length, text: m[0] })));
}
export function scoreMechanics(draft: EmailDraft, brand: Brand, registry: Registry = staticRegistry): VoiceDimension[] {
  const others = registry.brands.filter((b) => b.id !== brand.id);
  const text = `${draft.subject}\n${draft.preheader}\n${draft.body}`;
  const prose = draft.body.split("\n").slice(0, -3).join("\n") || draft.body;
  const words = Math.max(1, wordCount(prose));
  const sentenceTexts = prose.split(/(?<=[.!?])\s+|\n+/).filter((s) => /[A-Za-z]/.test(s));
  const avg = words / Math.max(1, sentenceTexts.length);
  const body = sentences(draft).filter((s) => s.end <= prose.length);
  const longest = [...body].sort((a, b) => wordCount(b.text) - wordCount(a.text))[0];
  const dims: VoiceDimension[] = [];
  const push = (d: Omit<VoiceDimension, "layer">) => dims.push({ ...d, layer: "mechanics" });
  const otherTerms = others.flatMap((o) => o.exclusiveTerms).filter((t) => countPhrase(text, t) > 0);
  const otherNames = others.filter((o) => o.exclusiveTerms.some((t) => otherTerms.includes(t))).map((o) => o.shortName);
  const ownTerms = brand.exclusiveTerms.filter((t) => countPhrase(text, t) > 0);
  push({ id: "vocabulary", label: "Brand vocabulary", score: otherTerms.length ? 1 : ownTerms.length ? 5 : 4,
    explanation: otherTerms.length ? `Uses ${otherNames.join("/")} vocabulary: ${otherTerms.join(", ")}.`
      : ownTerms.length ? `Uses ${brand.shortName} vocabulary: ${ownTerms.join(", ")}.` : "No brand-specific vocabulary (neutral).",
    evidence: [...otherTerms, ...ownTerms].flatMap((t) => phraseMatches(draft, t)),
    ...(otherTerms.length ? { suggestion: `Remove ${otherTerms.map((t) => '"' + t + '"').join(", ")}; those terms belong to another brand.` }
      : !ownTerms.length ? { suggestion: `Use an approved ${brand.shortName} term where it fits the message.` } : {}) });
  const banned = brand.bannedPhrases.filter((p) => countPhrase(text, p) > 0);
  push({ id: "banned", label: "Avoids off-brand phrases", score: clamp(5 - banned.length * 2),
    explanation: banned.length ? `Contains off-brand phrasing: ${banned.map((b) => '"' + b + '"').join(", ")}.` : "No banned phrases found.",
    evidence: banned.flatMap((p) => phraseMatches(draft, p)),
    ...(banned.length ? { suggestion: `Replace ${banned.map((b) => '"' + b + '"').join(", ")}; ${banned.length === 1 ? "it is" : "they are"} on ${brand.shortName}'s banned list.` } : {}) });
  const ratio = avg / brand.style.maxAvgSentenceWords;
  const rhythmScore = ratio <= 1 ? 5 : ratio <= 1.3 ? 4 : ratio <= 1.6 ? 3 : 2;
  push({ id: "rhythm", label: "Sentence rhythm", score: rhythmScore,
    explanation: `Average ${avg.toFixed(1)} words per sentence (target ≤ ${brand.style.maxAvgSentenceWords} for ${brand.shortName}).`,
    evidence: longest ? [longest] : [],
    ...(rhythmScore < 5 ? { suggestion: `Sentences average ${avg.toFixed(1)} words; ${brand.shortName}'s ceiling is ${brand.style.maxAvgSentenceWords} — split the longest sentence.` } : {}) });
  const exclaims = (prose.match(/!/g) ?? []).length, per100 = exclaims / words * 100;
  const energyScore = per100 <= brand.style.maxExclamationsPer100Words ? 5 : per100 <= brand.style.maxExclamationsPer100Words * 2 ? 3 : 1;
  push({ id: "energy", label: "Exclamation density", score: energyScore,
    explanation: `${exclaims} exclamation mark(s), ${per100.toFixed(1)} per 100 words (max ${brand.style.maxExclamationsPer100Words}).`,
    evidence: body.filter((s) => s.text.includes("!")),
    ...(energyScore < 5 ? { suggestion: `Reduce exclamation marks to ${brand.shortName}'s ceiling of ${brand.style.maxExclamationsPer100Words} per 100 words.` } : {}) });
  const you = (prose.match(/\byou(r|rs|'re|'ll)?\b/gi) ?? []).length, youPer100 = you / words * 100;
  const secondScore = youPer100 >= 2 ? 5 : youPer100 >= 1 ? 4 : you > 0 ? 3 : 2;
  push({ id: "second_person", label: "Talks to the reader", score: secondScore,
    explanation: `${you} second-person reference(s) ("you/your").`,
    evidence: regexMatches(draft, /\byou(?:r|rs|'re|'ll)?\b/gi),
    ...(secondScore < 5 ? { suggestion: "Address the reader directly where natural, without adding a new claim." } : {}) });
  const cues = (b: Brand) => b.registerWords.reduce((n, w) => n + countPhrase(text, w), 0);
  const own = cues(brand), rival = others.map((o) => ({ o, n: cues(o) })).sort((a, b) => b.n - a.n)[0];
  const theirs = rival?.n ?? 0, fit = own - theirs, registerScore = fit >= 4 ? 5 : fit >= 2 ? 4 : fit >= 0 ? 3 : fit >= -2 ? 2 : 1;
  push({ id: "register", label: "Register fits the brand", score: registerScore,
    explanation: `${own} ${brand.shortName}-register cue(s) vs ${theirs} ${rival?.o.shortName ?? "other-brand"}-register cue(s).`,
    evidence: [...brand.registerWords, ...(rival?.o.registerWords ?? [])].flatMap((w) => phraseMatches(draft, w)),
    ...(registerScore < 5 ? { suggestion: `Favor ${brand.shortName}'s approved register while preserving factual claims.` } : {}) });
  return dims;
}
const CUES: Record<ToneDimensionId, { first: RegExp; second: RegExp; neutral: number }> = {
  funny_serious: { first: /\b(?:wink|plot twist|surprise|playful|cheeky|who knew|haha)\b/gi, second: /\b(?:important|details|information|please note|subject to)\b/gi, neutral: 4 },
  formal_casual: { first: /\b(?:therefore|accordingly|pursuant|regarding|sincerely|please be advised)\b/gi, second: /\b(?:you're|we're|we've|it's|let's|can't|gonna|hey|yeah)\b/gi, neutral: 3 },
  respectful_irreverent: { first: /\b(?:please|thank you|welcome|kindly|we appreciate)\b/gi, second: /\b(?:dare|ditch|forget the rules|go ahead|turn it up|break the rules)\b/gi, neutral: 2 },
  enthusiastic_matter_of_fact: { first: /!|\b(?:amazing|exciting|wow|epic|love|can't wait|turn it up)\b/gi, second: /\b(?:available|includes|located|details|terms|information)\b/gi, neutral: 4 },
};
export function scoreToneHeuristic(draft: EmailDraft, brand: Brand): VoiceDimension[] {
  return TONE_DIMENSIONS.map((dim) => {
    const cues = CUES[dim.id], first = regexMatches(draft, cues.first), second = regexMatches(draft, cues.second);
    const balance = second.length - first.length;
    const position = balance === 0 ? cues.neutral : clamp(3 + Math.sign(balance) * Math.min(2, Math.abs(balance)));
    const target = brand.toneTargets[dim.id].target;
    return { id: dim.id, label: dim.label, layer: "tone", position, target, score: toneScore(position, target),
      estimate: "heuristic", explanation: `Lexical cues place the draft at ${position}/5; ${brand.shortName}'s target is ${target}/5.`,
      evidence: [...first, ...second].slice(0, 5),
      ...(position === target ? {} : { suggestion: `Move the phrasing toward ${target < position ? dim.first : dim.second} while preserving every factual claim.` }) };
  });
}
export function assembleVoice(brandId: BrandId, mechanics: VoiceDimension[], tone: VoiceDimension[], scorer: "heuristic" | "llm"): VoiceScore {
  const dimensions = [...mechanics, ...tone];
  return { brandId, mechanics: round(mean(mechanics)), tone: round(mean(tone)), overall: round(mean(dimensions)), dimensions, scorer };
}
export function scoreVoice(draft: EmailDraft, brandId: BrandId, registry: Registry = staticRegistry): VoiceScore {
  const brand = getBrand(brandId, registry);
  return assembleVoice(brandId, scoreMechanics(draft, brand, registry), scoreToneHeuristic(draft, brand), "heuristic");
}
