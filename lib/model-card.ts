import { z } from "zod";
import { LINKING_MODES } from "@/lib/eval/modes";

/**
 * The model card for the fine-tuned linking model (data/model-card.json, shown at /model). A value that isn't measured
 * yet is the word "pending". The card holds counts and 95% ranges only: percentages, changes and every conclusion are
 * worked out here, so the page can't claim more than its numbers show.
 */

export const PENDING = "pending";
const orPending = <T extends z.ZodType>(schema: T) => z.union([z.literal(PENDING), schema]);
const text = z.string().trim().min(1);
const count = z.number().int().nonnegative();

/** Percent or percentage points, low to high. */
const Range = z.tuple([z.number(), z.number()]).refine(([low, high]) => low <= high, "a range runs from low to high");
export type Range = z.infer<typeof Range>;

/** Ranges are recorded to one decimal, so a value may sit a rounding step outside its own range. */
const within = (x: number, [low, high]: Range) => x >= low - 0.1 && x <= high + 0.1;
const percent = (k: number, n: number) => (n ? (100 * k) / n : 0);

const Side = z.object({ right: count, range: Range });

/** One test answered by the stock and the fine-tuned model: the same claims, the same prompt. */
const Result = z
  .object({
    claims: count.positive(),
    stock: Side,
    tuned: Side,
    /** 95% range of the change itself, in points, from resampling whole prompts for both models together. */
    changeRange: Range,
    /** Wrong claims a model accepted as matching a record: the error that would let a mistake through. */
    wrongAccepted: z.object({ of: count.positive(), stock: count, tuned: count }).optional(),
  })
  .superRefine((r, ctx) => {
    const issue = (path: string[], message: string) => ctx.addIssue({ code: "custom", path, message });
    for (const side of ["stock", "tuned"] as const) {
      if (r[side].right > r.claims) issue([side, "right"], "more right answers than claims");
      if (!within(percent(r[side].right, r.claims), r[side].range)) issue([side, "range"], "the range doesn't contain the result");
      if (r.wrongAccepted && r.wrongAccepted[side] > r.wrongAccepted.of) issue(["wrongAccepted", side], "more accepted than there were wrong claims");
    }
    if (!within(percent(r.tuned.right - r.stock.right, r.claims), r.changeRange)) issue(["changeRange"], "the range doesn't contain the change");
  });
export type Result = z.infer<typeof Result>;

const Comparison = z.object({ test: text, detail: text, result: orPending(Result) });
export type Comparison = z.infer<typeof Comparison>;

export const SETUP_LABEL = {
  method: "Method",
  data: "Training data",
  used: "Examples used",
  target: "Taught to write",
  time: "Training time",
} as const;

const Round = z.object({
  name: text,
  title: text,
  summary: text,
  setup: z.object({ method: orPending(text), data: orPending(text), used: orPending(text), target: orPending(text), time: orPending(text) }),
  comparisons: z.array(Comparison).min(1),
});
export type Round = z.infer<typeof Round>;

/** Counts for one way of running the checker. A row of <set>.totals.json (npm run eval:modes) can be pasted in as it is. */
const CheckerTotals = z
  .object({ planted: count, caught: count, verdictMatches: count, reasonMatches: count, correct: count, falseAlarms: count })
  .refine((t) => Math.max(t.caught, t.verdictMatches, t.reasonMatches) <= t.planted && t.falseAlarms <= t.correct, "more hits than claims");

/** A change between two runs with its 95% range, as <set>.totals.json writes it: shares of one, not points. */
const share = z.number().min(-1).max(1);
const Change = z.object({ change: share, low: share, high: share }).refine((c) => c.low <= c.change && c.change <= c.high, "the range doesn't contain the change");
export type Change = z.infer<typeof Change>;

type CheckerRows = Array<{ linking: string; passes: boolean; secondReader: boolean; totals: typeof PENDING | z.infer<typeof CheckerTotals> }>;

/** The whole checker's scores with fine-tuned and with stock linking, everything else equal, where both are measured. */
function linkingPairs(rows: CheckerRows) {
  return rows.flatMap(({ linking, totals: tuned, passes, secondReader }) => {
    const stock = rows.find((r) => r.linking === "stock" && r.passes === passes && r.secondReader === secondReader)?.totals;
    return linking === "tuned" && tuned !== PENDING && stock && stock !== PENDING ? [{ tuned, stock }] : [];
  });
}

/** Shares are written out in full, but a change rounded to a tenth of a point still counts as the same number. */
const sameShare = (a: number, b: number) => Math.abs(a - b) <= 0.00051;

const Checker = z
  .object({
    set: orPending(text),
    rows: z.array(z.object({ linking: z.enum(LINKING_MODES), passes: z.boolean(), secondReader: z.boolean(), totals: orPending(CheckerTotals) })).min(1),
    /** Fine-tuned against stock linking, everything else equal: the "comparedWith" entry of the fine-tuned row. */
    tunedAgainstStock: orPending(z.object({ caught: Change, falseAlarms: Change })),
  })
  // The page's conclusion comes from tunedAgainstStock, so it has to be the difference its own rows show.
  .refine(
    ({ rows, tunedAgainstStock: c }) =>
      c === PENDING ||
      linkingPairs(rows).some(
        ({ tuned, stock }) =>
          tuned.planted === stock.planted &&
          tuned.correct === stock.correct &&
          sameShare(c.caught.change, (percent(tuned.caught, tuned.planted) - percent(stock.caught, stock.planted)) / 100) &&
          sameShare(c.falseAlarms.change, (percent(tuned.falseAlarms, tuned.correct) - percent(stock.falseAlarms, stock.correct)) / 100),
      ),
    { path: ["tunedAgainstStock"], message: "not the difference between a fine-tuned row and the stock row beside it" },
  );

export const ModelCard = z.object({
  updated: z.iso.date(),
  model: z.object({ name: text, note: text }),
  rounds: z.array(Round).min(1),
  /** The whole checker scored with each linking model, on emails that played no part in the training. */
  checker: Checker,
  failures: z.array(z.object({ title: text, text })).min(1),
  limits: z.array(text).min(1),
});
export type ModelCard = z.infer<typeof ModelCard>;

/** The card, or the fields that are wrong. A broken card must not take the page down, and must not be shown in part. */
export function readModelCard(raw: unknown): { ok: true; card: ModelCard } | { ok: false; problems: string[] } {
  const parsed = ModelCard.safeParse(raw);
  if (parsed.success) return { ok: true, card: parsed.data };
  return { ok: false, problems: parsed.error.issues.map((i) => `${i.path.join(".") || "card"}: ${i.message}`) };
}

/** The blind set the whole checker was scored on, two ways: the rules alone, and with the local model and second reader. */
export interface LaterBlindSet {
  name: string;
  rules: z.infer<typeof CheckerTotals>;
  withReader: z.infer<typeof CheckerTotals>;
}

/** Null when the card is broken or a row isn't measured, so a page shows both results or neither. */
export function laterBlindSet(raw: unknown): LaterBlindSet | null {
  const read = readModelCard(raw);
  if (!read.ok) return null;
  const { set, rows } = read.card.checker;
  const rules = rows.find((r) => r.linking === "none" && !r.passes && !r.secondReader)?.totals;
  const withReader = rows.find((r) => r.linking === "stock" && r.passes && r.secondReader)?.totals;
  if (set === PENDING || !rules || rules === PENDING || !withReader || withReader === PENDING) return null;
  return { name: set.split(":")[0].replace(/^Blind/, "blind"), rules, withReader };
}

/** What a change shows. "unclear": its 95% range includes no change at all, whichever way the number points. */
export type Outcome = "pending" | "better" | "worse" | "unclear";

export function outcomeOf(range: Range, better: "higher" | "lower" = "higher"): Exclude<Outcome, "pending"> {
  const [low, high] = better === "higher" ? range : [-range[1], -range[0]];
  return low > 0 ? "better" : high < 0 ? "worse" : "unclear";
}

/** A comparison's percentages, change and outcome. */
export function measure(r: Result) {
  const stock = percent(r.stock.right, r.claims);
  const tuned = percent(r.tuned.right, r.claims);
  return { stock, tuned, change: tuned - stock, outcome: outcomeOf(r.changeRange) };
}

export const comparisonOutcome = (c: Comparison): Outcome => (c.result === PENDING ? "pending" : outcomeOf(c.result.changeRange));

const tally = (round: Round) => {
  const n: Record<Outcome, number> = { pending: 0, better: 0, worse: 0, unclear: 0 };
  for (const c of round.comparisons) n[comparisonOutcome(c)] += 1;
  return { ...n, total: round.comparisons.length };
};

const tests = (n: number) => `${n} ${n === 1 ? "test" : "tests"}`;
const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/** A round in one sentence, from its numbers: "Round 1: worse on 1 test and no clear difference on 3 tests." */
export function roundSentence(round: Round): string {
  const t = tally(round);
  if (t.pending === t.total) return `${round.name} is not measured yet.`;
  const parts = [
    t.better && `better than the stock model on ${tests(t.better)}`,
    t.worse && `worse on ${tests(t.worse)}`,
    t.unclear && `no clear difference on ${tests(t.unclear)}`,
    t.pending && `still pending on ${tests(t.pending)}`,
  ].filter((p): p is string => Boolean(p));
  return `${round.name}: ${list(parts)}.`;
}

/** The answer the page opens with, from the latest round alone, which it names. */
export function headline(card: ModelCard): string {
  const round = card.rounds[card.rounds.length - 1];
  const t = tally(round);
  if (t.pending === t.total) return `${round.name} has no result yet`;
  if (t.pending) return `${round.name} is only partly measured`;
  const said = `In ${round.name.toLowerCase()}, fine-tuning`;
  if (t.better && t.worse) return `${said} helped on some tests and hurt on others`;
  if (t.worse) return `${said} made linking worse`;
  if (!t.better) return `${said} did not help`;
  return t.better === t.total ? `${said} helped on every linking test` : `${said} helped on ${t.better} of ${t.total} linking tests`;
}

/** Whether better linking made a better checker, which is the question that matters. */
export function checkerSentence(card: ModelCard): string {
  const c = card.checker.tunedAgainstStock;
  if (c === PENDING) {
    return linkingPairs(card.checker.rows).length
      ? "The whole checker has been scored with both linking models, but the range of the difference is still pending."
      : "The effect on the whole checker is not measured yet.";
  }
  const caught = outcomeOf([c.caught.low, c.caught.high]);
  const alarms = outcomeOf([c.falseAlarms.low, c.falseAlarms.high], "lower");
  const what =
    caught === "unclear" && alarms === "unclear"
      ? "made no clear difference to the mistakes caught or to false alarms"
      : `${{ better: "caught more mistakes", worse: "caught fewer mistakes", unclear: "made no clear difference to the mistakes caught" }[caught]} and ${{ better: "raised fewer false alarms", worse: "raised more false alarms", unclear: "made no clear difference to false alarms" }[alarms]}`;
  return `In the whole checker, compared with the stock model, the fine-tuned model ${what}.`;
}
