/**
 * npm run eval:modes -- --set holdout-p [--set holdout-q] [options]
 * npm run eval:modes -- --corpus-dir /path/to/folder [options]
 *
 * Scores the same emails several ways side by side: rules only, rules with source linking by the stock model, and by the
 * fine-tuned model, each with or without the second reader. It scores only what is named, prints totals only, and writes
 * the per-email results to a file without printing them, so a blind set can be scored without being read.
 *
 *   --mode m[,m]        none, stock, tuned, stock-tuned-prompt (default: none,stock,tuned)
 *   --reader            also score every mode with the stock second reader
 *   --passes            run the app's extraction and sentence passes first (stock model), as the app does, and add a
 *                       rules-only row to compare with; without it, linking is asked only about claims the rules found
 *   --corpus-dir <dir>  a folder laid out like data/corpus/<set> (emails/*.json, truth/*.json), anywhere on disk
 *   --name <name>       a name for that folder in the results (default: the folder's own name)
 *   --out <dir>         where the result files go (default: .runtime-eval, not committed)
 *   --cache <dir>       model answers, kept and replayed (default: .runtime-eval-cache, not committed)
 *   --tuned-tag <tag>   which fine-tuned adapter is being served, e.g. round-2; keeps its cached answers apart
 *   --replay            answer from the cache only; never call a server
 *   --concurrency <n>   emails at a time (default 4)
 *   --label <text>      a note stored with the results
 *
 * The server is set as for the app (docs/SECOND_READER.md). Failed calls are never cached, so running the same command
 * again asks only for what is missing.
 */
import { loadEnvConfig } from "@next/env";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { ALL_CORPUS_SETS, corpusDir, loadCorpus, loadCorpusFolder, lostSpans, printableError, type CorpusItem, type CorpusSet } from "@/lib/eval/corpus";
import { comparisons, failedAnswers, LINKING_MODES, rate, readerAdded, rowLabel, runModes, type Change, type LinkingMode, type ModeRow } from "@/lib/eval/modes";
import { formatInterval } from "@/lib/eval/stats";
import { cacheStats } from "@/lib/llm/cache";
import { llmModel, llmProvider, TUNED_LINK_MODEL_NAME } from "@/lib/llm/config";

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

/** One hash over every file of a folder outside git, so a result names the exact emails and truth it was scored on. */
function folderHash(dir: string): string {
  const h = createHash("sha256");
  for (const sub of ["emails", "truth"]) for (const f of readdirSync(path.join(dir, sub)).filter((x) => x.endsWith(".json")).sort()) h.update(`${sub}/${f}\0`).update(readFileSync(path.join(dir, sub, f)));
  return `sha256:${h.digest("hex")}`;
}

const pct = (k: number, n: number) => {
  const i = rate(k, n);
  return `${k}/${n} ${(i.p * 100).toFixed(1)}% (${formatInterval(i)})`;
};
const points = (c: Change) => {
  const p = (x: number) => `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}`;
  return `${p(c.change)} points (95% range ${p(c.low)} to ${p(c.high)})`;
};

function printSet(name: string, rows: ModeRow[]) {
  const { emails, planted, correct } = rows[0].totals;
  console.log(`\n== ${name}: ${emails} emails, ${planted} planted mistakes, ${correct} correct claims (95% ranges in brackets) ==`);
  for (const r of rows) {
    const t = r.totals;
    console.log(`\n  ${rowLabel(t)}`);
    console.log(`    mistakes caught          ${pct(t.caught, t.planted)}`);
    console.log(`    expected verdict matched ${pct(t.verdictMatches, t.planted)}; by the most severe flag ${t.worstVerdictMatches}/${t.planted}`);
    console.log(`    expected reason matched  ${pct(t.reasonMatches, t.planted)}`);
    console.log(`    false alarms             ${pct(t.falseAlarms, t.correct)}`);
    console.log(`    other flags              ${t.otherFlags}`);
    for (const c of comparisons(r, rows)) {
      console.log(`    against "${c.from}":`);
      console.log(`      caught                 ${points(c.caught)}`);
      console.log(`      false alarms           ${points(c.falseAlarms)}`);
    }
    if (r.links && !t.secondReader) console.log(`    linking: ${r.links.asked} statements asked, ${r.links.passed} passed, ${r.links.sourceStatus + r.links.contradiction} flagged against a record, ${r.links.closestRecord} left with a closest record`);
    if (t.secondReader) {
      const a = readerAdded(r.emails);
      console.log(`    second reader: ${a.questions} questions and ${a.agreements} agreements, ${a.unusable} unusable reports`);
      console.log(`      mistakes only it caught ${a.newlyCaught}, ${a.newlyCaughtFitting} of them with a fitting problem type (all it asked about: ${a.askedFitting} of ${a.asked})`);
      console.log(`      correct claims only it questioned ${a.newFalseAlarms}, all counted as false alarms, ${a.besideCatch} of them by a question that also caught a mistake`);
      console.log(`      questions elsewhere     ${a.elsewhere}`);
    }
  }
}

const DEFAULT_OUT = ".runtime-eval";
/** Where the results go, and an error's full text too (printableError). */
let outDir = path.resolve(DEFAULT_OUT);

const OPTIONS = {
  set: { type: "string", multiple: true, default: [] as string[] },
  "corpus-dir": { type: "string" },
  name: { type: "string" },
  mode: { type: "string", multiple: true, default: ["none,stock,tuned"] },
  reader: { type: "boolean", default: false },
  passes: { type: "boolean", default: false },
  out: { type: "string", default: DEFAULT_OUT },
  cache: { type: "string", default: ".runtime-eval-cache" },
  "tuned-tag": { type: "string" },
  replay: { type: "boolean", default: false },
  concurrency: { type: "string", default: "4" },
  label: { type: "string", default: "" },
} as const satisfies ParseArgsOptionsConfig;

/** A mistyped option is said as it is: the text is the command line's own, not an email's. */
function readArguments() {
  try {
    return parseArgs({ options: OPTIONS }).values;
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

async function main() {
  const v = readArguments();
  outDir = path.resolve(v.out);
  loadEnvConfig(process.cwd(), undefined, { info: () => {}, error: console.error });

  const modes = v.mode.flatMap((m) => m.split(",")).map((m) => m.trim());
  const unknown = modes.filter((m) => !(LINKING_MODES as readonly string[]).includes(m));
  if (unknown.length) fail(`Unknown mode: ${unknown.join(", ")}. Known: ${LINKING_MODES.join(", ")}`);
  const concurrency = Number(v.concurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1) fail("--concurrency must be a whole number of 1 or more");

  const wrong = v.set.filter((s) => !(ALL_CORPUS_SETS as string[]).includes(s));
  if (wrong.length) fail(`Unknown set: ${wrong.join(", ")}. Known: ${ALL_CORPUS_SETS.join(", ")}`);
  const sets: Array<{ name: string; items: CorpusItem[]; corpus: string }> = v.set.map((s) => ({
    name: s,
    items: loadCorpus(s as CorpusSet),
    corpus: git("log", "-1", "--format=%h", "--", path.relative(process.cwd(), corpusDir(s as CorpusSet))) || "not committed",
  }));
  const dir = v["corpus-dir"];
  if (dir) sets.push({ name: (v.name ?? path.basename(path.resolve(dir))).replace(/[^\w.-]+/g, "-"), items: loadCorpusFolder(dir), corpus: "" });
  if (!sets.length) fail("Name what to score: --set <name> or --corpus-dir <folder>. Nothing is scored by default.");
  for (const s of sets) if (!s.items.length) fail(`No emails found for ${s.name}.`);
  if (dir) sets[sets.length - 1].corpus = folderHash(dir);

  const needsModel = v.passes || v.reader || modes.some((m) => m !== "none");
  if (needsModel) {
    // A run that names no provider means the local server this comparison is about.
    if (!process.env.CLAIMCHECK_LLM?.trim()) process.env.CLAIMCHECK_LLM = "vllm";
    if (llmProvider() !== "vllm" && (v.reader || modes.some((m) => m.startsWith("tuned") || m.startsWith("stock-")))) fail("The second reader and the fine-tuned linking model need CLAIMCHECK_LLM=vllm.");
    if (v.reader) process.env.CLAIMCHECK_SECOND_READER = "on";
    process.env.CLAIMCHECK_LLM_CACHE_DIR = path.resolve(v.cache);
    if (v.replay) process.env.CLAIMCHECK_LLM_CACHE_ONLY = "1";
    if (!process.env.CLAIMCHECK_VLLM_TIMEOUT_MS) process.env.CLAIMCHECK_VLLM_TIMEOUT_MS = "600000";
  }

  mkdirSync(outDir, { recursive: true });
  const checkerCommit = `${git("rev-parse", "--short", "HEAD") || "unknown"}${git("status", "--porcelain", "--untracked-files=no") ? " (with uncommitted changes)" : ""}`;
  const tunedName = process.env.CLAIMCHECK_LINK_MODEL?.trim() || TUNED_LINK_MODEL_NAME;
  let failedCalls = 0;
  for (const set of sets) {
    const started = Date.now();
    const lost = lostSpans(set.items);
    if (lost) console.log(`${set.name}: WARNING, ${lost} labeled span(s) are not in their email's text and count as not caught. Check the labels.`);
    const result = await runModes(set.items, {
      modes: modes as LinkingMode[],
      passes: v.passes,
      reader: v.reader,
      concurrency,
      ...(v["tuned-tag"] ? { tunedCacheTag: v["tuned-tag"] } : {}),
      onProgress: (what) => console.log(`${set.name}: ${what}…`),
    });
    const { extraction, sentencePass, reading, linking } = result.failures;
    const failed = failedAnswers(result.failures);
    failedCalls += failed;
    if (failed) {
      console.log(`\n  NOT COMPLETE: ${failed} model answer(s) missing (extraction ${extraction}, sentence pass ${sentencePass}, second reader ${reading}, linking ${Object.entries(linking).map(([m, n]) => `${m} ${n}`).join(", ") || 0}); their emails were scored without them.`);
      console.log(`  Reasons: ${result.errors.join("; ")}. Run the same command again to ask only for the missing answers.`);
    }
    printSet(set.name, result.rows);

    const evaluatedAt = new Date().toISOString();
    const about = {
      label: v.label,
      set: set.name,
      corpusCommit: set.corpus,
      checkerCommit,
      evaluatedAt,
      ...(needsModel ? { provider: llmProvider(), model: llmModel(), tunedModel: modes.includes("tuned") ? `${tunedName}${v["tuned-tag"] ? ` (${v["tuned-tag"]})` : ""}` : null } : {}),
      sentencePass: v.passes,
      complete: failed === 0,
      labeledSpansNotFound: lost,
      failures: result.failures,
    };
    const totalsFile = path.join(outDir, `${set.name}.totals.json`);
    writeFileSync(
      totalsFile,
      JSON.stringify(
        {
          ...about,
          rows: result.rows.map((r) => ({
            label: rowLabel(r.totals),
            ...r.totals,
            comparedWith: comparisons(r, result.rows),
            ...(r.links ? { linkTotals: r.links } : {}),
            ...(r.totals.secondReader ? { reader: readerAdded(r.emails) } : {}),
          })),
        },
        null,
        2,
      ) + "\n",
    );
    // One file per row in the shape of the committed first runs (eval-results/first-run-*.json), per-email results included.
    const files = result.rows.map((r) => {
      const name = `${set.name}.${r.totals.linking}${r.totals.passes ? ".passes" : ""}${r.totals.secondReader ? ".reader" : ""}.emails.json`;
      const mode = r.totals.linking === "none" && !r.totals.passes && !r.totals.secondReader ? "mock" : "llm";
      const { set: _set, failures: _failures, ...head } = about;
      writeFileSync(
        path.join(outDir, name),
        JSON.stringify(
          {
            ...head,
            mode,
            linking: { ran: r.links !== null, by: r.totals.linking, ...(r.links ? { totals: r.links } : {}) },
            secondReader: { ran: r.totals.secondReader },
            report: { set: set.name, mode, generatedAt: evaluatedAt, metrics: r.metrics, emails: r.emails },
          },
          null,
          2,
        ) + "\n",
      );
      return name;
    });
    const rel = (f: string) => (path.relative(process.cwd(), f).startsWith("..") ? f : path.relative(process.cwd(), f));
    console.log(`\n  Totals: ${rel(totalsFile)}`);
    console.log(`  Per-email results (not shown here): ${files.length} file(s) in ${rel(outDir)}`);
    console.log(`  ${Math.round((Date.now() - started) / 1000)} s; model answers so far: ${cacheStats.hits} from the cache, ${cacheStats.writes} new`);
  }
  if (failedCalls) process.exitCode = 2;
}

void main().catch((error: unknown) => fail(printableError(error, outDir)));
