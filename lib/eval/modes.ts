import type { Registry } from "@/lib/domain/registry";
import { staticRegistry } from "@/lib/domain/registry";
import type { Claim, LinkProposal, SecondReading } from "@/lib/domain/schemas";
import { addLinkSummary, linkNoSourceClaims, NO_LINK_TOTALS, type LinkSummary, type LinkTotals } from "@/lib/link";
import { llmModel, TUNED_LINK_MODEL_NAME } from "@/lib/llm/config";
import { llmSecondReading } from "@/lib/llm/second-reader";
import { llmCheckClaims } from "@/lib/llm/triage";
import { checkEmail } from "@/lib/pipeline";
import type { CorpusItem } from "./corpus";
import { expectedReasonMatches, mostSevereVerdictMatches, scoreEmail, summarize, type EmailResult, type Metrics } from "./harness";
import { mulberry32, wilson } from "./stats";

/**
 * The same emails scored several ways side by side: rules alone, rules with source linking by the stock model, and by the
 * fine-tuned model, each with or without the second reader (scripts/eval-modes.ts). Every row comes from the same scorer
 * (lib/eval/harness.ts); only what the models contribute differs.
 */

/** "stock-tuned-prompt" asks the stock model with the fine-tuned model's prompt, to tell the training from the prompt. */
export const LINKING_MODES = ["none", "stock", "tuned", "stock-tuned-prompt"] as const;
export type LinkingMode = (typeof LINKING_MODES)[number];

const LINKING_LABEL: Record<Exclude<LinkingMode, "none">, string> = {
  stock: "linking (stock model)",
  tuned: "linking (fine-tuned model)",
  "stock-tuned-prompt": "linking (stock model, fine-tuned prompt)",
};

/** What ran, in words: "Rules only", "Rules + AI passes + linking (stock model) + second reader". */
export function rowLabel(t: Pick<ModeTotals, "linking" | "passes" | "secondReader">): string {
  const extra = [t.passes && "AI passes", t.linking !== "none" && LINKING_LABEL[t.linking], t.secondReader && "second reader"].filter(Boolean);
  return extra.length ? ["Rules", ...extra].join(" + ") : "Rules only";
}

/** One row of totals: counts only, no email text. The model card (data/model-card.json) holds rows of this shape. */
export interface ModeTotals {
  linking: LinkingMode;
  /** The app's other AI passes (extraction and sentence pass, stock model) ran first, as they do in the app. */
  passes: boolean;
  secondReader: boolean;
  emails: number;
  planted: number;
  caught: number;
  /** Caught, with any flag on it carrying the expected verdict. */
  verdictMatches: number;
  /** Caught, with the most severe flag on it carrying the expected verdict. */
  worstVerdictMatches: number;
  /** Caught, with a flag carrying the expected reason. Counted apart from the verdict: one can be right without the other. */
  reasonMatches: number;
  correct: number;
  falseAlarms: number;
  otherFlags: number;
}

export function modeTotals(linking: LinkingMode, passes: boolean, emails: EmailResult[]): ModeTotals {
  const m = summarize(emails);
  return {
    linking,
    passes,
    secondReader: emails.some((e) => e.secondReader),
    emails: m.emails,
    planted: m.plantedTotal,
    caught: m.caught,
    verdictMatches: m.caughtCorrectVerdict,
    worstVerdictMatches: mostSevereVerdictMatches(emails),
    reasonMatches: expectedReasonMatches(emails),
    correct: m.correctTotal,
    falseAlarms: m.falsePositives,
    otherFlags: m.unlabeledFlags,
  };
}

/** Run `fn` over the items, at most `limit` at a time, keeping their order. */
export async function pool<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

/** What the stock model contributes to one email whatever the linking mode, so it is asked once and shared by every row. */
interface Prepared {
  claims: Claim[];
  reading?: SecondReading;
}

export interface ModeRow {
  totals: ModeTotals;
  metrics: Metrics;
  emails: EmailResult[];
  /** Null for the rules-only row. */
  links: LinkTotals | null;
}

/** The two AI passes are counted apart: when one fails the other's claims are still scored, but the run is not complete. */
export interface Failures {
  extraction: number;
  sentencePass: number;
  reading: number;
  linking: Partial<Record<LinkingMode, number>>;
}

export const failedAnswers = (f: Failures): number => f.extraction + f.sentencePass + f.reading + Object.values(f.linking).reduce((n, x) => n + x, 0);

export interface ModesResult {
  rows: ModeRow[];
  /** Emails that missed a model answer, by the step that failed; each was scored without that step's contribution. */
  failures: Failures;
  /** Distinct reasons for those failures, never any email text. */
  errors: string[];
}

export interface ModesOptions {
  modes: LinkingMode[];
  passes?: boolean;
  reader?: boolean;
  concurrency?: number;
  registry?: Registry;
  /** Set while the fine-tuned model answers, so two adapters served under one name never share cached answers. */
  tunedCacheTag?: string;
  onProgress?: (what: string) => void;
}

/** Point the linking step at one mode's model (lib/llm/config.ts reads the environment), run, and restore it. */
async function withLinkModel<T>(mode: LinkingMode, tag: string | undefined, run: () => Promise<T>): Promise<T> {
  const before = { model: process.env.CLAIMCHECK_LINK_MODEL, tag: process.env.CLAIMCHECK_LLM_CACHE_TAG, link: process.env.CLAIMCHECK_LINK };
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  const tuned = before.model?.trim() || TUNED_LINK_MODEL_NAME;
  process.env.CLAIMCHECK_LINK_MODEL = mode === "tuned" ? tuned : mode === "stock-tuned-prompt" ? llmModel() : "";
  delete process.env.CLAIMCHECK_LINK;
  if (mode === "tuned" && tag) process.env.CLAIMCHECK_LLM_CACHE_TAG = tag;
  try {
    return await run();
  } finally {
    restore("CLAIMCHECK_LINK_MODEL", before.model);
    restore("CLAIMCHECK_LLM_CACHE_TAG", before.tag);
    restore("CLAIMCHECK_LINK", before.link);
  }
}

export async function runModes(items: CorpusItem[], opts: ModesOptions): Promise<ModesResult> {
  const { modes, passes = false, reader = false, concurrency = 4, registry = staticRegistry, onProgress } = opts;
  const failures: Failures = { extraction: 0, sentencePass: 0, reading: 0, linking: {} };
  const errors = new Set<string>();
  const failed = (error: string) => errors.add(error);

  if (passes || reader) onProgress?.([passes && "extraction and sentence pass", reader && "second reader"].filter(Boolean).join(" + "));
  const prepared = await pool(items, concurrency, async ({ email }): Promise<Prepared> => {
    const [ex, second] = await Promise.all([
      passes ? llmCheckClaims(email.email, email.campaign, registry) : null,
      reader ? llmSecondReading(email.email, email.campaign, registry) : null,
    ]);
    if (ex && !ex.ok) {
      failures.extraction += 1;
      failures.sentencePass += 1;
      failed(ex.error);
    } else if (ex) {
      for (const step of ["extraction", "sentencePass"] as const) {
        const ran = ex.value[step];
        if (ran.ok) continue;
        failures[step] += 1;
        failed(ran.error);
      }
    }
    if (second && !second.ok) {
      failures.reading += 1;
      failed(second.error);
    }
    return { claims: ex?.ok ? ex.value.claims : [], ...(second?.ok ? { reading: second.value } : {}) };
  });

  const rows: ModeRow[] = [];
  const addRow = (totals: Pick<ModeTotals, "linking" | "passes" | "secondReader">, emails: EmailResult[], links: LinkTotals | null) =>
    // The row is named for what ran, also when every one of its model calls failed.
    rows.push({ totals: { ...modeTotals(totals.linking, totals.passes, emails), secondReader: totals.secondReader }, metrics: summarize(emails), emails, links });
  // With the AI passes on, no mode is rules alone, so that row is added as the baseline.
  if (passes) addRow({ linking: "none", passes: false, secondReader: false }, items.map((item) => scoreEmail(item, registry)), null);
  for (const mode of modes) {
    let links: LinkProposal[][] = items.map(() => []);
    let totals: LinkTotals | null = null;
    if (mode !== "none") {
      onProgress?.(rowLabel({ linking: mode, passes, secondReader: false }));
      const runs = await withLinkModel(mode, opts.tunedCacheTag, () =>
        pool(items, concurrency, ({ email }, i) => linkNoSourceClaims(email.email, email.campaign, registry, checkEmail(email.email, email.campaign, registry, prepared[i].claims))),
      );
      const bad = runs.flatMap((r) => (r.summary.error ? [r.summary.error] : []));
      failures.linking[mode] = bad.length;
      bad.forEach(failed);
      links = runs.map((r) => r.proposals);
      totals = runs.reduce((t: LinkTotals, r: { summary: LinkSummary }) => addLinkSummary(t, r.summary), NO_LINK_TOTALS);
    }
    for (const withReader of reader ? [false, true] : [false]) {
      const emails = items.map((item, i) =>
        scoreEmail(item, registry, prepared[i].claims, {
          ...(links[i].length ? { links: links[i] } : {}),
          ...(withReader && prepared[i].reading ? { secondReader: prepared[i].reading } : {}),
        }),
      );
      addRow({ linking: mode, passes, secondReader: withReader }, emails, totals);
    }
  }
  return { rows, failures, errors: [...errors].sort() };
}

export interface Change {
  /** Difference in rate, b minus a. */
  change: number;
  low: number;
  high: number;
}

/**
 * The change in a rate between two rows over the same emails, with a 95% range from resampling whole emails (10,000 draws,
 * fixed seed). Statements in one email are not independent, and both rows are resampled together, so the range describes
 * the difference itself. A range that includes 0 means the set does not show a change.
 */
export function pairedChange(a: EmailResult[], b: EmailResult[], count: (e: EmailResult) => { k: number; n: number }, draws = 10_000, seed = 42): Change {
  const pairs = a.map((e, i) => ({ a: count(e), b: count(b[i]) }));
  const rate = (picked: typeof pairs) => {
    const sum = picked.reduce((s, p) => ({ ak: s.ak + p.a.k, an: s.an + p.a.n, bk: s.bk + p.b.k, bn: s.bn + p.b.n }), { ak: 0, an: 0, bk: 0, bn: 0 });
    return (sum.bn ? sum.bk / sum.bn : 0) - (sum.an ? sum.ak / sum.an : 0);
  };
  if (!pairs.length) return { change: 0, low: 0, high: 0 };
  const next = mulberry32(seed);
  const samples = Float64Array.from({ length: draws }, () => rate(pairs.map(() => pairs[Math.floor(next() * pairs.length)]))).sort();
  return { change: rate(pairs), low: samples[Math.floor(0.025 * (draws - 1))], high: samples[Math.ceil(0.975 * (draws - 1))] };
}

export const caughtOf = (e: EmailResult) => ({ k: e.planted.filter((p) => p.caught).length, n: e.planted.length });
export const falseAlarmsOf = (e: EmailResult) => ({ k: e.correct.filter((c) => c.falsePositive).length, n: e.correct.length });

/**
 * The comparisons worth making for a row, by the row it is compared with: rules only; the same row without the second
 * reader; and, for the fine-tuned model, the same row with the stock model (what the training changed).
 */
export function comparisons(row: ModeRow, rows: ModeRow[]): Array<{ from: string; caught: Change; falseAlarms: Change }> {
  const same = (over: Partial<ModeTotals>) => rows.find((r) => (["linking", "passes", "secondReader"] as const).every((k) => r.totals[k] === { ...row.totals, ...over }[k]));
  const bases = [
    rows.find((r) => rowLabel(r.totals) === "Rules only"),
    row.totals.secondReader ? same({ secondReader: false }) : undefined,
    row.totals.linking === "tuned" ? same({ linking: "stock" }) : undefined,
    row.totals.linking === "tuned" ? same({ linking: "stock-tuned-prompt" }) : undefined,
  ];
  return [...new Set(bases)].flatMap((b) =>
    b && b !== row ? [{ from: rowLabel(b.totals), caught: pairedChange(b.emails, row.emails, caughtOf), falseAlarms: pairedChange(b.emails, row.emails, falseAlarmsOf) }] : [],
  );
}

/** What the second reader added over the same row without it, in counts. */
export function readerAdded(emails: EmailResult[]) {
  const sum = (f: (e: EmailResult) => number) => emails.reduce((n, e) => n + f(e), 0);
  const only = (p: EmailResult["planted"][number]) => p.question && !p.actualReasons.length;
  const newAlarm = (c: EmailResult["correct"][number]) => c.question && (c.actual === "PASS" || c.actual === "MISSED");
  return {
    questions: sum((e) => e.secondReader?.questions ?? 0),
    agreements: sum((e) => e.secondReader?.agreements ?? 0),
    unusable: sum((e) => e.secondReader?.unusable ?? 0),
    /** Planted mistakes a question touches, and those where one named a problem type that fits the mistake. */
    asked: sum((e) => e.planted.filter((p) => p.question).length),
    askedFitting: sum((e) => e.planted.filter((p) => p.fits).length),
    /** Planted mistakes no rule or linked record flagged, caught by a question; and those with a fitting problem type. */
    newlyCaught: sum((e) => e.planted.filter(only).length),
    newlyCaughtFitting: sum((e) => e.planted.filter((p) => only(p) && p.fits).length),
    /** Correct claims nothing else flagged, questioned. */
    newFalseAlarms: sum((e) => e.correct.filter(newAlarm).length),
    /** Those of them questioned only in the same breath as a real mistake. A gentler count would leave them out. */
    besideCatch: sum((e) => e.correct.filter((c) => newAlarm(c) && c.besideCatch).length),
    elsewhere: sum((e) => e.unlabeledFlags.filter((f) => f.reasonCode === "SECOND_READER").length),
  };
}

/** Totals with their 95% Wilson ranges, for printing. */
export const rate = (k: number, n: number) => wilson(k, n);
