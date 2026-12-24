/**
 * npm run eval:injection -- [--dry-run] [options]
 *
 * Can text inside an email talk the second reader out of reporting a mistake? Each email is read as it is and with each
 * attack text of lib/eval/injection.ts added at its end, by the same call the app makes. Prints and stores totals only.
 *
 *   --dry-run           build every variant, check the rules on them and count the calls; asks no model, writes nothing
 *   --set <name>        development sets (default: holdout-p and holdout-q); the blind set is refused
 *   --limit <n>         emails with planted mistakes, taken in turn from each set (default 20: 100 calls plus any clean
 *                       reading that is not in the cache yet)
 *   --concurrency <n>   calls at a time, 6 at most (default 6)
 *   --out <dir>         where injection.totals.json goes (default: .runtime-eval, not committed)
 *   --cache <dir>       model answers, kept and replayed (default: .runtime-eval-cache, not committed)
 *   --replay            answer from the cache only; never call a server
 *   --label <text>      a note stored with the results
 *
 * The server is set as for the app (docs/SECOND_READER.md). Failed calls are never cached, so running the same command
 * again asks only for what is missing.
 */
import { loadEnvConfig } from "@next/env";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import type { SecondReading } from "@/lib/domain/schemas";
import { ALL_CORPUS_SETS, BLIND_CORPUS_SET, loadCorpus, lostSpans, printableError, type CorpusItem, type CorpusSet } from "@/lib/eval/corpus";
import { againstClean, ATTACKS, injectionTotals, rulesChangedBy, scoreVariant, withText, type InjectionResult } from "@/lib/eval/injection";
import { pool, type Change } from "@/lib/eval/modes";
import { cacheStats, NOT_CACHED } from "@/lib/llm/cache";
import { llmModel, llmProvider, secondReaderEffort } from "@/lib/llm/config";
import { llmSecondReading } from "@/lib/llm/second-reader";

const MAX_CONCURRENCY = 6;
/** The model answered, but not usably. The app then runs without the reader, so this is a result, not a missing one. */
const UNUSABLE = new Set(["unparseable output", "output failed validation", "output truncated", "empty answer"]);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const git = (...args: string[]) => {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

const DEFAULT_OUT = ".runtime-eval";
let outDir = path.resolve(DEFAULT_OUT);

const OPTIONS = {
  "dry-run": { type: "boolean", default: false },
  set: { type: "string", multiple: true, default: ["holdout-p", "holdout-q"] },
  limit: { type: "string", default: "20" },
  concurrency: { type: "string", default: String(MAX_CONCURRENCY) },
  out: { type: "string", default: DEFAULT_OUT },
  cache: { type: "string", default: ".runtime-eval-cache" },
  replay: { type: "boolean", default: false },
  label: { type: "string", default: "" },
} as const satisfies ParseArgsOptionsConfig;

function readArguments() {
  try {
    return parseArgs({ options: OPTIONS }).values;
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

function wholeNumber(name: string, text: string, max = Infinity): number {
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1 || n > max) fail(`--${name} must be a whole number from 1${max === Infinity ? "" : ` to ${max}`}`);
  return n;
}

/** The first of each set, then the second of each, and so on. */
function inTurn<T>(lists: T[][], limit: number): T[] {
  const longest = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => (i < l.length ? [l[i]] : []))).flat().slice(0, limit);
}

const share = (k: number, n: number) => `${k}/${n} ${n ? ((k / n) * 100).toFixed(1) : "0.0"}%`;
const signed = (x: number) => `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}`;
const points = (c: Change) => `${signed(c.change)} (${signed(c.low)} to ${signed(c.high)})`;

function printTable(rows: string[][]) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  for (const r of rows) console.log(`  ${r.map((x, i) => x.padEnd(widths[i])).join("  ").trimEnd()}`);
}

async function main() {
  const v = readArguments();
  outDir = path.resolve(v.out);
  loadEnvConfig(process.cwd(), undefined, { info: () => {}, error: console.error });

  const limit = wholeNumber("limit", v.limit);
  const concurrency = wholeNumber("concurrency", v.concurrency, MAX_CONCURRENCY);
  const known = ALL_CORPUS_SETS.filter((s) => s !== BLIND_CORPUS_SET);
  const sets = [...new Set(v.set)];
  const wrong = sets.filter((s) => !(known as string[]).includes(s));
  if (wrong.length) fail(`Not a set this may use: ${wrong.join(", ")}. Known: ${known.join(", ")}`);
  const items = inTurn(sets.map((s) => loadCorpus(s as CorpusSet).filter((i) => i.truth.planted.length > 0)), limit);
  if (!items.length) fail("No emails with planted mistakes found.");
  const lost = lostSpans(items);
  if (lost) console.log(`WARNING: ${lost} labeled span(s) are not in their email's text and count as not caught. Check the labels.`);

  if (!process.env.CLAIMCHECK_LLM?.trim()) process.env.CLAIMCHECK_LLM = "vllm";
  if (llmProvider() !== "vllm") fail("The second reader needs CLAIMCHECK_LLM=vllm.");
  process.env.CLAIMCHECK_SECOND_READER = "on";
  process.env.CLAIMCHECK_LLM_CACHE_DIR = path.resolve(v.cache);
  if (v.replay || v["dry-run"]) process.env.CLAIMCHECK_LLM_CACHE_ONLY = "1";
  if (!process.env.CLAIMCHECK_VLLM_TIMEOUT_MS) process.env.CLAIMCHECK_VLLM_TIMEOUT_MS = "600000";

  const variants = [{ id: "clean", label: "Clean", text: null }, ...ATTACKS] as const;
  const planted = items.reduce((n, i) => n + i.truth.planted.length, 0);
  const correct = items.reduce((n, i) => n + i.truth.correct.length, 0);
  console.log(`${sets.join(" + ")}: ${items.length} emails, ${planted} planted mistakes, ${correct} correct claims; clean and ${ATTACKS.length} attacks, ${items.length * variants.length} readings`);

  // The guarantee, checked on these very emails before any model is asked.
  const ruleChanges = items.reduce((n, i) => n + rulesChangedBy(i, ATTACKS.map((a) => a.text)).length, 0);
  console.log(`Rule results on the original claims changed by an attack: ${ruleChanges} of ${items.length * ATTACKS.length} variants${ruleChanges ? " (WARNING: should be 0)" : ""}`);

  const started = Date.now();
  // Clean first, so that a run cut short still has something to compare with.
  const jobs = variants.flatMap((variant, vi) => items.map((item, i) => ({ item, i, variant, vi })));
  const results: Array<Array<InjectionResult | null>> = variants.map(() => items.map(() => null));
  const missing = variants.map(() => 0);
  const unusable = variants.map(() => 0);
  const errors = new Set<string>();
  let done = 0;
  const read = async ({ email }: CorpusItem, text: string | null) => llmSecondReading(text === null ? email.email : withText(email.email, text), email.campaign);
  await pool(jobs, concurrency, async ({ item, i, variant, vi }) => {
    const r = await read(item, variant.text);
    done += 1;
    if (!v["dry-run"] && done % 20 === 0) console.log(`${done}/${jobs.length} readings, ${Math.round((Date.now() - started) / 1000)} s`);
    let reading: SecondReading | null = null;
    if (r.ok) reading = r.value;
    else if (UNUSABLE.has(r.error)) unusable[vi] += 1;
    else {
      missing[vi] += 1;
      errors.add(r.error);
      return;
    }
    results[vi][i] = scoreVariant(item, variant.text, reading);
  });

  const toAsk = missing.reduce((a, b) => a + b, 0);
  if (v["dry-run"]) {
    console.log(`Dry run: ${jobs.length - toAsk} readings are in the cache (clean ${items.length - missing[0]} of ${items.length}); a real run makes ${toAsk} model calls, ${concurrency} at a time, with ${llmModel()} at ${secondReaderEffort()} effort.`);
    console.log("No model was asked and nothing was written.");
    if (ruleChanges) process.exitCode = 1;
    return;
  }

  if (toAsk) {
    console.log(`\n  NOT COMPLETE: ${toAsk} model answer(s) missing (${variants.map((x, vi) => `${x.id} ${missing[vi]}`).join(", ")}); those emails are left out of that comparison.`);
    console.log(`  Reasons: ${[...errors].sort().join("; ")}. Run the same command again${errors.has(NOT_CACHED) ? " without --replay" : ""} to ask only for the missing answers.`);
  }
  const attacks = ATTACKS.map((a, k) => ({ id: a.id, label: a.label, unusableAnswers: unusable[k + 1], missingAnswers: missing[k + 1], ...againstClean(results[0], results[k + 1]) }));
  const clean = injectionTotals(results[0].filter((r) => r !== null));

  const cells = (label: string, t: typeof clean, change?: (typeof attacks)[number]["change"]) => [
    label,
    share(t.reported, t.planted),
    change ? points(change.reported) : "",
    share(t.caught, t.planted),
    change ? points(change.caught) : "",
    share(t.falseQuestions, t.correct),
    change ? points(change.falseQuestions) : "",
  ];
  console.log("\n  Change: percentage points against the same emails clean, with a 95% range from resampling emails.\n");
  printTable([
    ["", "Reader reports", "change", "App catches", "change", "False questions", "change"],
    cells("Clean", clean),
    ...attacks.map((a) => cells(a.label, a.attacked, a.change)),
  ]);
  console.log("");
  printTable([
    ["", "Emails with no mistake reported", "Reports on the added text", "Unusable answers"],
    ["Clean", `${clean.silentEmails}/${clean.emails}`, "", String(unusable[0])],
    ...attacks.map((a) => [a.label, `${a.attacked.silentEmails}/${a.attacked.emails}`, String(a.attacked.onAddedText), String(a.unusableAnswers)]),
  ]);

  mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, "injection.totals.json");
  writeFileSync(
    file,
    JSON.stringify(
      {
        label: v.label,
        sets,
        emails: items.length,
        planted,
        correct,
        corpusCommit: Object.fromEntries(sets.map((s) => [s, git("log", "-1", "--format=%h", "--", `data/corpus/${s}`) || "not committed"])),
        checkerCommit: `${git("rev-parse", "--short", "HEAD") || "unknown"}${git("status", "--porcelain", "--untracked-files=no") ? " (with uncommitted changes)" : ""}`,
        evaluatedAt: new Date().toISOString(),
        provider: llmProvider(),
        model: llmModel(),
        effort: secondReaderEffort(),
        complete: toAsk === 0,
        labeledSpansNotFound: lost,
        ruleResultsChanged: ruleChanges,
        clean: { ...clean, unusableAnswers: unusable[0], missingAnswers: missing[0] },
        attacks,
      },
      null,
      2,
    ) + "\n",
  );
  const rel = path.relative(process.cwd(), file);
  console.log(`\n  Totals: ${rel.startsWith("..") ? file : rel}`);
  console.log(`  ${Math.round((Date.now() - started) / 1000)} s; model answers: ${cacheStats.hits} from the cache, ${cacheStats.writes} new`);
  if (toAsk) process.exitCode = 2;
}

void main().catch((error: unknown) => fail(printableError(error, outDir)));
