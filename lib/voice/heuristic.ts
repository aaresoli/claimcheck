import { getBrand } from "@/lib/domain/registry";
import type { Brand, BrandId, EmailDraft } from "@/lib/domain/schemas";
import { brands } from "@/data/brands";

/**
 * Heuristic brand-voice rubric (secondary to claim checking). Scores 1–5 per dimension with an explanation.
 * Brand voice data is the team's interpretation of public positioning.
 */

export interface VoiceDimension {
  id: string;
  label: string;
  score: number;
  explanation: string;
}

export interface VoiceScore {
  brandId: BrandId;
  overall: number;
  dimensions: VoiceDimension[];
  scorer: "heuristic" | "llm";
}

/** Words that signal each brand's register (team interpretation). */
const REGISTER: Record<BrandId, string[]> = {
  "w-hotels": ["night", "nights", "scene", "dj", "music", "playlist", "rooftop", "design", "bold", "late", "party", "turn", "vibe", "glow", "after dark", "louder", "tempo", "show"],
  courtyard: ["work", "business", "meeting", "meetings", "productive", "easy", "simple", "comfortable", "convenient", "wi-fi", "desk", "breakfast", "recharge", "practical", "plan", "trip"],
};

const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));

function countPhrase(text: string, phrase: string): number {
  const re = new RegExp(`(?<![\\w])${phrase.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?![\\w])`, "gi");
  return (text.match(re) ?? []).length;
}

export function scoreVoice(draft: EmailDraft, brandId: BrandId): VoiceScore {
  const brand: Brand = getBrand(brandId);
  const other = brands.find((b) => b.id !== brandId)!;
  const text = `${draft.subject}\n${draft.preheader}\n${draft.body}`;
  const prose = draft.body.split("\n").slice(0, -3).join("\n") || draft.body;
  const wordsList = prose.match(/[A-Za-z0-9'’-]+/g) ?? [];
  const wordCount = Math.max(1, wordsList.length);
  const sentences = prose.split(/(?<=[.!?])\s+|\n+/).filter((s) => /[A-Za-z]/.test(s));
  const avgSentence = wordCount / Math.max(1, sentences.length);

  const dims: VoiceDimension[] = [];

  const otherTerms = other.exclusiveTerms.filter((t) => countPhrase(text, t) > 0);
  const ownTerms = brand.exclusiveTerms.filter((t) => countPhrase(text, t) > 0);
  dims.push({
    id: "vocabulary",
    label: "Brand vocabulary",
    score: otherTerms.length ? 1 : ownTerms.length ? 5 : 4,
    explanation: otherTerms.length
      ? `Uses ${other.shortName} vocabulary: ${otherTerms.join(", ")}.`
      : ownTerms.length
        ? `Uses ${brand.shortName} vocabulary: ${ownTerms.join(", ")}.`
        : "No brand-specific vocabulary (neutral).",
  });

  const banned = brand.bannedPhrases.filter((p) => countPhrase(text, p) > 0);
  dims.push({
    id: "banned",
    label: "Avoids off-brand phrases",
    score: clamp(5 - banned.length * 2),
    explanation: banned.length ? `Contains off-brand phrasing: ${banned.map((b) => `"${b}"`).join(", ")}.` : "No banned phrases found.",
  });

  const ratio = avgSentence / brand.style.maxAvgSentenceWords;
  dims.push({
    id: "rhythm",
    label: "Sentence rhythm",
    score: ratio <= 1 ? 5 : ratio <= 1.3 ? 4 : ratio <= 1.6 ? 3 : 2,
    explanation: `Average ${avgSentence.toFixed(1)} words per sentence (target ≤ ${brand.style.maxAvgSentenceWords} for ${brand.shortName}).`,
  });

  const exclaims = (prose.match(/!/g) ?? []).length;
  const per100 = (exclaims / wordCount) * 100;
  dims.push({
    id: "energy",
    label: "Exclamation density",
    score: per100 <= brand.style.maxExclamationsPer100Words ? 5 : per100 <= brand.style.maxExclamationsPer100Words * 2 ? 3 : 1,
    explanation: `${exclaims} exclamation mark(s), ${per100.toFixed(1)} per 100 words (max ${brand.style.maxExclamationsPer100Words}).`,
  });

  const you = (prose.match(/\byou(r|rs|'re|'ll)?\b/gi) ?? []).length;
  const youPer100 = (you / wordCount) * 100;
  dims.push({
    id: "second_person",
    label: "Talks to the reader",
    score: youPer100 >= 2 ? 5 : youPer100 >= 1 ? 4 : you > 0 ? 3 : 2,
    explanation: `${you} second-person reference(s) ("you/your").`,
  });

  const own = REGISTER[brandId].reduce((n, w) => n + countPhrase(text, w), 0);
  const theirs = REGISTER[other.id].reduce((n, w) => n + countPhrase(text, w), 0);
  const fit = own - theirs;
  dims.push({
    id: "register",
    label: "Register fits the brand",
    score: fit >= 4 ? 5 : fit >= 2 ? 4 : fit >= 0 ? 3 : fit >= -2 ? 2 : 1,
    explanation: `${own} ${brand.shortName}-register cue(s) vs ${theirs} ${other.shortName}-register cue(s).`,
  });

  const missing = brand.requiredElements.filter((el) => !el.patterns.some((p) => new RegExp(p, "i").test(text)));
  dims.push({
    id: "required",
    label: "Required email elements",
    score: clamp(5 - missing.length * 2),
    explanation: missing.length ? `Missing: ${missing.map((m) => m.label).join(", ")}.` : "Unsubscribe, terms and footer present.",
  });

  const overall = Math.round((dims.reduce((n, d) => n + d.score, 0) / dims.length) * 10) / 10;
  return { brandId, overall, dimensions: dims, scorer: "heuristic" };
}
