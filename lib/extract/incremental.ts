import type { Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, EmailDraft, EmailPart, Source } from "@/lib/domain/schemas";
import { continuesPrevious } from "./detail-net";
import { extractClaims, extractPart, isListLine, PARTS } from "./rules";
import { findPhrase, normalizeTextWithOffsets, splitSentences } from "./text";

/**
 * Incremental extraction: the claims of an edited email, computed by re-reading only the text around the edit.
 *
 * Every suggested fix is proved by applying it and checking the edited email again (lib/verify/fix.ts). Extracting the
 * whole email for each fix made a check quadratic: about 5 seconds for a 20,000-character body with 200 fixes. A fix
 * changes one sentence, and an extractor looks at most a few words past its own sentence, so the rest of the email's
 * claims are the ones already known, moved by the length of the edit.
 *
 * The result is exactly what `extractClaims` returns for the edited email, not an approximation:
 *  - text is cut only where no extractor looks across: before a sentence that neither continues the one before it ("It
 *    leaves every hour") nor belongs to a list whose heading sets its month ("King: $159"), and never into pieces
 *    shorter than the longest span an extractor reads past a match;
 *  - the chunk on each side of the edit is extracted again too, with one more chunk around it as context, and must
 *    give back the claims it had. If it doesn't, the edit reached further than expected and the whole email is extracted;
 *  - the one email-wide input, the single offer an email names, is recomputed for the edit; a change to it also means a
 *    full extraction.
 * tests/verify/incremental.test.ts holds it to a full extraction over the corpora's fixes and random edits.
 */

/** Longer than any span an extractor reads past its match (60 characters, or a phrase of a few words). */
const MIN_CHUNK = 200;

interface Chunk {
  start: number;
  end: number;
  /** Index, within the part, of the chunk's first sentence. */
  firstSentence: number;
}

interface IndexedPart {
  text: string;
  chunks: Chunk[];
  /** Claims by the chunk they start in, as indices into the base claims. */
  claimsIn: number[][];
  claims: number[];
}

const sentenceStarts = (text: string) => {
  const { normalized, toOriginalOffset } = normalizeTextWithOffsets(text);
  const sentences = splitSentences(normalized);
  return sentences.map((s) => ({ at: toOriginalOffset(s.start), text: s.text, splitsCharacter: s.start > 0 && toOriginalOffset(s.start - 1) === toOriginalOffset(s.start) }));
};

function chunksOf(text: string): Chunk[] {
  const chunks: Chunk[] = [];
  let start = 0;
  let firstSentence = 0;
  sentenceStarts(text).forEach((s, i) => {
    if (s.at - start < MIN_CHUNK || s.splitsCharacter || continuesPrevious(s.text) || isListLine(s.text)) return;
    chunks.push({ start, end: s.at, firstSentence });
    start = s.at;
    firstSentence = i;
  });
  chunks.push({ start, end: text.length, firstSentence });
  return chunks;
}

/** Last chunk that starts at or before `offset`. */
function chunkAt(chunks: Chunk[], offset: number): number {
  let i = chunks.length - 1;
  while (i > 0 && chunks[i].start > offset) i--;
  return i;
}

function moved(c: Claim, by: number, sentences: number): Claim {
  if (!by && !sentences) return c;
  const start = c.start + by;
  const end = c.end + by;
  const v = c.value;
  return {
    ...c,
    id: `${c.part}-${start}-${end}`,
    start,
    end,
    sentenceId: `${c.part}:${Number(c.sentenceId.slice(c.part.length + 1)) + sentences}`,
    value: v.kind === "feature" && v.context ? { ...v, context: { start: v.context.start + by, end: v.context.end + by } } : v,
  };
}

const sameClaim = (a: Claim, b: Claim) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The offers an email names, kept per chunk so an edit re-reads only its own window. */
class OfferMentions {
  private readonly terms: Array<{ id: string; terms: string[] }>;
  /** A term that itself holds a sentence break could straddle a cut; such a registry gets a full search. */
  readonly local: boolean;

  constructor(sources: Source[]) {
    this.terms = sources.flatMap((s) => (s.claimType === "offer" ? [{ id: s.id, terms: s.matchTerms }] : []));
    this.local = this.terms.every((t) => t.terms.every((x) => splitSentences(x).length <= 1));
  }

  in(text: string): Set<string> {
    return new Set(this.terms.filter((t) => t.terms.some((x) => findPhrase(text, x).length)).map((t) => t.id));
  }

  /** In registry order, as the extractor lists them. */
  ordered(ids: Set<string>): string[] {
    return this.terms.filter((t) => ids.has(t.id)).map((t) => t.id);
  }
}

const only = (ids: string[]) => (ids.length === 1 ? ids[0] : undefined);

export interface EditedClaims {
  claims: Claim[];
  /** For each claim, the index of the base claim it is unchanged from, or -1 when its text was extracted again. */
  origin: number[];
  /** How many characters were extracted again. */
  read: number;
}

export class IncrementalExtractor {
  private readonly parts: Record<EmailPart, IndexedPart>;
  private readonly offers: OfferMentions;
  private readonly offersIn: Record<EmailPart, Array<Set<string>>>;
  private readonly offerIds: string[];

  /** `base` must be `extractClaims(draft, { campaign, registry })`. */
  constructor(
    private readonly draft: EmailDraft,
    private readonly base: Claim[],
    private readonly campaign: Campaign,
    private readonly registry: Registry,
  ) {
    this.offers = new OfferMentions(registry.sources);
    const index = (part: EmailPart): IndexedPart => {
      const text = draft[part];
      const chunks = chunksOf(text);
      const claimsIn: number[][] = chunks.map(() => []);
      const claims: number[] = [];
      base.forEach((c, i) => {
        if (c.part !== part) return;
        claims.push(i);
        claimsIn[chunkAt(chunks, c.start)].push(i);
      });
      return { text, chunks, claimsIn, claims };
    };
    this.parts = { subject: index("subject"), preheader: index("preheader"), body: index("body") };
    const mentions = (part: EmailPart) => this.parts[part].chunks.map((c) => this.offers.in(draft[part].slice(c.start, c.end)));
    this.offersIn = { subject: mentions("subject"), preheader: mentions("preheader"), body: mentions("body") };
    this.offerIds = this.offers.ordered(new Set(PARTS.flatMap((p) => this.offersIn[p].flatMap((s) => [...s]))));
  }

  extract(edited: EmailDraft): EditedClaims {
    return (this.offers.local && this.around(edited)) || this.full(edited);
  }

  private full(edited: EmailDraft): EditedClaims {
    const claims = extractClaims(edited, { campaign: this.campaign, registry: this.registry });
    return { claims, origin: claims.map(() => -1), read: PARTS.reduce((n, part) => n + edited[part].length, 0) };
  }

  private around(edited: EmailDraft): EditedClaims | null {
    const out: EditedClaims = { claims: [], origin: [], read: 0 };
    const windows = PARTS.map((part) => (edited[part] === this.draft[part] ? null : this.window(part, edited[part])));

    // An offer condition ("two-night minimum") belongs to the one offer an email names, wherever it names it.
    const named = new Set<string>();
    PARTS.forEach((part, p) => {
      const w = windows[p];
      this.offersIn[part].forEach((ids, i) => {
        if (!w || i < w.from || i >= w.to) ids.forEach((id) => named.add(id));
      });
      if (w) this.offers.in(w.text).forEach((id) => named.add(id));
    });
    const emailOfferIds = this.offers.ordered(named);
    if (only(emailOfferIds) !== only(this.offerIds)) return null;

    const keep = (indices: number[], by: number, sentences: number) => {
      for (const i of indices) {
        out.claims.push(moved(this.base[i], by, sentences));
        out.origin.push(i);
      }
    };
    for (const [p, part] of PARTS.entries()) {
      const { chunks, claimsIn, claims } = this.parts[part];
      const w = windows[p];
      if (!w) {
        keep(claims, 0, 0);
        continue;
      }
      out.read += w.text.length;
      const offset = chunks[w.from].start;
      const sentences = chunks[w.from].firstSentence;
      const fresh = extractPart(w.text, part, { campaign: this.campaign, registry: this.registry, emailOfferIds }).map((c) => moved(c, offset, sentences));

      // Chunks of the window outside the edit: [from, first) before it and [last + 1, to) after it. The outermost one is
      // only context (its own surroundings were cut off); the one next to the edit must not have changed.
      const editStart = chunks[w.first].start;
      const editEnd = w.last + 1 < chunks.length ? chunks[w.last + 1].start + w.grew : Infinity;
      const afterSentences = w.sentences - ((chunks[w.to]?.firstSentence ?? this.sentenceCount(part)) - sentences);
      const sameAs = (indices: number[], by: number, s: number, got: Claim[]) => indices.length === got.length && indices.every((i, k) => sameClaim(moved(this.base[i], by, s), got[k]));
      if (w.first > 0) {
        const c = chunks[w.first - 1];
        if (!sameAs(claimsIn[w.first - 1], 0, 0, fresh.filter((x) => x.start >= c.start && x.start < editStart))) return null;
      }
      if (w.last + 1 < chunks.length) {
        const c = chunks[w.last + 1];
        if (!sameAs(claimsIn[w.last + 1], w.grew, afterSentences, fresh.filter((x) => x.start >= editEnd && x.start < c.end + w.grew))) return null;
      }

      for (let i = 0; i < w.first; i++) keep(claimsIn[i], 0, 0);
      for (const c of fresh) {
        if (c.start < editStart || c.start >= editEnd) continue;
        out.claims.push(c);
        out.origin.push(-1);
      }
      for (let i = w.last + 1; i < chunks.length; i++) keep(claimsIn[i], w.grew, afterSentences);
    }
    return out;
  }

  private readonly counts = new Map<EmailPart, number>();
  private sentenceCount(part: EmailPart): number {
    let n = this.counts.get(part);
    if (n === undefined) this.counts.set(part, (n = sentenceStarts(this.parts[part].text).length));
    return n;
  }

  /** The chunks an edit of `part` touched, [first, last], and the text to read again: those plus two on each side, [from, to). */
  private window(part: EmailPart, after: string) {
    const { text: before, chunks } = this.parts[part];
    let prefix = 0;
    while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
    let suffix = 0;
    while (suffix < before.length - prefix && suffix < after.length - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
    // Whether a sentence ends at a chunk's start is decided by the few characters before it ("Dec. 18"), so an edit that
    // stops just short of a chunk counts as touching it.
    let end = before.length - suffix;
    while (end < before.length && /\s/.test(before[end])) end++;
    const first = chunkAt(chunks, Math.max(0, prefix - 1));
    const last = chunkAt(chunks, end + 8);
    const from = Math.max(0, first - 2);
    const to = Math.min(chunks.length, last + 3);
    const grew = after.length - before.length;
    const text = after.slice(chunks[from].start, to < chunks.length ? chunks[to].start + grew : after.length);
    return { first, last, from, to, grew, text, sentences: sentenceStarts(text).length };
  }
}
