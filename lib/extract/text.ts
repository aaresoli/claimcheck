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
/** The first character after the whitespace at the sticky position (none: only whitespace remains). */
const NEXT_AFTER_SPACE = /\s*(\S?)/y;

/** Clause breaks inside a sentence. */
export const CLAUSE_BREAK = /[,;:()|–—]/;
/** Words trimmed from the ends of a flagged phrase (never from the risk wording itself). */
export const EDGE_WORDS: ReadonlySet<string> = new Set(["and", "or", "but", "plus", "so", "also", "then", "with", "at", "the", "a", "an", "of", "for", "to", "in", "on", "is", "are", "be", "it", "that", "which"]);

let lastSplit: { text: string; sentences: Sentence[] } | undefined;
/** The sentences of `text`; the last answer is kept and shared, so callers must not change it. */
export function splitSentences(text: string): Sentence[] {
  if (lastSplit?.text !== text) lastSplit = { text, sentences: readSentences(text) };
  return lastSplit.sentences;
}

function readSentences(text: string): Sentence[] {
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
      // The first character of the rest of the text after its leading whitespace (no copy of the rest: that made this
      // quadratic in the text length).
      NEXT_AFTER_SPACE.lastIndex = i + 1;
      const next = NEXT_AFTER_SPACE.exec(text)![1];
      // "Dec. 18", "Sept. 3", "No. 1": an abbreviation followed by a number is not a sentence end.
      const abbrevBeforeNumber = ch === "." && /^\d/.test(next) && ABBREV_BEFORE_NUMBER.test(text.slice(Math.max(0, i - 5), i));
      if (next === "" || (/^[A-Z0-9"“'$€(]/.test(next) && !abbrevBeforeNumber)) {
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

const compiled = new Map<string, RegExp>();
/** The registry's phrases number in the hundreds; past this, arbitrary phrases are being looked up, so start over. */
const COMPILED_LIMIT = 5_000;

/**
 * A pattern compiled once and shared. The extractors look for every registry phrase in every text, so compiling per call
 * cost more than matching did. Callers must not leave `lastIndex` set: use `allMatches` (it resets it), or a pattern without
 * the "g" flag.
 */
export function cachedRegExp(source: string, flags: string): RegExp {
  const key = `${flags}/${source}`;
  let re = compiled.get(key);
  if (!re) {
    if (compiled.size >= COMPILED_LIMIT) compiled.clear();
    compiled.set(key, (re = new RegExp(source, flags)));
  }
  return re;
}

interface PhrasePattern {
  re: RegExp;
  /** The phrase in lower case when it is plain ASCII, else null (see `mayHold`). */
  needle: string | null;
  /** Slot of the needle's first and last three characters (see `mayHold`), -1 when it is shorter. */
  head: number;
  tail: number;
}

const ASCII_ONLY = /^[\x00-\x7f]*$/;
const slot = (s: string, i: number) => ((s.charCodeAt(i) * 961 + s.charCodeAt(i + 1) * 31 + s.charCodeAt(i + 2)) & 0x3fff);
let loweredFrom = "";
let lowered = "";
/** `seen[slot]` is `round` when the current text holds three characters with that slot. */
const seen = new Uint32Array(0x4000);
let round = 0;

/**
 * False only when `text` cannot hold the phrase in any case. Without the "u" flag, "i" never lets a character outside
 * ASCII stand for an ASCII letter, so for an ASCII phrase every match shows up in the lower-cased text too. The first and
 * last three characters are looked up before the text is searched.
 */
function mayHold(text: string, { needle, head, tail }: PhrasePattern): boolean {
  if (needle === null) return true;
  if (text !== loweredFrom) {
    loweredFrom = text;
    lowered = text.toLowerCase();
    round++;
    for (let i = 0; i + 2 < lowered.length; i++) seen[slot(lowered, i)] = round;
  }
  if (head >= 0 && (seen[head] !== round || seen[tail] !== round)) return false;
  return lowered.includes(needle);
}

/** One compiled pattern per phrase, looked up by the phrase itself. */
function phrasePatterns(wrap: (escaped: string) => string, flags: string): (phrase: string) => PhrasePattern {
  const cache = new Map<string, PhrasePattern>();
  return (phrase) => {
    let p = cache.get(phrase);
    if (!p) {
      if (cache.size >= COMPILED_LIMIT) cache.clear();
      const needle = ASCII_ONLY.test(phrase) ? phrase.toLowerCase() : null;
      const long = needle !== null && needle.length >= 3;
      cache.set(phrase, (p = { re: new RegExp(wrap(escapeRegExp(phrase)), flags), needle, head: long ? slot(needle, 0) : -1, tail: long ? slot(needle, needle.length - 3) : -1 }));
    }
    return p;
  };
}

const NO_MATCHES = Object.freeze([]) as unknown as RegExpExecArray[];
/** `[...text.matchAll(re)]` without the copy of the pattern `matchAll` makes on every call. */
export function allMatches(text: string, re: RegExp): RegExpExecArray[] {
  re.lastIndex = 0;
  let m = re.exec(text);
  if (!m) return NO_MATCHES;
  const out: RegExpExecArray[] = [];
  for (; m; m = re.exec(text)) {
    out.push(m);
    if (m[0] === "") re.lastIndex += re.unicode && (text.codePointAt(re.lastIndex) ?? 0) > 0xffff ? 2 : 1;
  }
  return out;
}

const wholePhrase = phrasePatterns((p) => `(?<![\\w&])${p}(?![\\w&])`, "gi");
const wholeWord = phrasePatterns((p) => `(?<![\\w])${p}(?![\\w])`, "gi");
const wordOrPlural = phrasePatterns((p) => `(?<![\\w])${p}s?(?![\\w])`, "gi");
const between = phrasePatterns((p) => `\\b${p}\\b`, "gi");

/** Matches of `phrase` with no word character on either side. */
export function wordMatches(text: string, phrase: string): RegExpExecArray[] {
  const p = wholeWord(phrase);
  return mayHold(text, p) ? allMatches(text, p.re) : NO_MATCHES;
}

/** Matches of `phrase` or its plain plural with no word character on either side. */
export function pluralMatches(text: string, phrase: string): RegExpExecArray[] {
  const p = wordOrPlural(phrase);
  return mayHold(text, p) ? allMatches(text, p.re) : NO_MATCHES;
}

/** Matches of `phrase` between word boundaries. */
export function boundaryMatches(text: string, phrase: string): RegExpExecArray[] {
  const p = between(phrase);
  return mayHold(text, p) ? allMatches(text, p.re) : NO_MATCHES;
}

const NO_SPANS: Array<{ start: number; end: number }> = [];
/** Case-insensitive whole-phrase matches of `phrase` in `text`. */
export function findPhrase(text: string, phrase: string): ReadonlyArray<{ start: number; end: number }> {
  if (!phrase) return NO_SPANS;
  const p = wholePhrase(phrase);
  if (!mayHold(text, p)) return NO_SPANS;
  return allMatches(text, p.re).map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

/** Results per sentence, kept for the length of one check: proving a fix re-reads the sentences around it unchanged. */
const memos: Array<Map<string, unknown>> = [];
export function sentenceMemo<T>(): { get: (key: string, make: () => T) => T } {
  const map = new Map<string, unknown>();
  memos.push(map);
  return {
    get(key, make) {
      let v = map.get(key) as T | undefined;
      if (v === undefined) {
        if (map.size >= COMPILED_LIMIT) map.clear();
        map.set(key, (v = make()));
      }
      return v;
    },
  };
}
export function forgetSentences(): void {
  for (const m of memos) m.clear();
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

export function parseCount(word: string): number | undefined {
  const w = word.toLowerCase();
  if (/^\d+$/.test(w)) return Number(w);
  return NUMBER_WORDS[w];
}

/**
 * Invisible characters dropped before extraction: every Unicode format character (`\p{Cf}`: zero-width space and
 * joiners, U+2060, U+FEFF, soft hyphen, invisible operators, bidi controls, Mongolian vowel separator, tags) plus the
 * combining grapheme joiner U+034F. Left in, one of them inside "$289" splits the number in two.
 */
const INVISIBLE_CHARS = /^[\p{Cf}\u034F]$/u;
const SPACES_TO_NORMALIZE = /[\u00A0\u202F\u2007]/;

export interface NormalizedText {
  normalized: string;
  toOriginalOffset: (normOffset: number) => number;
  toOriginalSpan: (normStart: number, normEnd: number) => { start: number; end: number };
}

/**
 * Normalize compatibility characters (NFKC), strip invisible format characters (`INVISIBLE_CHARS`), and map
 * NBSP/narrow NBSP/figure space to a regular space.
 * Builds an offset map that maps any span in the normalized string back to original character offsets.
 */
export function normalizeTextWithOffsets(original: string): NormalizedText {
  if (lastNormalized?.original !== original) lastNormalized = { original, result: shortenSpaces(ASCII_ONLY.test(original) ? unchanged(original) : normalize(original)) };
  return lastNormalized.result;
}
let lastNormalized: { original: string; result: NormalizedText } | undefined;

/** The longest run of white space the extractors ever see. No layout needs more, and wording reads the same with less. */
export const MAX_SPACES = 32;
const LONG_SPACES = new RegExp(`\\s{${MAX_SPACES + 1},}`, "g");

/**
 * Cuts every run of white space to `MAX_SPACES` characters. Many patterns allow any amount of white space in several places
 * ("$189", spaces, "a night"), and matching those against thousands of spaces takes time that grows with the cube of the run:
 * 2,000 spaces after a price held a check for 6 seconds. A line break inside the part cut off is kept, because it ends a
 * sentence. Offsets still map to the original text.
 */
function shortenSpaces(whole: NormalizedText): NormalizedText {
  const runs = allMatches(whole.normalized, LONG_SPACES);
  if (!runs.length) return whole;
  let normalized = "";
  /** Where each kept piece starts in the shortened text and in the whole one. */
  const at: number[] = [];
  const from: number[] = [];
  const keep = (start: number, end: number) => {
    at.push(normalized.length);
    from.push(start);
    normalized += whole.normalized.slice(start, end);
  };
  let done = 0;
  for (const { index, 0: run } of runs) {
    const cut = index + MAX_SPACES - 1;
    const lineBreak = run.indexOf("\n", MAX_SPACES - 1);
    keep(done, cut);
    const last = lineBreak < 0 ? cut : index + lineBreak;
    keep(last, last + 1);
    done = index + run.length;
  }
  keep(done, whole.normalized.length);
  const inWhole = (offset: number) => {
    const p = lastAtOrBefore(at, offset);
    return from[p] + offset - at[p];
  };
  const toOriginalOffset = (offset: number) => whole.toOriginalOffset(inWhole(Math.max(0, offset)));
  return {
    normalized,
    toOriginalOffset,
    toOriginalSpan: (start, end) => {
      if (end <= start) return { start: toOriginalOffset(start), end: toOriginalOffset(start) };
      const last = inWhole(Math.min(normalized.length, end) - 1);
      return { start: toOriginalOffset(start), end: whole.toOriginalSpan(last, last + 1).end };
    },
  };
}

/** The last index whose value is at or before `offset`, in an ascending list. */
function lastAtOrBefore(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Plain ASCII text is already normalized: every offset is its own. */
function unchanged(original: string): NormalizedText {
  const toOriginalOffset = (n: number) => (n >= original.length ? original.length : Math.max(0, n));
  return {
    normalized: original,
    toOriginalOffset,
    toOriginalSpan: (from, to) => {
      const start = toOriginalOffset(from);
      const end = Math.min(original.length, to);
      return { start, end: to > from && end > 0 ? end : start };
    },
  };
}

const ASCII_RUN = /[\x00-\x7f]+/y;

function normalize(original: string): NormalizedText {
  let normalized = "";
  // One piece per run of ASCII, copied as is, and one per character other than that: where it starts in the normalized
  // text, where it starts and ends in the original, and whether offsets inside it map one to one.
  const at: number[] = [];
  const from: number[] = [];
  const to: number[] = [];
  const run: boolean[] = [];
  const piece = (text: string, start: number, end: number, ascii: boolean) => {
    at.push(normalized.length);
    from.push(start);
    to.push(end);
    run.push(ascii);
    normalized += text;
  };

  let i = 0;
  while (i < original.length) {
    ASCII_RUN.lastIndex = i;
    const ascii = ASCII_RUN.exec(original);
    if (ascii) {
      piece(ascii[0], i, (i += ascii[0].length), true);
      continue;
    }
    const code = original.charCodeAt(i);
    const start = i;
    i += code >= 0xd800 && code <= 0xdbff && i + 1 < original.length ? 2 : 1;
    const raw = original.slice(start, i);
    if (INVISIBLE_CHARS.test(raw)) continue;
    const n = raw.normalize("NFKC");
    const kept = SPACES_TO_NORMALIZE.test(n) ? " " : n;
    if (kept) piece(kept, start, i, false);
  }

  /** The piece that holds this offset of the normalized text. */
  const pieceAt = (offset: number) => lastAtOrBefore(at, offset);
  const toOriginalOffset = (normOffset: number): number => {
    if (normOffset >= normalized.length || !at.length) return original.length;
    const offset = Math.max(0, normOffset);
    const p = pieceAt(offset);
    return run[p] ? from[p] + offset - at[p] : from[p];
  };
  const toOriginalSpan = (normStart: number, normEnd: number): { start: number; end: number } => {
    const start = toOriginalOffset(normStart);
    const last = Math.min(normalized.length, normEnd) - 1;
    if (normEnd <= normStart || last < 0) return { start, end: start };
    const p = pieceAt(last);
    return { start, end: run[p] ? from[p] + last - at[p] + 1 : to[p] };
  };
  return { normalized, toOriginalOffset, toOriginalSpan };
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

/**
 * Currency codes copy may write beside an amount. Only USD and EUR are modelled (`Currency`); the rest must never be
 * read as either, so the safety net sends them to a person.
 */
const CURRENCY_CODES = "USD|EUR|GBP|CAD|AUD|NZD|JPY|CNY|RMB|HKD|SGD|CHF|MXN|INR|AED|SEK|NOK|DKK|ZAR|BRL";
/**
 * An amount of money in any currency: a currency symbol before or after the digits ("$289", "£240", "240 €", "240 US$",
 * "HK$240"), a currency code before or after them, or "dollars"/"euros" after them. The one pattern for "is there a price
 * here", shared by the claim-free safety net and the price-counting rules in lib/extract/rules.ts.
 */
export const ANY_PRICE_SOURCE = String.raw`\p{Sc}\s?\d|\b\d+(?:[.,]\d+)?\s?(?:[A-Z]{0,3}\p{Sc}|(?:${CURRENCY_CODES}|dollars|euros)\b)|\b(?:${CURRENCY_CODES})\s?\d`;
