/** Text utilities shared by the extractor's pattern families. */

export interface Sentence {
  index: number;
  start: number;
  end: number;
  text: string;
}

/**
 * Split text into sentences with offsets. Breaks on newlines and on . ! ? followed by whitespace and an
 * upper-case letter, digit, quote or currency symbol (so "incl. the fee" and "$12.50" don't split).
 */
const ABBREV_BEFORE_NUMBER = /(?:^|[^A-Za-z])(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|No|St|Rm|Ste)$/;

export function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  const push = (end: number) => {
    const raw = text.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed) out.push({ index: out.length, start: start + lead, end: start + lead + trimmed.length, text: trimmed });
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") {
      push(i);
      start = i + 1;
    } else if ((ch === "." || ch === "!" || ch === "?") && /\s/.test(text[i + 1] ?? "")) {
      const rest = text.slice(i + 1).trimStart();
      // "Dec. 18", "Sept. 3", "No. 1": an abbreviation followed by a number is not a sentence end.
      const abbrevBeforeNumber = ch === "." && /^\d/.test(rest) && ABBREV_BEFORE_NUMBER.test(text.slice(Math.max(0, i - 5), i));
      if (rest === "" || (/^[A-Z0-9"“'$€(]/.test(rest) && !abbrevBeforeNumber)) {
        push(i + 1);
        start = i + 1;
      }
    }
  }
  push(text.length);
  return out;
}

export function sentenceAt(sentences: Sentence[], offset: number): Sentence | undefined {
  return sentences.find((s) => offset >= s.start && offset < s.end) ?? sentences.at(-1);
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** Case-insensitive whole-phrase matches of `phrase` in `text`. */
export function findPhrase(text: string, phrase: string): Array<{ start: number; end: number }> {
  const re = new RegExp(`(?<![\\w&])${escapeRegExp(phrase)}(?![\\w&])`, "gi");
  const out: Array<{ start: number; end: number }> = [];
  for (const m of text.matchAll(re)) out.push({ start: m.index!, end: m.index! + m[0].length });
  return out;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

export function parseCount(word: string): number | undefined {
  const w = word.toLowerCase();
  if (/^\d+$/.test(w)) return Number(w);
  return NUMBER_WORDS[w];
}

const ZERO_WIDTH_CHARS = /[\u200B-\u200D\u2060\uFEFF]/;
const SPACES_TO_NORMALIZE = /[\u00A0\u202F\u2007]/;

export interface NormalizedText {
  normalized: string;
  toOriginalOffset: (normOffset: number) => number;
  toOriginalSpan: (normStart: number, normEnd: number) => { start: number; end: number };
}

/**
 * Normalize compatibility characters (NFKC), strip zero-width and format characters
 * (U+200B–U+200D, U+2060, U+FEFF), and map NBSP/narrow NBSP/figure space to a regular space.
 * Builds an offset map that maps any span in the normalized string back to original character offsets.
 */
export function normalizeTextWithOffsets(original: string): NormalizedText {
  let normalized = "";
  const normToOrigStart: number[] = [];
  const normToOrigEnd: number[] = [];

  let origIdx = 0;
  while (origIdx < original.length) {
    const code = original.charCodeAt(origIdx);
    let charLen = 1;
    if (code >= 0xd800 && code <= 0xdbff && origIdx + 1 < original.length) {
      charLen = 2;
    }
    const rawChar = original.slice(origIdx, origIdx + charLen);
    const startOfChar = origIdx;
    origIdx += charLen;

    if (ZERO_WIDTH_CHARS.test(rawChar)) {
      continue;
    }

    let n = rawChar.normalize("NFKC");
    if (SPACES_TO_NORMALIZE.test(n)) {
      n = " ";
    }

    for (let k = 0; k < n.length; k++) {
      normToOrigStart.push(startOfChar);
      normToOrigEnd.push(origIdx);
      normalized += n[k];
    }
  }

  const toOriginalOffset = (normOffset: number): number => {
    if (normOffset >= normalized.length) return original.length;
    return normToOrigStart[Math.max(0, normOffset)] ?? original.length;
  };

  const toOriginalSpan = (normStart: number, normEnd: number): { start: number; end: number } => {
    const start = toOriginalOffset(normStart);
    const end = normEnd > normStart
      ? normToOrigEnd[Math.min(normalized.length, normEnd) - 1] ?? start
      : start;
    return { start, end };
  };

  return {
    normalized,
    toOriginalOffset,
    toOriginalSpan,
  };
}

const SMALL_NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  a: 1, an: 1,
};

/**
 * Small generic number-word parser up to the thousands.
 * Handles "one hundred twenty-nine", "a hundred and twenty-nine", "two hundred", "ninety-nine", etc.
 */
export function parseNumberWords(text: string): number | undefined {
  const clean = text.toLowerCase().replace(/[^a-z\s-]/g, "");
  const tokens = clean.split(/[\s-]+/).filter((t) => t && t !== "and");
  if (!tokens.length) return undefined;
  if (tokens.length === 1 && (tokens[0] === "a" || tokens[0] === "an")) return undefined;

  let total = 0;
  let current = 0;

  for (const token of tokens) {
    if (SMALL_NUMBER_WORDS[token] !== undefined) {
      current += SMALL_NUMBER_WORDS[token];
    } else if (token === "hundred") {
      if (current === 0) current = 1;
      current *= 100;
    } else if (token === "thousand") {
      if (current === 0) current = 1;
      total += current * 1000;
      current = 0;
    } else {
      return undefined;
    }
  }
  return total + current;
}
