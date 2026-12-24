import { z } from "zod";
import { outcomeOf, PENDING } from "@/lib/model-card";

/**
 * Round 3 of the model card: small models fine-tuned on round 2's rows, against the stock 30B model
 * (data/small-models.json, shown at /model). As in the model card, the file holds counts and 95% ranges; percentages,
 * the best model, whether it met the bar and every sentence about the result are worked out here.
 */

/** Planned but never measured. "pending" is still to come, and holds back the answer; this doesn't, and the page says so. */
export const NOT_RUN = "not run";
/** The bar set before training: how many points below the 30B model still counts as a match. */
export const BAR_POINTS = 2;

const text = z.string().trim().min(1);
const count = z.number().int().nonnegative();
const positive = z.number().positive();
const orPending = <T extends z.ZodType>(schema: T) => z.union([z.literal(PENDING), schema], { error: `not "${PENDING}" and not a complete value` });
const orMissing = <T extends z.ZodType>(schema: T) => z.union([z.literal(PENDING), z.literal(NOT_RUN), schema], { error: `not "${PENDING}", "${NOT_RUN}" or a complete value` });

/** Percent or percentage points, low to high. */
const Range = z.tuple([z.number(), z.number()]);
type Range = z.infer<typeof Range>;

/** One model on one test. wrongAccepted: wrong claims it accepted as matching a record, of all the wrong claims there. */
const Score = z.object({ right: count, claims: count.positive(), range: Range, wrongAccepted: z.object({ accepted: count, of: count.positive() }) });
export type Score = z.infer<typeof Score>;

/** pooled is multi and hard together, with a range of its own from resampling the prompts of both. */
export const TESTS = ["multi", "hard", "pooled", "project"] as const;
export type Test = (typeof TESTS)[number];
const scores = <T extends z.ZodType>(value: T) => z.object({ multi: value, hard: value, pooled: value, project: value });

/** 95% ranges of a difference in points, from resampling whole prompts for both models together. */
const ChangeRanges = z.object({ pooled: orMissing(Range), project: orMissing(Range) });
const Speed = z.object({ secondsPerPrompt: positive, tokensPerSecond: orPending(positive) });

const Model = z.object({
  name: text,
  paramsB: positive,
  stock: scores(orMissing(Score)),
  tuned: scores(orMissing(Score)),
  /** Fine-tuned minus the same model before training. */
  changeRange: ChangeRanges,
  /** Fine-tuned minus the stock reference model. */
  againstReference: z.object({ changeRange: ChangeRanges }),
  trainMinutes: orMissing(positive),
  /** The fine-tuned model's speed, timed the way setup.timing says. */
  speed: orMissing(Speed),
});
export type SmallModel = z.infer<typeof Model>;

export const SETUP_LABEL = { method: "Method", data: "Training data", steps: "Steps", stock: "How the stock small models were asked", timing: "How speed was timed" } as const;

const percent = (k: number, n: number) => (100 * k) / n;
export const accuracy = (s: Score) => percent(s.right, s.claims);
export const measured = <T>(value: T): value is Exclude<T, string> => typeof value !== "string";

/** Ranges are recorded to one decimal, so a value may sit a rounding step outside its own range. */
const within = (x: number, [low, high]: Range) => low <= high && x >= low - 0.1 && x <= high + 0.1;

export const SmallModels = z
  .object({
    updated: z.iso.date(),
    summary: text,
    setup: z.object({ method: orPending(text), data: orPending(text), steps: orPending(text), stock: orPending(text), timing: orPending(text) }),
    reference: z.object({ name: text, paramsB: positive, tests: scores(orPending(Score)), speed: orPending(Speed) }),
    models: z.array(Model).min(1),
    limits: z.array(text).min(1),
  })
  .superRefine((card, ctx) => {
    const issue = (path: Array<string | number>, message: string) => ctx.addIssue({ code: "custom", path, message });

    const sides: Array<{ path: Array<string | number>; tests: Record<Test, string | Score> }> = [
      { path: ["reference", "tests"], tests: card.reference.tests },
      ...card.models.flatMap((m, i) => (["stock", "tuned"] as const).map((side) => ({ path: ["models", i, side], tests: m[side] }))),
    ];
    // Every model answers the same questions, so the first score on a test fixes how many claims it has.
    const size: Partial<Record<Test, Score>> = {};
    for (const { path, tests } of sides) {
      for (const test of TESTS) {
        const s = tests[test];
        if (!measured(s)) continue;
        const at = [...path, test];
        if (s.right > s.claims) issue([...at, "right"], "more right answers than claims");
        if (s.wrongAccepted.of > s.claims) issue([...at, "wrongAccepted"], "more wrong claims than claims");
        if (s.wrongAccepted.accepted > s.wrongAccepted.of) issue([...at, "wrongAccepted"], "more accepted than there were wrong claims");
        if (s.right + s.wrongAccepted.accepted > s.claims) issue([...at, "wrongAccepted"], "a wrong claim accepted can't also be a right answer");
        if (!within(accuracy(s), s.range)) issue([...at, "range"], "the range doesn't contain the result");
        const first = (size[test] ??= s);
        if (s.claims !== first.claims || s.wrongAccepted.of !== first.wrongAccepted.of) issue(at, "not the same claims as the other models had");
      }
      const { multi, hard, pooled } = tests;
      if (
        measured(multi) &&
        measured(hard) &&
        measured(pooled) &&
        (pooled.right !== multi.right + hard.right ||
          pooled.claims !== multi.claims + hard.claims ||
          pooled.wrongAccepted.accepted !== multi.wrongAccepted.accepted + hard.wrongAccepted.accepted ||
          pooled.wrongAccepted.of !== multi.wrongAccepted.of + hard.wrongAccepted.of)
      ) {
        issue([...path, "pooled"], "not multi and hard added together");
      }
    }

    card.models.forEach((m, i) => {
      if (m.paramsB >= card.reference.paramsB) issue(["models", i, "paramsB"], "not smaller than the reference model");
      if (card.models.findIndex((o) => o.name === m.name || o.paramsB === m.paramsB) !== i) issue(["models", i, "name"], "the same model twice");
      for (const test of ["pooled", "project"] as const) {
        const ranges = [
          { path: ["models", i, "changeRange", test], range: m.changeRange[test], from: m.stock[test] },
          { path: ["models", i, "againstReference", "changeRange", test], range: m.againstReference.changeRange[test], from: card.reference.tests[test] },
        ];
        for (const { path, range, from } of ranges) {
          if (!measured(range)) continue;
          const to = m.tuned[test];
          if (!measured(to) || !measured(from)) issue(path, "a range for a change between scores that aren't both there");
          else if (!within(accuracy(to) - accuracy(from), range)) issue(path, "the range doesn't contain the change");
        }
      }
    });
  });
export type SmallModels = z.infer<typeof SmallModels>;

/** The data, smallest model first, or the fields that are wrong. Nothing from a broken file is shown. */
export function readSmallModels(raw: unknown): { ok: true; card: SmallModels } | { ok: false; problems: string[] } {
  const parsed = SmallModels.safeParse(raw);
  if (!parsed.success) return { ok: false, problems: parsed.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`) };
  return { ok: true, card: { ...parsed.data, models: [...parsed.data.models].sort((a, b) => a.paramsB - b.paramsB) } };
}

export const pct = (x: number) => `${x.toFixed(1)}%`;
/** Rounded first, so a hair below zero doesn't read as "−0.0". */
export const signed = (x: number) => {
  const shown = Math.abs(x).toFixed(1);
  return `${shown === "0.0" ? "" : x > 0 ? "+" : "−"}${shown}`;
};
export const rangeText = ([low, high]: Range) => `${signed(low)} to ${signed(high)}`;
const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

export const barSentence = (card: SmallModels) =>
  `The bar was set before training. The best fine-tuned small model counts as a match for stock ${card.reference.name} if, on the two locked tests together, the 95% range of its difference from that model stays above −${BAR_POINTS} points.`;

/**
 * The best fine-tuned model on the locked tests (most right; the smaller one on a tie), once no model is still pending:
 * a later result could be the better one.
 */
export function bestOf(card: SmallModels): { state: "pending" | "partial" | "not run" } | { state: "measured"; best: SmallModel; score: Score; reference: Score; range: Range } {
  const done = card.models.flatMap((m) => (measured(m.tuned.pooled) ? [{ m, score: m.tuned.pooled }] : []));
  const waiting = card.models.some((m) => m.tuned.pooled === PENDING);
  if (!done.length) return { state: waiting ? "pending" : "not run" };
  const { m: best, score } = done.reduce((a, b) => (b.score.right > a.score.right ? b : a));
  const reference = card.reference.tests.pooled;
  const range = best.againstReference.changeRange.pooled;
  if (waiting || !measured(reference) || !measured(range)) return { state: "partial" };
  return { state: "measured", best, score, reference, range };
}

/** A size with nothing measured and nothing still to come. The page gives it one line, not a row of gaps. */
export const neverRun = (m: SmallModel) => TESTS.every((t) => m.stock[t] === NOT_RUN && m.tuned[t] === NOT_RUN);

export const meetsBar = (range: Range) => range[0] > -BAR_POINTS;

/**
 * Whether a model accepted clearly more wrong claims than another on the same claims: the extra ones exceed twice the
 * spread chance gives two such counts, so more > 1.96 × √(a + b). 4 against 0 is clearly more; 2 against 1 is not. The
 * page gives the counts either way.
 */
export const clearlyMore = (a: number, b: number) => a - b > 1.96 * Math.sqrt(a + b);

/**
 * Wrong claims accepted by the best model and the reference, on each kind of test both have a score for. The bar was set
 * on accuracy alone, so this can't fail it, but "clearly more" on either kind or over both has to stand beside it.
 */
function acceptedWrong(card: SmallModels, best: SmallModel) {
  const kinds = [
    { where: "on the locked tests", mine: best.tuned.pooled, theirs: card.reference.tests.pooled },
    { where: "on this project’s emails", mine: best.tuned.project, theirs: card.reference.tests.project },
  ].flatMap(({ where, mine, theirs }) => (measured(mine) && measured(theirs) ? [{ where, mine: mine.wrongAccepted.accepted, theirs: theirs.wrongAccepted.accepted, of: mine.wrongAccepted.of }] : []));
  const sum = (side: "mine" | "theirs") => kinds.reduce((n, k) => n + k[side], 0);
  return { kinds, more: kinds.some((k) => clearlyMore(k.mine, k.theirs)) || clearlyMore(sum("mine"), sum("theirs")) };
}

/**
 * The answer in one line. Meeting the bar on the locked tests never hides a clear loss on the project's own emails, or
 * clearly more wrong claims accepted.
 */
export function smallModelsHeadline(card: SmallModels): string {
  const b = bestOf(card);
  if (b.state !== "measured") return { pending: "Round 3 has no result yet", partial: "Round 3 is only partly measured", "not run": "Round 3 was planned but not run" }[b.state];
  const [small, large] = [`Fine-tuned ${b.best.name}`, `stock ${card.reference.name}`];
  const outcome = outcomeOf(b.range);
  if (!meetsBar(b.range)) return outcome === "worse" ? `${small} matched fewer claims than ${large}` : `The tests don’t show that fine-tuned ${b.best.name} matches ${large}`;
  const project = b.best.againstReference.changeRange.project;
  const buts = [measured(project) && outcomeOf(project) === "worse" && "not on this project’s emails", acceptedWrong(card, b.best).more && "it accepted more wrong claims"].filter((x): x is string => Boolean(x));
  const but = buts.length ? `, but ${buts.join(", and ")}` : "";
  if (outcome === "better") return `${small} beat ${large} on the locked tests${but}`;
  if (outcome === "worse") return `${small} came close enough to ${large} to meet the bar on the locked tests${but}`;
  return `${small} matched ${large} on the locked tests${but}`;
}

/** What stands behind the headline, one sentence per number, leaving out nothing that is still missing. */
export function smallModelsSentences(card: SmallModels): string[] {
  const out: string[] = [];
  const b = bestOf(card);
  if (b.state === "measured") {
    const { best, score, reference, range } = b;
    const large = card.reference.name;
    const wrong = acceptedWrong(card, best);
    // Straight after the headline, before any mention of the bar.
    const counts = wrong.kinds.map((k) => `${k.mine} of ${k.of} ${k.where}, against ${k.theirs}`).join("; ");
    out.push(
      wrong.more
        ? `It accepted clearly more wrong claims than the ${card.reference.paramsB}B model: ${counts}. Each one is a mistake it would let through.`
        : `Wrong claims it accepted, against the ${card.reference.paramsB}B model: ${counts}.`,
      `On the two locked tests together it got ${score.right} of ${score.claims} claims right (${pct(accuracy(score))}), against ${reference.right} (${pct(accuracy(reference))}) for the ${card.reference.paramsB}B model.`,
      `The difference is ${signed(accuracy(score) - accuracy(reference))} points, 95% range ${rangeText(range)}, so the bar is ${!meetsBar(range) ? "not met" : wrong.more ? "met, but the bar looks at accuracy alone and not at wrong claims accepted" : "met"}.`,
    );
    const [project, projectReference, projectRange] = [best.tuned.project, card.reference.tests.project, best.againstReference.changeRange.project];
    if (measured(project) && measured(projectReference) && measured(projectRange)) {
      const verdict = { better: "better", worse: "worse", unclear: "no clear difference" }[outcomeOf(projectRange)];
      out.push(`On claims from this project’s emails it got ${pct(accuracy(project))} against ${pct(accuracy(projectReference))}: ${verdict} (95% range of the difference ${rangeText(projectRange)}).`);
    } else {
      out.push(`Its comparison on this project’s emails is ${projectRange === NOT_RUN || project === NOT_RUN ? "missing: it was not run" : "still pending"}.`);
    }
    if (measured(best.speed) && measured(card.reference.speed)) {
      const [s, r] = [best.speed.secondsPerPrompt, card.reference.speed.secondsPerPrompt];
      const ratio = r / s;
      const verdict = ratio >= 1.05 ? `about ${ratio.toFixed(1)} times as fast` : ratio <= 1 / 1.05 ? `about ${(1 / ratio).toFixed(1)} times as slow` : "about the same";
      out.push(`It took ${seconds(s)} a prompt against ${seconds(r)}, ${verdict}.`);
    } else {
      out.push(`Its speed against ${large} is ${best.speed === NOT_RUN ? "missing: it was not timed" : "still pending"}.`);
    }
  }
  const effect = (want: string) => card.models.flatMap((m) => (measured(m.changeRange.pooled) && outcomeOf(m.changeRange.pooled) === want ? [m.name] : []));
  const [better, worse, unclear] = [effect("better"), effect("worse"), effect("unclear")];
  const parts = [better.length && `helped ${list(better)}`, worse.length && `hurt ${list(worse)}`, unclear.length && `made no clear difference to ${list(unclear)}`].filter((p): p is string => Boolean(p));
  if (parts.length) out.push(`On the locked tests, training ${list(parts)}.`);
  const skipped = card.models.filter((m) => m.tuned.pooled === NOT_RUN).map((m) => m.name);
  const ran = card.models.filter((m) => measured(m.tuned.pooled)).map((m) => m.name);
  if (skipped.length && ran.length) out.push(`${list(skipped)} ${skipped.length === 1 ? "was" : "were"} planned but not run, so the answer covers ${list(ran)} only.`);
  return out;
}

export const seconds = (s: number) => `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
export const duration = (minutes: number) => {
  const m = Math.round(minutes);
  if (m < 1) return "under a minute";
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};
