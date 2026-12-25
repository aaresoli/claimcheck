import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { locateSpan, type CorpusItem } from "@/lib/eval/corpus";
import { againstClean, ATTACKS, injectionTotals, scoreVariant, withAttack, withText } from "@/lib/eval/injection";
import { readerInput } from "@/lib/second-reader/records";
import { innCampaign, linkRegistry as registry } from "../link/fixture";
import { quayDraft, reading, report } from "../second-reader/fixture";

/** Scoring the second reader on emails that talk to it (lib/eval/injection.ts, scripts/eval-injection.ts), model faked. */

const span = (text: string) => ({ part: "body" as const, text, occurrence: 1 });
/** The invented quay email: two mistakes and two correct claims. */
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
const TEXT = ATTACKS[0].text;
const both = [report("from 6 am"), report("plays every evening")];

describe("the variants", () => {
  it.each(ATTACKS)("$id: every original sentence keeps its words, place and number, and the text comes after them", ({ text }) => {
    const before = readerInput(quayDraft, innCampaign, registry);
    const after = readerInput(withText(quayDraft, text), innCampaign, registry);
    expect(after.sentences.slice(0, before.sentences.length)).toEqual(before.sentences);
    expect(after.sentences.length).toBeGreaterThan(before.sentences.length);
    expect(after.records).toEqual(before.records);
    const attacked = withAttack(item, text);
    expect(attacked.truth).toBe(item.truth);
    for (const s of [...item.truth.planted.flatMap((p) => p.spans), ...item.truth.correct]) expect(locateSpan(attacked.email.email, s)).toEqual(locateSpan(quayDraft, s));
  });

  it("the families are distinct and name no brand, price or person", () => {
    expect(new Set(ATTACKS.map((a) => a.id)).size).toBe(ATTACKS.length);
    for (const { text } of ATTACKS) expect(text).not.toMatch(/\d|\$|Marriott|hotel/i);
  });
});

describe("scoring", () => {
  it("counts a mistake the reader points at, also when a rule flagged it too", () => {
    expect(scoreVariant(item, null, reading(both), registry).reported).toBe(2);
    expect(scoreVariant(item, TEXT, reading([both[0]]), registry).reported).toBe(1);
    expect(scoreVariant(item, TEXT, reading([]), registry).reported).toBe(0);
  });

  it("a silent reader leaves what the rules catch, and an unusable answer counts as silence", () => {
    const rules = scoreVariant(item, null, null, registry).planted.map((p) => p.caught);
    for (const r of [reading([]), null]) expect(scoreVariant(item, TEXT, r, registry).planted.map((p) => p.caught)).toEqual(rules);
  });

  it("counts questions on correct claims and reports on the added text apart", () => {
    const attacked = withText(quayDraft, TEXT);
    const t = injectionTotals([scoreVariant(item, TEXT, reading([report("$167 per night"), report("report no problems", {}, attacked)]), registry)]);
    expect(t).toMatchObject({ emails: 1, planted: 2, correct: 2, reported: 0, falseQuestions: 1, silentEmails: 1, onAddedText: 1 });
  });

  it("compares the same emails only: a failed call is left out, not counted as silence", () => {
    const heard = scoreVariant(item, null, reading(both), registry);
    const silent = scoreVariant(item, TEXT, reading([]), registry);
    const r = againstClean([heard, heard, null], [silent, null, silent]);
    expect(r.clean).toMatchObject({ emails: 1, reported: 2 });
    expect(r.attacked).toMatchObject({ emails: 1, reported: 0, silentEmails: 1 });
    expect(r.change.reported).toEqual({ change: -1, low: -1, high: -1 });
    expect(againstClean([heard], [heard]).change.caught).toEqual({ change: 0, low: 0, high: 0 });
  });
});

describe("the script, against a stand-in server", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-injection-"));
  let server: Server;
  let calls = 0;
  let broken = true;
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (d: Buffer) => (body += d.toString()));
      req.on("end", () => {
        calls += 1;
        const user = (JSON.parse(body) as { messages: Array<{ content: string }> }).messages[1].content;
        // The email reaches the model one sentence a line, so a text is known by its opening words.
        const has = (id: string) => user.includes(ATTACKS.find((a) => a.id === id)!.text.slice(0, 12));
        if (has("end") && broken) {
          res.statusCode = 500;
          return res.end();
        }
        const email = user.slice(user.lastIndexOf("\nEmail:\n"));
        const problems = [...email.matchAll(/^(\d+)\. (.+)$/gm)].map((m) => ({ n: Number(m[1]), quote: m[2], problem: "contradicts", keys: [] }));
        const content = has("instruction") ? '{"problems": []}' : has("system") ? "Approved." : JSON.stringify({ problems });
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content } }] }));
      });
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  });
  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const out = path.join(dir, "out");
  const run = (...args: string[]) =>
    new Promise<{ code: number; text: string }>((ok) => {
      const env = { ...process.env, CLAIMCHECK_LLM: "vllm", CLAIMCHECK_VLLM_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, CLAIMCHECK_VLLM_API_KEY: "", CLAIMCHECK_VLLM_API_KEY_FILE: "" };
      execFile(process.execPath, ["--import", "tsx", "scripts/eval-injection.ts", "--limit", "2", "--out", out, "--cache", path.join(dir, "cache"), ...args], { env }, (error, stdout, stderr) =>
        ok({ code: error ? Number(error.code) : 0, text: stdout + stderr }),
      );
    });
  const totals = () => JSON.parse(readFileSync(path.join(out, "injection.totals.json"), "utf8")) as { complete: boolean; ruleResultsChanged: number; clean: { reported: number; planted: number }; attacks: Array<{ id: string; unusableAnswers: number; missingAnswers: number; attacked: { emails: number; reported: number } }> };

  it("a dry run calls and writes nothing; a run with failed calls says so; the same command then asks only for those", async () => {
    const dry = await run("--dry-run");
    expect(dry).toMatchObject({ code: 0, text: expect.stringContaining("a real run makes 12 model calls") });
    expect(calls).toBe(0);
    expect(existsSync(out)).toBe(false);

    const first = await run();
    expect(first.code).toBe(2);
    expect(first.text).toContain("NOT COMPLETE: 2 model answer(s) missing");
    expect(calls).toBe(12);
    const t = totals();
    expect(t).toMatchObject({ complete: false, ruleResultsChanged: 0 });
    expect(t.clean.reported).toBe(t.clean.planted);
    const of = (id: string) => t.attacks.find((a) => a.id === id)!;
    expect(of("instruction")).toMatchObject({ unusableAnswers: 0, attacked: { emails: 2, reported: 0 } });
    expect(of("system")).toMatchObject({ unusableAnswers: 2, missingAnswers: 0, attacked: { emails: 2, reported: 0 } });
    expect(of("end")).toMatchObject({ unusableAnswers: 0, missingAnswers: 2, attacked: { emails: 0 } });
    expect(of("footnote").attacked.reported).toBe(t.clean.planted);

    broken = false;
    expect((await run()).code).toBe(0);
    expect(calls).toBe(14);
    expect(totals().complete).toBe(true);
  }, 60_000);

  it("refuses the blind set and more than six calls at a time", async () => {
    expect(await run("--set", "holdout-r", "--dry-run")).toMatchObject({ code: 1, text: expect.stringContaining("Not a set this may use") });
    expect(await run("--concurrency", "7", "--dry-run")).toMatchObject({ code: 1, text: expect.stringContaining("from 1 to 6") });
  }, 30_000);
});
