import { brands } from "@/data/brands";
import { properties } from "@/data/properties";
import { escapeRegExp } from "@/lib/extract/text";
import type { EmailDraft } from "@/lib/domain/schemas";
import { scoreVoice } from "@/lib/voice/heuristic";
import type { CorpusItem } from "./corpus";

/** Brand blind test: emails with every brand identifier masked; reviewers guess the brand by voice alone. */

export interface BlindItem {
  itemId: string;
  draft: EmailDraft;
}

const MASKS: Array<[RegExp, string]> = [
  ...properties.map((p) => [new RegExp(escapeRegExp(p.name), "g"), "[Hotel]"] as [RegExp, string]),
  ...brands.flatMap((b) => b.exclusiveTerms.map((t) => [new RegExp(escapeRegExp(t), "gi"), "[brand term]"] as [RegExp, string])),
  // Brand names, from each brand pack's masks (e.g., "W Hotels", "Courtyard by Marriott").
  ...brands.flatMap((b) => b.nameMasks.map((m) => [new RegExp(m, "g"), "[Brand]"] as [RegExp, string])),
];

export function mask(text: string): string {
  return MASKS.reduce((t, [re, rep]) => t.replace(re, rep), text);
}

/** Deterministic shuffle (mulberry32) so a seed reproduces the same test. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildBlindSet(items: CorpusItem[], seed: number, n = 10): BlindItem[] {
  const r = rng(seed);
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n).map(({ email }) => ({
    itemId: email.id,
    draft: { subject: mask(email.email.subject), preheader: mask(email.email.preheader), body: mask(email.email.body) },
  }));
}

/** Machine baseline: which brand's heuristic voice rubric fits the masked copy best? (ties: first registered brand) */
export function machineGuess(draft: EmailDraft): string {
  return brands.map((b) => ({ id: b.id, score: scoreVoice(draft, b.id).mechanics })).reduce((best, x) => (x.score > best.score ? x : best)).id;
}
