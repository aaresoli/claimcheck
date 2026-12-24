import { describe, expect, it } from "vitest";
import type { SecondReaderProblem, SecondReaderReport } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { carriedDismissals, openQuestions, reportIds, secondReaderNotes } from "@/lib/second-reader/notes";
import { SecondReaderProblem as Problems } from "@/lib/domain/schemas";
import { innCampaign as campaign, linkRegistry as registry } from "../link/fixture";
import { quayDraft as draft, reading, report } from "./fixture";

/** The second reader's trust rule (lib/second-reader/notes.ts): it may only add scrutiny. */

const check = checkEmail(draft, campaign, registry);
const freeze = <T>(x: T): T => {
  if (x && typeof x === "object") Object.values(Object.freeze(x)).forEach(freeze);
  return x;
};
const passed = check.claims.filter((_, i) => check.verdicts[i].result === "PASS");
const flagged = check.claims.filter((_, i) => check.verdicts[i].result !== "PASS");
const on = (c: (typeof check.claims)[number], problem: SecondReaderProblem = "contradicts"): SecondReaderReport => ({
  part: c.part,
  start: c.start,
  end: c.end,
  text: c.text,
  sentence: c.text,
  problem,
  records: [],
});
const notes = (reports: SecondReaderReport[], over = {}) => secondReaderNotes(check.claims, check.verdicts, reading(reports, over));

describe("it can only add scrutiny", () => {
  it("the fixture email has claims of both kinds", () => {
    expect(passed.length).toBeGreaterThan(0);
    expect(flagged.length).toBeGreaterThan(0);
  });

  it("whatever it reports, on any text and with any problem, no claim or verdict changes", () => {
    const before = JSON.stringify([check.claims, check.verdicts, check.emailChecks]);
    freeze(check);
    const everything = [...check.claims.flatMap((c) => Problems.options.map((p) => on(c, p))), report("Come and slow down for a while.")];
    const all = notes(everything);
    expect(all).toHaveLength(everything.length);
    expect(JSON.stringify([check.claims, check.verdicts, check.emailChecks])).toBe(before);
    // A note has nowhere to say "pass": it agrees with a flag or asks a question.
    expect(new Set(all.map((n) => n.kind))).toEqual(new Set(["agrees", "question"]));
    for (const n of all) expect(Object.keys(n)).not.toContain("result");
  });

  it("silence clears nothing: no report means no note, and flagged claims stay flagged", () => {
    expect(notes([])).toEqual([]);
    expect(secondReaderNotes(check.claims, check.verdicts, null)).toEqual([]);
    expect(flagged.length).toBe(check.verdicts.filter((v) => v.result !== "PASS").length);
  });

  it("a report on a flagged claim is an agreement, attached to it, and asks for nothing", () => {
    const [n] = notes([on(flagged[0])]);
    expect(n).toMatchObject({ kind: "agrees" });
    expect(n.claimIds).toContain(flagged[0].id);
    expect(openQuestions([n])).toEqual([]);
  });

  it("a report on a passed claim is a question for a person; the claim still says PASS", () => {
    const [n] = notes([on(passed[0])]);
    expect(n).toMatchObject({ kind: "question", claimIds: expect.arrayContaining([passed[0].id]) });
    expect(openQuestions([n])).toHaveLength(1);
    expect(check.verdicts[check.claims.indexOf(passed[0])].result).toBe("PASS");
  });

  it("a report on text no check read is a question too", () => {
    const [n] = notes([report("Come and slow down for a while.", { problem: "no_record" })]);
    expect(n).toMatchObject({ kind: "question", claimIds: [] });
  });

  it("the overlap is by place, not by words: the same words elsewhere, or in the subject, touch no claim", () => {
    const c = flagged[0];
    const [n] = notes([{ ...on(c), part: c.part === "subject" ? "body" : "subject", start: 9000, end: 9010 }]);
    expect(n).toMatchObject({ kind: "question", claimIds: [] });
  });
});

describe("a wide quote", () => {
  const wide = { ...on(passed[0]), start: Math.min(...check.claims.map((c) => c.start)), end: Math.max(...check.claims.map((c) => c.end)), text: draft.body, sentence: draft.body };

  it("that covers flagged and passed claims agrees on the first and asks about the others", () => {
    const all = notes([wide]);
    const body = (list: typeof passed) => list.filter((c) => c.part === wide.part).map((c) => c.id);
    expect(all.map((n) => n.kind)).toEqual(["agrees", "question"]);
    expect(all[0].claimIds).toEqual(body(flagged));
    expect(all[1].claimIds).toEqual(body(passed));
    expect(openQuestions(all)).toHaveLength(1);
    expect(new Set(all.map((n) => n.id)).size).toBe(2);
  });

  it("an answer closes the question, and the agreement stays", () => {
    const [id] = reportIds([wide]);
    const all = notes([wide], { dismissals: [{ noteId: id, reason: "Checked with Revenue.", at: "", by: "A", byId: "a" }] });
    expect(openQuestions(all)).toEqual([]);
    expect(all.map((n) => Boolean(n.dismissal))).toEqual([false, true]);
  });
});

describe("a person's answer", () => {
  const reports = [on(passed[0]), report("Come and slow down for a while.")];
  const [first, second] = reportIds(reports);
  const answer = (noteId: string) => ({ noteId, reason: "Checked with Revenue.", at: "2026-11-12T10:00:00.000Z", by: "A. Reviewer", byId: "r-1" });

  it("closes that question only, and keeps it on the record", () => {
    const all = notes(reports, { dismissals: [answer(first)] });
    expect(all[0]).toMatchObject({ kind: "question", dismissal: { reason: "Checked with Revenue." } });
    expect(openQuestions(all).map((n) => n.id)).toEqual([second]);
  });

  it("does not hide an agreement, and a dismissal for an unknown question does nothing", () => {
    const f = on(flagged[0]);
    const all = notes([f, ...reports], { dismissals: [answer(reportIds([f])[0]), answer("sr-unknown")] });
    expect(all[0].kind).toBe("agrees");
    expect(all[0].dismissal).toBeUndefined();
    expect(openQuestions(all)).toHaveLength(2);
  });

  it("holds after an edit elsewhere, and lapses when the sentence, the problem or the cited record changes", () => {
    const base = { ...reports[0], records: [{ key: "F1", sourceId: "SRC-1", text: "one [approved]: x" }] };
    const id = reportIds([base])[0];
    const earlier = [{ secondReader: reading([base], { dismissals: [answer(id)] }) }];
    const carried = (over: Partial<SecondReaderReport>) => carriedDismissals([{ ...base, ...over }], earlier).length;
    expect(carried({})).toBe(1);
    expect(carried({ start: base.start + 40, end: base.end + 40 })).toBe(1);
    expect(carried({ sentence: "Something else now." })).toBe(0);
    expect(carried({ problem: "rule" })).toBe(0);
    expect(carried({ records: [{ key: "F1", sourceId: "SRC-1", text: "one [retired]: x" }] })).toBe(0);
  });

  it("a question reopened in the newest check that asked it stays open", () => {
    const closed = { secondReader: reading([reports[0]], { dismissals: [answer(first)] }) };
    const reopened = { secondReader: reading([reports[0]]) };
    expect(carriedDismissals([reports[0]], [reopened, closed])).toEqual([]);
    expect(carriedDismissals([reports[0]], [{}, closed, reopened])).toHaveLength(1);
  });

  it("two identical questions in one email are answered one by one", () => {
    const twin = { ...reports[0], start: reports[0].start + 500, end: reports[0].end + 500 };
    const ids = reportIds([reports[0], twin]);
    expect(new Set(ids).size).toBe(2);
  });
});
