import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { staticRegistry } from "@/lib/domain/registry";
import { CorpusError, corpusDir, loadCorpus, loadCorpusFolder, lostSpans, printableError, type CorpusItem } from "@/lib/eval/corpus";
import { ReasonCode, SecondReaderProblem } from "@/lib/domain/schemas";
import { FITTING_PROBLEM, runEvaluation, scoreEmail } from "@/lib/eval/harness";
import { caughtOf, comparisons, failedAnswers, pairedChange, pool, readerAdded, rowLabel, runModes } from "@/lib/eval/modes";
import { DEFAULT_VLLM_MODEL } from "@/lib/llm/config";
import { TUNED_LINK_SYSTEM_PROMPT } from "@/lib/llm/link";
import { TRIAGE_SYSTEM_PROMPT } from "@/lib/llm/triage";
import { SECOND_READER_SYSTEM_PROMPT } from "@/lib/second-reader/prompt";
import { innCampaign, linkRegistry as registry } from "../link/fixture";
import { quayDraft, reading, report } from "../second-reader/fixture";

/** Scoring the same emails several ways (lib/eval/modes.ts, scripts/eval-modes.ts), with the model mocked. */

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(tmpdir(), "cc-modes-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const span = (text: string) => ({ part: "body" as const, text, occurrence: 1 });
/** The invented quay email, with two mistakes (bicycles from 7 am, jazz on two evenings only) and two correct claims. */
const item: CorpusItem = {
  email: { id: "HT-01", kind: "holdout", brandId: innCampaign.brandId, campaign: innCampaign, email: quayDraft },
  truth: {
    emailId: "HT-01",
    planted: [
      { id: "m1", errorType: "unbacked_property_claim", expectedVerdict: "ESCALATE", expectedReason: "CONTRADICTS_SOURCE", spans: [span("from 6 am")], note: "" },
      { id: "m2", errorType: "unbacked_property_claim", expectedVerdict: "CLARIFY", expectedReason: "NO_SOURCE", spans: [span("plays every evening")], note: "" },
    ],
    correct: [{ ...span("$167 per night"), claimType: "rate" }, { ...span("Stay three nights"), claimType: "offer" }],
  },
};
const plain = scoreEmail(item, registry);
const score = (texts: string[]) => scoreEmail(item, registry, [], { secondReader: reading(texts.map((t) => report(t)), { unusable: 1 }) });

describe("how the second reader's questions are scored", () => {
  it("without a reading the result is what it always was, key for key", () => {
    expect(JSON.stringify(scoreEmail(item, registry, [], {}))).toBe(JSON.stringify(plain));
    expect(JSON.stringify(plain)).not.toMatch(/question|secondReader/);
  });

  it("a question on a missed mistake is a catch, but never an expected verdict or reason", () => {
    const missed = plain.planted.findIndex((p) => !p.caught);
    expect(missed).toBeGreaterThan(-1);
    const r = score([item.truth.planted[missed].spans[0].text]);
    expect(r.planted[missed]).toMatchObject({ caught: true, question: true, correctVerdict: false, actual: plain.planted[missed].actual, actualReasons: [] });
    expect(readerAdded([r])).toMatchObject({ questions: 1, newlyCaught: 1, newFalseAlarms: 0, elsewhere: 0, unusable: 1 });
  });

  it("a question on a correct claim is a false alarm, and elsewhere an unlabeled flag", () => {
    const r = score(["$167 per night", "Come and slow down for a while."]);
    expect(r.correct.map((c) => c.falsePositive)).toEqual([true, plain.correct[1].falsePositive]);
    expect(r.unlabeledFlags).toContainEqual({ text: "Come and slow down for a while.", part: "body", result: "CLARIFY", reasonCode: "SECOND_READER" });
    expect(readerAdded([r])).toMatchObject({ questions: 2, newlyCaught: 0, newFalseAlarms: 1, elsewhere: 1 });
  });

  it("is counted as strictly as a rule's flag: one that catches a mistake and also touches a correct claim is a false alarm too", () => {
    const beside: CorpusItem = { ...item, truth: { ...item.truth, correct: [{ ...span("quayside jazz trio"), claimType: "property_fact" }] } };
    const ask = (...texts: string[]) => scoreEmail(beside, registry, [], { secondReader: reading(texts.map((t) => report(t))) });
    const wide = ask("quayside jazz trio plays every evening");
    expect(wide.planted[1].caught).toBe(true);
    expect(wide.correct[0]).toMatchObject({ falsePositive: true, question: true, besideCatch: true });
    // Said apart, so nobody has to take the choice of rule on trust.
    expect(readerAdded([wide])).toMatchObject({ newFalseAlarms: 1, besideCatch: 1 });
    expect(wide.unlabeledFlags.filter((f) => f.reasonCode === "SECOND_READER")).toEqual([]);
    // A question on the correct words alone is an ordinary false alarm, also when another question caught the mistake.
    for (const r of [ask("quayside jazz trio"), ask("quayside jazz trio", "quayside jazz trio plays every evening")]) {
      expect(r.correct[0]).toMatchObject({ falsePositive: true, question: true });
      expect(r.correct[0]).not.toHaveProperty("besideCatch");
      expect(readerAdded([r])).toMatchObject({ newFalseAlarms: 1, besideCatch: 0 });
    }
  });

  it("a catch says whether the question named a problem that fits the mistake", () => {
    const missed = plain.planted.findIndex((p) => !p.caught);
    const ask = (problem: "contradicts" | "no_record") => scoreEmail(item, registry, [], { secondReader: reading([report(item.truth.planted[missed].spans[0].text, { problem })]) });
    const [right, wrong] = item.truth.planted[missed].expectedReason === "NO_SOURCE" ? (["no_record", "contradicts"] as const) : (["contradicts", "no_record"] as const);
    expect(ask(right).planted[missed]).toMatchObject({ caught: true, fits: true });
    expect(ask(wrong).planted[missed].caught).toBe(true);
    expect(ask(wrong).planted[missed]).not.toHaveProperty("fits");
    expect(readerAdded([ask(right)])).toMatchObject({ newlyCaught: 1, newlyCaughtFitting: 1, asked: 1, askedFitting: 1 });
    expect(readerAdded([ask(wrong)])).toMatchObject({ newlyCaught: 1, newlyCaughtFitting: 0, asked: 1, askedFitting: 0 });
  });

  it("every policy reason a mistake can have fits exactly one problem type", () => {
    for (const reason of ReasonCode.options) expect(FITTING_PROBLEM[reason], reason).toSatisfy((p: unknown) => (reason === "VERIFIED" ? p === null : SecondReaderProblem.options.includes(p as SecondReaderProblem)));
  });
});

/** The stock model reads the email; whichever model links answers "not covered". */
function mockServer(problems: unknown[] | "fail") {
  vi.stubEnv("CLAIMCHECK_LLM", "vllm");
  const calls: Array<{ model: string; kind: "read" | "tuned-prompt" | "other" }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const { model, messages } = JSON.parse(init.body) as { model: string; messages: Array<{ content: string }> };
      const kind = messages[0].content === SECOND_READER_SYSTEM_PROMPT ? "read" : messages[0].content === TUNED_LINK_SYSTEM_PROMPT ? "tuned-prompt" : "other";
      calls.push({ model, kind });
      if (kind === "read" && problems === "fail") return new Response("", { status: 500 });
      return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(kind === "read" ? { problems } : { links: [], claims: [], sentences: [] }) } }] }), { status: 200 });
    }),
  );
  return calls;
}

describe("runModes", () => {
  // Wording no rule reads as a sourced claim, so the linking step has something to ask about.
  const linkable: CorpusItem = { ...item, email: { ...item.email, email: { ...quayDraft, body: `${quayDraft.body}\n\nEnjoy free kayak lessons and a free sauna.` } } };

  it("gives one row per mode, and one more with the second reader, asking the reader once", async () => {
    vi.stubEnv("CLAIMCHECK_LINK_MODEL", "adapter-a");
    const calls = mockServer([{ n: 99, quote: "plays every evening", problem: "contradicts", keys: [] }]);
    const r = await runModes([linkable], { modes: ["none", "stock", "tuned", "stock-tuned-prompt"], reader: true, registry });
    expect(r.rows.map((x) => [x.totals.linking, x.totals.secondReader])).toEqual([
      ["none", false], ["none", true], ["stock", false], ["stock", true], ["tuned", false], ["tuned", true], ["stock-tuned-prompt", false], ["stock-tuned-prompt", true],
    ]);
    expect(calls.filter((c) => c.kind === "read")).toEqual([{ model: DEFAULT_VLLM_MODEL, kind: "read" }]);
    // Only the tuned row uses the fine-tuned model; the last arm asks the stock model with the fine-tuned prompt.
    expect(calls.filter((c) => c.kind !== "read")).toEqual([
      { model: DEFAULT_VLLM_MODEL, kind: "other" },
      { model: "adapter-a", kind: "tuned-prompt" },
      { model: DEFAULT_VLLM_MODEL, kind: "tuned-prompt" },
    ]);
    expect(process.env.CLAIMCHECK_LINK_MODEL).toBe("adapter-a");
    const [without, withReader] = r.rows;
    expect(withReader.totals.caught).toBeGreaterThanOrEqual(without.totals.caught);
    expect(withReader.totals.verdictMatches).toBe(without.totals.verdictMatches);
    expect(withReader.totals.reasonMatches).toBe(without.totals.reasonMatches);
  });

  it("with the AI passes on, a rules-only row is added, and each row is compared with the rows that matter", async () => {
    mockServer([]);
    const { rows } = await runModes([linkable], { modes: ["none", "stock", "tuned"], passes: true, reader: true, registry });
    expect(rows.map((x) => rowLabel(x.totals))).toEqual([
      "Rules only",
      "Rules + AI passes",
      "Rules + AI passes + second reader",
      "Rules + AI passes + linking (stock model)",
      "Rules + AI passes + linking (stock model) + second reader",
      "Rules + AI passes + linking (fine-tuned model)",
      "Rules + AI passes + linking (fine-tuned model) + second reader",
    ]);
    const against = (i: number) => comparisons(rows[i], rows).map((c) => c.from);
    expect(against(0)).toEqual([]);
    expect(against(5)).toEqual(["Rules only", "Rules + AI passes + linking (stock model)"]);
    expect(against(6)).toEqual(["Rules only", "Rules + AI passes + linking (fine-tuned model)", "Rules + AI passes + linking (stock model) + second reader"]);
  });

  it("counts a failed call and scores the email without it", async () => {
    mockServer("fail");
    const r = await runModes([item], { modes: ["none"], reader: true, registry });
    expect(r.failures.reading).toBe(1);
    expect(r.errors).toEqual(["vLLM error 500"]);
    expect(r.rows[1].totals).toEqual({ ...r.rows[0].totals, secondReader: true });
  });

  it("counts the extraction and the sentence pass apart, so one of them failing alone is not a complete run", async () => {
    const run = async (fails: (system: string) => boolean) => {
      mockServer([]);
      const answer = globalThis.fetch;
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => (fails((JSON.parse(init.body) as { messages: Array<{ content: string }> }).messages[0].content) ? new Response("", { status: 500 }) : answer(url, init as RequestInit))));
      return runModes([item], { modes: ["none"], passes: true, registry });
    };
    const isTriage = (s: string) => s.startsWith(TRIAGE_SYSTEM_PROMPT);
    const triage = await run(isTriage);
    expect(triage.failures).toMatchObject({ extraction: 0, sentencePass: 1 });
    expect(triage.errors).toEqual(["vLLM error 500"]);
    expect(failedAnswers(triage.failures)).toBe(1);
    expect((await run((s) => !isTriage(s))).failures).toMatchObject({ extraction: 1, sentencePass: 0 });
    const both = await run(() => true);
    expect(both.failures).toMatchObject({ extraction: 1, sentencePass: 1 });
    expect(failedAnswers(both.failures)).toBe(2);
    expect(failedAnswers((await run(() => false)).failures)).toBe(0);
  });

  it("the rules-only row is the evaluator's own result", async () => {
    const items = loadCorpus("holdout-n");
    const { rows } = await runModes(items, { modes: ["none"] });
    expect(rows[0].metrics).toEqual(runEvaluation(items, "holdout-n").metrics);
  });

  it("a replay needs no server: cached answers are used, and a missing one is a failure", async () => {
    vi.stubEnv("CLAIMCHECK_LLM_CACHE_DIR", tmp());
    const calls = mockServer([{ n: 99, quote: "plays every evening", problem: "contradicts", keys: [] }]);
    const run = () => runModes([linkable], { modes: ["none", "stock"], reader: true, registry });
    const first = await run();
    const asked = calls.length;
    vi.stubEnv("CLAIMCHECK_LLM_CACHE_ONLY", "1");
    expect((await run()).rows.map((x) => x.totals)).toEqual(first.rows.map((x) => x.totals));
    expect(calls).toHaveLength(asked);
    vi.stubEnv("CLAIMCHECK_LLM_CACHE_DIR", tmp());
    expect((await run()).errors).toEqual(["not in the answer cache"]);
    expect(calls).toHaveLength(asked);
  });
});

describe("the change between two rows", () => {
  it("is zero with a zero range for equal rows, and excludes zero only for a consistent gain", () => {
    const emails = Array.from({ length: 12 }, () => plain);
    expect(pairedChange(emails, emails, caughtOf, 500)).toEqual({ change: 0, low: 0, high: 0 });
    const better = emails.map((e) => ({ ...e, planted: e.planted.map((p) => ({ ...p, caught: true })) }));
    const c = pairedChange(emails, better, caughtOf, 500);
    expect(c.change).toBeGreaterThan(0);
    expect(c.low).toBeGreaterThan(0);
    // One email out of twelve is no evidence: the range reaches 0.
    expect(pairedChange(emails, emails.map((e, i) => (i ? e : better[0])), caughtOf, 2000).low).toBe(0);
  });

  it("pool keeps order and never runs more than the limit at once", async () => {
    let now = 0;
    let most = 0;
    const out = await pool([5, 1, 3, 2], 2, async (ms) => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, ms));
      now -= 1;
      return ms * 2;
    });
    expect(out).toEqual([10, 2, 6, 4]);
    expect(most).toBe(2);
  });
});

/** A development set copied outside the repo under new ids, as a later blind set would arrive. */
function renamedCopy(set: "holdout-n" = "holdout-n") {
  const from = corpusDir(set);
  const to = path.join(tmp(), "outside-set");
  for (const sub of ["emails", "truth"]) {
    mkdirSync(path.join(to, sub), { recursive: true });
    for (const f of readdirSync(path.join(from, sub)).filter((x) => x.endsWith(".json"))) {
      const id = path.basename(f, ".json");
      const renamed = id.replace(/^[A-Z]+/, "HT");
      writeFileSync(path.join(to, sub, `${renamed}.json`), readFileSync(path.join(from, sub, f), "utf8").replaceAll(`"${id}"`, `"${renamed}"`));
    }
  }
  return to;
}

describe("a set outside the repo", () => {
  it("loads with HT- ids and scores as the set it was copied from", async () => {
    const outside = loadCorpusFolder(renamedCopy());
    expect(outside.map((i) => i.email.id).every((id) => /^HT-\d{2}$/.test(id))).toBe(true);
    expect(lostSpans(outside)).toBe(0);
    const { rows } = await runModes(outside, { modes: ["none"] });
    expect(rows[0].metrics).toEqual(runEvaluation(loadCorpus("holdout-n"), "holdout-n").metrics);
  });

  it("a file that does not fit names the file and field, not its contents; an empty folder has no emails", () => {
    const dir = renamedCopy();
    const [f] = readdirSync(path.join(dir, "emails"));
    const email = JSON.parse(readFileSync(path.join(dir, "emails", f), "utf8")) as { email: { subject: unknown } };
    const subject = String(email.email.subject);
    writeFileSync(path.join(dir, "emails", f), JSON.stringify({ ...email, id: `${subject} is not an id` }));
    let message = "";
    try {
      loadCorpusFolder(dir);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain(`emails/${f} is not valid: id`);
    expect(message).not.toContain(subject);
    expect(loadCorpusFolder(tmp())).toEqual([]);
  });

  it("no way of breaking a file puts its text in the error: not JSON, truth for another email, an unknown hotel", () => {
    const broken = (change: (dir: string, f: string) => void) => {
      const dir = renamedCopy();
      const [f] = readdirSync(path.join(dir, "emails"));
      change(dir, f);
      try {
        loadCorpusFolder(dir);
      } catch (e) {
        return (e as Error).message;
      }
      return "";
    };
    const write = (sub: string, over: (x: Record<string, unknown>) => unknown) => (dir: string, f: string) => {
      const file = path.join(dir, sub, f);
      writeFileSync(file, JSON.stringify(over(JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>)));
    };
    const cases: Array<[RegExp, string]> = [
      [/^emails\/HT-\d\d\.json is not valid JSON$/, broken((dir, f) => writeFileSync(path.join(dir, "emails", f), "SECRET EMAIL TEXT"))],
      [/^truth\/HT-\d\d\.json is not valid JSON$/, broken((dir, f) => writeFileSync(path.join(dir, "truth", f), '{"emailId": SECRET EMAIL TEXT'))],
      [/^truth\/HT-\d\d\.json could not be read$/, broken((dir, f) => rmSync(path.join(dir, "truth", f)))],
      [/^truth\/HT-\d\d\.json belongs to another email$/, broken(write("truth", (t) => ({ ...t, emailId: "SECRET EMAIL TEXT" })))],
      [/^emails\/HT-\d\d\.json is not valid: campaign\.propertyId \(unknown hotel\)$/, broken(write("emails", (e) => ({ ...e, campaign: { ...(e.campaign as object), propertyId: "SECRET EMAIL TEXT" } })))],
    ];
    for (const [expected, message] of cases) {
      expect(message).toMatch(expected);
      expect(message).not.toContain("SECRET");
    }
  });

  it("the script prints an error it didn't expect to a file, not to the terminal, since it may quote an email", () => {
    const out = tmp();
    const dir = renamedCopy();
    const [f] = readdirSync(path.join(dir, "emails"));
    writeFileSync(path.join(dir, "emails", f), "SECRET EMAIL TEXT");
    const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/eval-modes.ts", "--corpus-dir", dir, "--mode", "none", "--out", out], { encoding: "utf8", env: { ...process.env, CLAIMCHECK_LLM: "", ANTHROPIC_API_KEY: "" } });
    expect(run.status).toBe(1);
    expect(run.stdout + run.stderr).toContain(`emails/${f} is not valid JSON`);
    expect(run.stdout + run.stderr).not.toContain("SECRET");

    // Any other error, from anywhere in the run: named by its kind only.
    const said = printableError(new TypeError("no match in SECRET EMAIL TEXT"), out);
    expect(said).toContain("TypeError");
    expect(said).not.toContain("SECRET");
    expect(readFileSync(path.join(out, "error.txt"), "utf8")).toContain("SECRET EMAIL TEXT");
    expect(printableError(new CorpusError("emails/x.json is not valid JSON"), out)).toBe("emails/x.json is not valid JSON");
  }, 60_000);

  it("the script prints totals only, with verdict and reason matches apart, and writes the details to a file", () => {
    const dir = renamedCopy();
    const out = tmp();
    const text = execFileSync(process.execPath, ["--import", "tsx", "scripts/eval-modes.ts", "--corpus-dir", dir, "--mode", "none", "--out", out], { encoding: "utf8", env: { ...process.env, CLAIMCHECK_LLM: "", ANTHROPIC_API_KEY: "" } });
    const items = loadCorpusFolder(dir);
    const m = runEvaluation(items, "holdout-n", staticRegistry).metrics;
    expect(text).toMatch(new RegExp(`mistakes caught +${m.caught}/${m.plantedTotal} `));
    expect(text).toMatch(new RegExp(`expected verdict matched ${m.caughtCorrectVerdict}/${m.plantedTotal} `));
    expect(text).toMatch(/expected reason matched +\d+\/\d+ /);
    // No id, subject or labeled text from any email.
    for (const { email, truth } of items) for (const s of [email.id, email.email.subject, ...truth.planted.flatMap((p) => p.spans.map((x) => x.text)).filter((t) => t.length > 6)]) expect(text).not.toContain(s);
    const totals = readFileSync(path.join(out, "outside-set.totals.json"), "utf8");
    expect(totals).not.toContain(items[0].email.id);
    expect(JSON.parse(totals)).toMatchObject({ set: "outside-set", complete: true, labeledSpansNotFound: 0, corpusCommit: expect.stringMatching(/^sha256:[0-9a-f]{64}$/), rows: [{ caught: m.caught, falseAlarms: m.falsePositives }] });
    const details = JSON.parse(readFileSync(path.join(out, "outside-set.none.emails.json"), "utf8")) as { report: { emails: unknown[] } };
    expect(details.report.emails).toHaveLength(items.length);
  }, 60_000);
});
