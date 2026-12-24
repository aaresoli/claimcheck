/**
 * npm run eval:record [-- --ask-server --accept-worse]
 *
 * Records what the LLM regression gate replays (tests/eval/llm-replay*.test.ts, docs/LLM_EVALUATION.md): the stock model's
 * own answers for the two development sets, one file per set in eval-results/llm-replay, and the baseline scores.
 *
 * It runs the app over the sets and keeps the answer to each request the app makes, and nothing else. An answer comes
 * from the committed recording or, failing that, from the evaluation cache (.runtime-eval-cache). The cache also holds
 * answers for blind emails, so it is only ever opened by a request's own key, never listed or copied.
 *
 *   --ask-server       ask the model server for answers found in neither place (set up as in docs/SECOND_READER.md)
 *   --accept-worse     write the baseline even though it got worse; what was lost is printed all the same
 *   --first-recording  there is no baseline to compare with yet. Without this, a missing or unreadable one stops the run
 *   --cache <dir>      the evaluation cache (default .runtime-eval-cache)
 *
 * Nothing is written while an answer is missing.
 */
import { loadEnvConfig } from "@next/env";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { type BLIND_CORPUS_SET, loadCorpus, type CorpusItem, type CorpusSet } from "@/lib/eval/corpus";
import { failedAnswers, rowLabel, runModes, type ModesResult } from "@/lib/eval/modes";
import { LINK_SYSTEM_PROMPT } from "@/lib/llm/link";
import { TRIAGE_SYSTEM_PROMPT } from "@/lib/llm/triage";
import { SECOND_READER_SYSTEM_PROMPT } from "@/lib/second-reader/prompt";

/** Development sets only: the project has read them, so their answers may be committed. Never a blind set. */
export const REPLAY_SETS = ["holdout-p", "holdout-q"] as const satisfies readonly Exclude<CorpusSet, typeof BLIND_CORPUS_SET>[];
export type ReplaySet = (typeof REPLAY_SETS)[number];

const STEPS = ["extraction", "sentence pass", "linking", "second reader"] as const;
type Step = (typeof STEPS)[number];

const StepInfo = z.object({ promptFingerprint: z.string(), reasoningEffort: z.string(), temperature: z.number(), maxTokens: z.number() });
export const Fixture = z.object({
  set: z.enum(REPLAY_SETS),
  model: z.string(),
  /** The day the newest answer was given. */
  recordedOn: z.string(),
  steps: z.record(z.enum(STEPS), StepInfo),
  /** The model's answer text by request key (the evaluation cache's key), grouped by step. */
  answers: z.record(z.enum(STEPS), z.record(z.string(), z.string())),
});
export type Fixture = z.infer<typeof Fixture>;

const RowScore = z.strictObject({
  planted: z.number(),
  caught: z.number(),
  expectedVerdicts: z.number(),
  expectedReasons: z.number(),
  correct: z.number(),
  falseAlarms: z.number(),
  /** Which mistakes and which true claims, so that losing one and gaining another is not mistaken for no change. */
  caughtIds: z.array(z.string()),
  falseAlarmIds: z.array(z.string()),
});
const SetScore = z.strictObject({
  /** Recorded answers the app could not use, e.g. JSON of the wrong shape; those emails are scored without that step. */
  unusableAnswers: z.number(),
  rows: z.record(z.string(), RowScore),
});
export type SetScore = z.infer<typeof SetScore>;
export const Baseline = z.record(z.enum(REPLAY_SETS), SetScore);
export type Baseline = z.infer<typeof Baseline>;

const FOLDER = path.join("eval-results", "llm-replay");
const fixtureFile = (set: ReplaySet) => path.join(FOLDER, `${set}.json`);
const BASELINE_FILE = path.join(FOLDER, "baseline.json");
export const readFixture = (set: ReplaySet): Fixture => Fixture.parse(JSON.parse(readFileSync(fixtureFile(set), "utf8")));
export const readBaseline = (): Baseline => Baseline.parse(JSON.parse(readFileSync(BASELINE_FILE, "utf8")));

const Request = z.object({
  model: z.string(),
  messages: z.array(z.object({ role: z.string(), content: z.string() })),
  temperature: z.number(),
  max_completion_tokens: z.number(),
  reasoning_effort: z.string(),
});
export interface ReplayRequest extends z.infer<typeof StepInfo> {
  /** The evaluation cache's key for this request (lib/llm/cache.ts): a hash of the model, the prompts and the limits. */
  key: string;
  step: Step;
  model: string;
}

function readRequest(body: string): ReplayRequest {
  const sent = JSON.parse(body) as Record<string, unknown>;
  const r = Request.parse(sent);
  const system = r.messages.find((m) => m.role === "system")?.content ?? "";
  const step: Step = system.startsWith(TRIAGE_SYSTEM_PROMPT) ? "sentence pass" : system.startsWith(LINK_SYSTEM_PROMPT) ? "linking" : system.startsWith(SECOND_READER_SYSTEM_PROMPT) ? "second reader" : "extraction";
  return {
    key: createHash("sha256").update(JSON.stringify({ provider: "vllm", ...sent })).digest("hex"),
    step,
    model: r.model,
    promptFingerprint: `sha256:${createHash("sha256").update(system).digest("hex").slice(0, 16)}`,
    reasoningEffort: r.reasoning_effort,
    temperature: r.temperature,
    maxTokens: r.max_completion_tokens,
  };
}

/** What the replay depends on. Unset means the app's own default, so a changed default shows up as a changed request. */
const REPLAY_ENV: Record<string, string | undefined> = {
  CLAIMCHECK_LLM: "vllm",
  CLAIMCHECK_SECOND_READER: "on",
  CLAIMCHECK_SECOND_READER_EFFORT: undefined,
  CLAIMCHECK_VLLM_MODEL: undefined,
  CLAIMCHECK_LINK: undefined,
  CLAIMCHECK_LINK_MODEL: undefined,
  CLAIMCHECK_LLM_CACHE_DIR: undefined,
  CLAIMCHECK_LLM_CACHE_ONLY: undefined,
  CLAIMCHECK_LLM_CACHE_TAG: undefined,
};

function setEnv(values: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

type Fetch = typeof globalThis.fetch;
/** The recorded answer to a request; `send` passes the request on to the real server. */
type AnswerFor = (request: ReplayRequest, send: () => ReturnType<Fetch>) => string | undefined | Promise<string | undefined>;

export interface Replay {
  items: CorpusItem[];
  result: ModesResult;
  asked: ReplayRequest[];
  /** Requests nobody recorded an answer to. A step that builds on a missing answer may ask for more once it is there. */
  missing: ReplayRequest[];
}

/**
 * Score emails as the app does with the stock model and the second reader, with `answerFor` in place of the model server.
 * Everything else is today's code, from building the request to reading the answer. No other address can be reached.
 */
export async function replayEmails(items: CorpusItem[], answerFor: AnswerFor): Promise<Replay> {
  const asked: ReplayRequest[] = [];
  const missing: ReplayRequest[] = [];
  const env = Object.fromEntries(Object.keys(REPLAY_ENV).map((name) => [name, process.env[name]]));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const request = readRequest(String(init?.body));
    asked.push(request);
    const content = await answerFor(request, () => realFetch(url, init));
    if (content !== undefined) return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    missing.push(request);
    return new Response("", { status: 404 });
  };
  setEnv(REPLAY_ENV);
  try {
    return { result: await runModes(items, { modes: ["stock"], passes: true, reader: true }), items, asked, missing };
  } finally {
    setEnv(env);
    globalThis.fetch = realFetch;
  }
}

export const answerFrom = (fixture: Fixture) => (r: ReplayRequest) => fixture.answers[r.step]?.[r.key];

export function scoresOf({ result, items, missing }: Replay): SetScore {
  return {
    unusableAnswers: failedAnswers(result.failures) - missing.length,
    rows: Object.fromEntries(
      result.rows.map(({ totals: t, emails }) => [
        rowLabel(t),
        {
          planted: t.planted,
          caught: t.caught,
          expectedVerdicts: t.verdictMatches,
          expectedReasons: t.reasonMatches,
          correct: t.correct,
          falseAlarms: t.falseAlarms,
          caughtIds: emails.flatMap((e) => e.planted.filter((p) => p.caught).map((p) => p.id)),
          // A true claim has no id in the truth files, so it is named by its place: the part, the words and, if repeated, which one.
          falseAlarmIds: emails.flatMap((e, i) =>
            items[i].truth.correct.filter((_, j) => e.correct[j].falsePositive).map((c) => `${e.id} ${c.part} "${c.text}"${c.occurrence > 1 ? ` #${c.occurrence}` : ""}`),
          ),
        },
      ]),
    ),
  };
}

export const RECORD_AGAIN = "npm run eval:record -- --ask-server";

/** One line per step with unanswered requests: which step, what changed since the recording, and how to record again. */
export function missingAnswers(set: string, { missing }: Pick<Replay, "missing">, fixture: Fixture | null): string[] {
  return STEPS.flatMap((step) => {
    const requests = missing.filter((m) => m.step === step);
    if (!requests.length) return [];
    const [now] = requests;
    const then = fixture?.steps[step];
    const why = !fixture || !then
      ? "this step was never recorded"
      : [
          now.model !== fixture.model && `the model changed from ${fixture.model} to ${now.model}`,
          now.promptFingerprint !== then.promptFingerprint && "its system prompt changed",
          (["reasoningEffort", "temperature", "maxTokens"] as const).some((k) => now[k] !== then[k]) && "its settings changed",
        ]
          .filter(Boolean)
          .join(" and ") || "its prompt is the same, but the message changed: its wording, the email, the records or the statements it is asked about";
    return [`${set}, ${step}: ${requests.length} request(s) have no recorded answer (${why}). With the model server running, record again: ${RECORD_AGAIN}`];
  });
}

const MEASURES = [
  { key: "caught", name: "mistakes caught", better: 1 },
  { key: "expectedVerdicts", name: "expected verdicts", better: 1 },
  { key: "expectedReasons", name: "expected reasons", better: 1 },
  { key: "falseAlarms", name: "false alarms", better: -1 },
] as const;

/**
 * Everything that moved against the baseline, sorted into worse and better: each total, and by name each catch and each
 * false alarm. One catch lost and another gained is worse, although the total stands still.
 */
export function compareScores(set: string, now: SetScore, baseline: SetScore): { worse: string[]; better: string[] } {
  const worse: string[] = [];
  const better: string[] = [];
  const moved = (what: string, a: number, b: number, sign: number) => {
    if (a !== b) ((b - a) * sign > 0 ? better : worse).push(`${set}, ${what}: ${a} → ${b}`);
  };
  for (const label of new Set([...Object.keys(baseline.rows), ...Object.keys(now.rows)])) {
    const a = baseline.rows[label];
    const b = now.rows[label];
    if (!a || !b || a.planted !== b.planted || a.correct !== b.correct) {
      worse.push(`${set}, ${label}: the baseline was scored on other rows or labels, so the two can't be compared`);
      continue;
    }
    for (const m of MEASURES) moved(`${label}, ${m.name}`, a[m.key], b[m.key], m.better);
    const named = (to: string[], what: string, ids: string[], notIn: string[]) => to.push(...ids.filter((id) => !notIn.includes(id)).map((id) => `${set}, ${label}, ${what}: ${id}`));
    named(worse, "catch lost", a.caughtIds, b.caughtIds);
    named(better, "new catch", b.caughtIds, a.caughtIds);
    named(worse, "new false alarm", b.falseAlarmIds, a.falseAlarmIds);
    named(better, "false alarm gone", a.falseAlarmIds, b.falseAlarmIds);
  }
  moved("recorded answers the app can't use", baseline.unusableAnswers, now.unusableAnswers, -1);
  return { worse, better };
}

/** The gate for one set: replay its recording and hold the scores to the baseline. Empty `problems` is a pass. */
export async function gateSet(set: ReplaySet): Promise<{ run: Replay; problems: string[]; better: string[] }> {
  const fixture = readFixture(set);
  const run = await replayEmails(loadCorpus(set), answerFrom(fixture));
  // Scores without an answer would mislead, so a missing one is reported alone.
  const missing = missingAnswers(set, run, fixture);
  if (missing.length) return { run, problems: missing, better: [] };
  const { worse, better } = compareScores(set, scoresOf(run), readBaseline()[set]);
  if (better.length) console.log(`Better than the baseline:\n  ${better.join("\n  ")}\nTo make this the new baseline: npm run eval:record`);
  return { run, problems: worse, better };
}

/* ------------------------------ Recording ------------------------------ */

const orNull = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch {
    return null;
  }
};

const Reply = z.object({ choices: z.array(z.object({ finish_reason: z.string().nullish(), message: z.object({ content: z.string() }) })).min(1) });

async function askServer(send: () => ReturnType<Fetch>): Promise<string | undefined> {
  const response = await send().catch(() => null);
  const reply = Reply.safeParse(await response?.json().catch(() => null));
  if (!response?.ok || !reply.success || reply.data.choices[0].finish_reason === "length") return undefined;
  return reply.data.choices[0].message.content.trim() || undefined;
}

/**
 * The baseline a new recording is compared with. Without one, worse scores would be written unnoticed, so only an
 * explicit first recording may go on (null). A baseline that can be read is always compared, whatever the flag says.
 */
export function baselineToBeat(firstRecording: boolean, read: () => Baseline = readBaseline): Baseline | null {
  const before = orNull(read);
  if (before || firstRecording) return before;
  throw new Error(`${BASELINE_FILE} is missing or can't be read, so there is nothing to compare the scores with. Restore it from git. If there never was one, add --first-recording.`);
}

async function record(set: ReplaySet, cache: string, ask: boolean) {
  const old = orNull(() => readFixture(set));
  const kept = new Map<string, string>();
  let recordedOn = old?.recordedOn ?? "";
  let added = 0;
  const replay = await replayEmails(loadCorpus(set), async (request, send) => {
    const { key, model } = request;
    const file = path.join(cache, `${key}.json`);
    let answer = old ? answerFrom(old)(request) : undefined;
    if (answer === undefined) {
      answer = orNull(() => z.object({ value: z.string() }).parse(JSON.parse(readFileSync(file, "utf8"))).value) ?? undefined;
      if (answer === undefined && ask) {
        answer = await askServer(send);
        if (answer !== undefined) {
          // Kept at once, in the cache's own format, so an interrupted recording goes on where it stopped.
          mkdirSync(cache, { recursive: true });
          writeFileSync(file, JSON.stringify({ provider: "vllm", model, value: answer }));
        }
      }
      if (answer !== undefined && !kept.has(key)) {
        added += 1;
        const day = statSync(file).mtime.toISOString().slice(0, 10);
        if (day > recordedOn) recordedOn = day;
      }
    }
    if (answer !== undefined) kept.set(key, answer);
    return answer;
  });
  const steps: Fixture["steps"] = {} as Fixture["steps"];
  const answers: Fixture["answers"] = {} as Fixture["answers"];
  for (const step of STEPS) {
    const requests = replay.asked.filter((r) => r.step === step).sort((a, b) => (a.key < b.key ? -1 : 1));
    if (!requests.length) continue;
    const { promptFingerprint, reasoningEffort, temperature, maxTokens } = requests[0];
    steps[step] = { promptFingerprint, reasoningEffort, temperature, maxTokens };
    answers[step] = Object.fromEntries(requests.flatMap((r) => (kept.has(r.key) ? [[r.key, kept.get(r.key)!]] : [])));
  }
  const fixture: Fixture = { set, model: replay.asked[0].model, recordedOn, steps, answers };
  return { replay, fixture, old, added, total: kept.size };
}

async function main() {
  const { values: v } = parseArgs({
    options: {
      "ask-server": { type: "boolean", default: false },
      "accept-worse": { type: "boolean", default: false },
      "first-recording": { type: "boolean", default: false },
      cache: { type: "string", default: ".runtime-eval-cache" },
    },
  });
  loadEnvConfig(process.cwd(), undefined, { info: () => {}, error: console.error });

  const before = baselineToBeat(v["first-recording"]);
  const baseline = {} as Baseline;
  const fixtures: Fixture[] = [];
  const missing: string[] = [];
  const worse: string[] = [];
  for (const set of REPLAY_SETS) {
    const { replay, fixture, old, added, total } = await record(set, path.resolve(v.cache), v["ask-server"]);
    missing.push(...missingAnswers(set, replay, old));
    fixtures.push(fixture);
    baseline[set] = scoresOf(replay);
    console.log(`${set}: ${total} answers, ${added} of them new to the recording`);
    if (replay.missing.length || !before) continue;
    const change = compareScores(set, baseline[set], before[set]);
    for (const line of change.better) console.log(`  better  ${line}`);
    for (const line of change.worse) console.log(`  WORSE   ${line}`);
    worse.push(...change.worse);
  }
  if (missing.length) {
    console.error(`\nNothing written.\n${missing.join("\n")}`);
    process.exitCode = 2;
    return;
  }
  if (worse.length && !v["accept-worse"]) {
    console.error("\nNothing written: scores got worse. If that is intended, add --accept-worse and say why in the commit.");
    process.exitCode = 1;
    return;
  }
  const save = (file: string, value: unknown) => writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`);
  mkdirSync(FOLDER, { recursive: true });
  for (const f of fixtures) save(fixtureFile(f.set), f);
  save(BASELINE_FILE, baseline);
  console.log(`Wrote ${REPLAY_SETS.length} recordings and the baseline to ${FOLDER}. Commit them together.`);
}

if (path.basename(process.argv[1] ?? "") === "record-llm-fixtures.ts")
  void main().catch((error: unknown) => {
    console.error(`Nothing written. ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
