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
