import { z } from "zod";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import { SecondReaderProblem, type Campaign, type EmailDraft, type SecondReaderReport, type SecondReading } from "@/lib/domain/schemas";
import { secondReaderMessages, type ReaderInput, type ReaderSentence } from "@/lib/second-reader/prompt";
import { readerInput } from "@/lib/second-reader/records";
import type { LlmResult } from "./client";
import { llmModel, secondReaderEffort, secondReaderEnabled } from "./config";
import { vllmJson } from "./vllm";

/**
 * The second reader, the model's half: one call per check, in which a stock local model (not one trained for this work)
 * reads the whole email against the dated records and reports statements that look wrong. The other model steps read one
 * sentence or one claim at a time; this one can notice that two parts of an email don't fit together.
 *
 * It only proposes. A report counts only if its quote is really in the email, and what is shown is the email's own words,
 * a problem type from a fixed list and the text of registry records, never prose the model wrote. What a report then means
 * is decided by rules in lib/second-reader/notes.ts, which can add a note but not touch a verdict.
 */

/** Output budget, reasoning included; the same as in the evaluation. */
export const SECOND_READER_MAX_TOKENS = 12_000;

const Answer = z.object({ problems: z.array(z.unknown()).max(200) });

/** One entry, read tolerantly: a number as text, one key instead of a list, "Not valid" for "not_valid". */
const Entry = z.object({
  n: z.coerce.number().int().catch(0),
  quote: z.string(),
  problem: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase().replace(/[\s-]+/g, "_") : v), SecondReaderProblem),
  keys: z.preprocess((v) => (Array.isArray(v) ? v.filter((k) => typeof k === "string") : typeof v === "string" ? [v] : []), z.array(z.string())),
});

interface Word {
  text: string;
  start: number;
  end: number;
}

/** Words and figures with their places. Case, spacing, punctuation and quote style don't matter to a match; words do. */
function words(text: string): Word[] {
  return [...text.matchAll(/[\p{L}\p{N}$€£%]+/gu)].map((m) => ({ text: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
}

/** Every place the quote's words stand, in order and unbroken, in the text. */
function placesOf(quote: Word[], text: string): Array<{ start: number; end: number }> {
  const w = words(text);
  const out: Array<{ start: number; end: number }> = [];
  for (let i = 0; quote.length && i + quote.length <= w.length; i++) {
    if (quote.every((q, j) => q.text === w[i + j].text)) out.push({ start: w[i].start, end: w[i + quote.length - 1].end });
  }
  return out;
}

/**
 * Where a quote is in the email: in the sentence the model named or, if it miscounted, in the one other place these words
 * stand. Null when they are nowhere, or in several places so that it is unclear which was meant.
 */
function locate(quote: string, n: number, draft: EmailDraft, sentences: ReaderSentence[]): { sentence: ReaderSentence; start: number; end: number } | null {
  const q = words(quote);
  if (!q.length) return null;
  const named = sentences.find((s) => s.n === n);
  const there = named && placesOf(q, named.text)[0];
  if (there) return { sentence: named, start: named.start + there.start, end: named.start + there.end };
  const parts = [...new Set(sentences.map((s) => s.part))];
  const all = parts.flatMap((part) => placesOf(q, draft[part]).map((p) => ({ part, ...p })));
  if (all.length !== 1) return null;
  const [hit] = all;
  const sentence = sentences.find((s) => s.part === hit.part && hit.start >= s.start && hit.start < s.end);
  return sentence ? { sentence, start: hit.start, end: hit.end } : null;
}

/** The model's entries as stored reports: located, with known records only, and one report per place and problem. */
export function readerReports(problems: unknown[], draft: EmailDraft, input: ReaderInput): { reports: SecondReaderReport[]; unusable: number } {
  const records = new Map(input.records.map((r) => [r.key, r]));
  const reports: SecondReaderReport[] = [];
  let unusable = 0;
  for (const p of problems) {
    const entry = Entry.safeParse(p);
    const at = entry.success ? locate(entry.data.quote, entry.data.n, draft, input.sentences) : null;
    if (!entry.success || !at) {
      unusable += 1;
      continue;
    }
    const cited = [...new Set(entry.data.keys.map((k) => k.trim().toUpperCase()))].flatMap((k) => {
      const r = records.get(k);
      return r ? [{ key: r.key, ...(r.sourceId ? { sourceId: r.sourceId } : {}), text: r.text }] : [];
    });
    const same = reports.find((r) => r.part === at.sentence.part && r.start === at.start && r.end === at.end && r.problem === entry.data.problem);
    if (same) same.records.push(...cited.filter((c) => !same.records.some((r) => r.key === c.key)));
    else
      reports.push({
        part: at.sentence.part,
        start: at.start,
        end: at.end,
        text: draft[at.sentence.part].slice(at.start, at.end),
        sentence: at.sentence.text,
        problem: entry.data.problem,
        records: cited,
      });
  }
  const order = { subject: 0, preheader: 1, body: 2 } as const;
  return { reports: reports.sort((a, b) => order[a.part] - order[b.part] || a.start - b.start), unusable };
}

/** Read one email. `model` names another model on the same server (the evaluation only); default, the stock model. */
export async function llmSecondReading(draft: EmailDraft, campaign: Campaign, registry: Registry = staticRegistry, opts: { model?: string } = {}): Promise<LlmResult<SecondReading>> {
  if (!secondReaderEnabled()) return { ok: false, error: "the second reader is off" };
  const model = opts.model ?? llmModel();
  const input = readerInput(draft, campaign, registry);
  if (!input.sentences.length) return { ok: true, value: { model, reports: [], unusable: 0, dismissals: [] } };
  const r = await vllmJson(Answer, secondReaderMessages(input), { model, maxTokens: SECOND_READER_MAX_TOKENS, effort: secondReaderEffort() });
  if (!r.ok) return r;
  return { ok: true, value: { model, ...readerReports(r.value.problems, draft, input), dismissals: [] } };
}

/** The note shown under the check when the second reader did not answer. `carried`: questions kept from an earlier check. */
export function secondReaderModeNote(error: string, carried = 0): string {
  return `Second reader unavailable (${error}); this check ran without it.${carried ? ` ${carried === 1 ? "The question" : "The questions"} from the last check of this text still ${carried === 1 ? "stands" : "stand"}.` : ""}`;
}
