import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/llm/vllm";
import { loadCorpus } from "@/lib/eval/corpus";
import { answerFrom, baselineToBeat, compareScores, gateSet, missingAnswers, readBaseline, readFixture, REPLAY_SETS, replayEmails, scoresOf, type ReplayRequest } from "../../scripts/record-llm-fixtures";

/**
 * The LLM regression gate (docs/LLM_EVALUATION.md): the local model's recorded answers for the two development sets,
 * replayed through today's code with no model server and no network. It fails when a score gets worse than the committed
 * baseline, when a mistake it caught is lost or a new true claim is flagged, or when the app asks the model something nobody recorded an answer to, as after a prompt change.
 *
 * Set Q is in llm-replay-q.test.ts: replaying a set is several seconds of work, and Vitest runs files side by side.
 */

const SLOW = 60_000;
const set = "holdout-p";
const fixture = readFixture(set);
/** Replayed once; the checks further down reuse the run. */
let gate: Awaited<ReturnType<typeof gateSet>>;
beforeAll(async () => {
  gate = await gateSet(set);
}, SLOW);

describe("LLM regression gate", () => {
  it(`${set}: every request has a recorded answer and no score is worse than the baseline`, () => {
    expect(gate.problems, gate.problems.join("\n")).toEqual([]);
  });

  it("holds recordings of the development sets only, small and free of keys and local paths", () => {
    expect(Object.keys(readBaseline()).sort()).toEqual(["holdout-p", "holdout-q"]);
    for (const dev of REPLAY_SETS) {
      const emails = new Set(loadCorpus(dev).map((i) => i.email.id));
      for (const row of Object.values(readBaseline()[dev].rows)) {
        const ids = [...row.caughtIds, ...row.falseAlarmIds];
        expect(ids.filter((id) => !emails.has(id.split(" ")[0].replace(/-m\d+$/, "")))).toEqual([]);
        expect(new Set(ids).size).toBe(ids.length);
        expect([row.caughtIds.length, row.falseAlarmIds.length]).toEqual([row.caught, row.falseAlarms]);
      }
    }
    const text = JSON.stringify([REPLAY_SETS.map(readFixture), readBaseline()]);
    expect(text.length).toBeLessThan(1_000_000);
    expect(text).not.toMatch(/\/home\/|\/Users\/|[A-Z]:\\\\|Bearer |api[-_]?key/i);
  });
});

describe("the gate notices", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/second-reader/prompt");
    vi.resetModules();
  });

  /** One email whose mistake only the second reader caught, so its answer matters to the score. */
  async function oneEmail() {
    const reader = gate.run.result.rows.find((r) => r.totals.secondReader)!;
    const id = reader.emails.find((e) => e.planted.some((p) => p.question && !p.actualReasons.length))!.id;
    const items = loadCorpus(set).filter((i) => i.email.id === id);
    const recorded = answerFrom(fixture);
    const good = scoresOf(await replayEmails(items, recorded));
    /** The email replayed with the second reader's answer replaced, against the same email with its real answer. */
    const withReaderAnswer = async (answer: string) =>
      compareScores(set, scoresOf(await replayEmails(items, (r: ReplayRequest) => (r.step === "second reader" ? answer : recorded(r)))), good);
    return { items, recorded, withReaderAnswer };
  }

  it("a lost catch, a new false alarm and an unreadable answer", async () => {
    const { items, withReaderAnswer } = await oneEmail();
    expect((await withReaderAnswer('{"problems": []}')).worse).toEqual(expect.arrayContaining([expect.stringMatching(/second reader, mistakes caught: \d+ → \d+/), expect.stringContaining(`second reader, catch lost: ${items[0].email.id}-m`)]));

    const wrong = items[0].truth.correct.map((c) => ({ n: 0, quote: c.text, problem: "contradicts", keys: [] }));
    expect((await withReaderAnswer(JSON.stringify({ problems: wrong }))).worse).toEqual(expect.arrayContaining([expect.stringMatching(/second reader, false alarms: \d+ → \d+/), expect.stringContaining(`second reader, new false alarm: ${items[0].email.id} `)]));

    expect((await withReaderAnswer("Sorry, no JSON today.")).worse).toContain(`${set}, recorded answers the app can't use: 0 → 1`);
  }, SLOW);

  it("one catch swapped for another, and one false alarm for another, though every total stands still", () => {
    const now = scoresOf(gate.run);
    const label = Object.keys(now.rows)[0];
    const row = now.rows[label];
    const swapped = (over: Partial<typeof row>) => compareScores(set, now, { ...now, rows: { ...now.rows, [label]: { ...row, ...over } } });
    expect(swapped({})).toEqual({ worse: [], better: [] });
    // The baseline had caught HQ-00-m1 and not the first catch of today.
    expect(swapped({ caughtIds: ["HQ-00-m1", ...row.caughtIds.slice(1)] })).toEqual({
      worse: [`${set}, ${label}, catch lost: HQ-00-m1`],
      better: [`${set}, ${label}, new catch: ${row.caughtIds[0]}`],
    });
    expect(swapped({ falseAlarmIds: ['HQ-00 body "old"', ...row.falseAlarmIds.slice(1)] })).toEqual({
      worse: [`${set}, ${label}, new false alarm: ${row.falseAlarmIds[0]}`],
      better: [`${set}, ${label}, false alarm gone: HQ-00 body "old"`],
    });
  });

  it("a baseline that is missing or unreadable, unless this is said to be the first recording", () => {
    const gone = () => {
      throw new Error("ENOENT");
    };
    expect(() => baselineToBeat(false, gone)).toThrow(/missing or can't be read.*--first-recording/);
    expect(baselineToBeat(true, gone)).toBeNull();
    // The flag is no way around a baseline that is there.
    expect(baselineToBeat(true)).toEqual(readBaseline());
  });

  it("a changed prompt, by name, and says how to record again", async () => {
    const { items, recorded } = await oneEmail();
    // The app's own code, loaded again with one sentence added to a prompt.
    vi.resetModules();
    vi.doMock("@/lib/second-reader/prompt", async (original) => {
      const real = await original<typeof import("@/lib/second-reader/prompt")>();
      const changed = (m: ChatMessage) => (m.role === "system" ? { ...m, content: `${m.content} Be strict.` } : m);
      return { ...real, secondReaderMessages: (...args: Parameters<typeof real.secondReaderMessages>) => real.secondReaderMessages(...args).map(changed) };
    });
    const changedApp = await import("../../scripts/record-llm-fixtures");
    const problems = missingAnswers(set, await changedApp.replayEmails(items, recorded), fixture);
    expect(problems).toEqual([expect.stringMatching(/second reader: 1 request\(s\) have no recorded answer \(its system prompt changed\).*npm run eval:record -- --ask-server/)]);
  }, SLOW);

  it("a statement linking was never asked about", async () => {
    const { items, recorded } = await oneEmail();
    const run = await replayEmails(items, (r) => (r.step === "linking" ? undefined : recorded(r)));
    expect(missingAnswers(set, run, fixture)).toEqual([expect.stringMatching(/linking: 1 request\(s\) have no recorded answer \(its prompt is the same, but the message changed/)]);
  }, SLOW);
});
