import { describe, expect, it } from "vitest";
import type { SecondReaderProblem, SecondReaderReport, SecondReading } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { carryForward, unseenQuestions } from "@/lib/second-reader/carry";
import { openQuestions, reportIds, secondReaderNotes } from "@/lib/second-reader/notes";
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

  const RECORD = { key: "F1", sourceId: "SRC-1", text: "one [approved]: x" };
  const base = { ...reports[0], records: [RECORD] };
  const answered = (r: SecondReaderReport, hash = "same") => ({ hash, campaignKey: "k", secondReader: reading([r], { dismissals: [answer(reportIds([r])[0])], asked: reportIds([r]) }) });
  /** A new check of the text "same" for the campaign "k", after the given earlier ones (newest first). */
  const next = (fresh: SecondReaderReport[] | null, checks: Array<ReturnType<typeof answered>>, over: Partial<Parameters<typeof carryForward>[0]> = {}) =>
    carryForward({ fresh: fresh ? reading(fresh) : undefined, hash: "same", campaignKey: "k", checks, claims: check.claims, verdicts: check.verdicts, notesOf: (c) => secondReaderNotes(check.claims, check.verdicts, c.secondReader), records: [RECORD], ...over });
  const state = (r: SecondReading | undefined) => secondReaderNotes(check.claims, check.verdicts, r).map((n) => (n.dismissal ? "answered" : n.earlierAnswer ? "asked again, with the old reason" : "open"));

  it("holds for the same text only, and lapses when the problem or the cited record changes", () => {
    const earlier = [answered(base)];
    expect(state(next([base], earlier))).toEqual(["answered"]);
    expect(state(next(null, earlier))).toEqual(["answered"]);
    expect(state(next([base], earlier, { hash: "edited" }))).toEqual(["asked again, with the old reason"]);
    expect(state(next([{ ...base, start: base.start + 5000, end: base.end + 5000 }], earlier, { hash: "edited" }))).toEqual(["asked again, with the old reason"]);
    expect(state(next([{ ...base, sentence: "Something else now." }], earlier, { hash: "edited" }))).toEqual(["open"]);
    expect(state(next([base], earlier, { campaignKey: "another" }))).toEqual(["open"]);
    // Another problem with the same words is another question; the answered one stays beside it.
    expect(state(next([{ ...base, problem: "rule" }], earlier))).toEqual(["open", "answered"]);
    const retired = { ...RECORD, text: "one [retired]: x" };
    expect(state(next([{ ...base, records: [retired] }], earlier))).toEqual(["asked again, with the old reason"]);
    expect(state(next(null, earlier, { records: [retired] }))).toEqual(["asked again, with the old reason"]);
    expect(next(null, earlier, { records: [retired] })!.reports[0].records).toEqual([retired]);
  });

  it("an answer about a record's old wording doesn't cover the same question about its new wording", () => {
    const mine = answered(base);
    const newer = { ...mine, secondReader: reading([{ ...base, records: [{ ...RECORD, text: "one [approved]: y" }] }]) };
    const unseen = (checks: Array<typeof mine>) => unseenQuestions(mine, checks, (c) => secondReaderNotes(check.claims, check.verdicts, c.secondReader)).length;
    expect(unseen([newer, mine])).toBe(1);
    // The same wording under another key is the same question; an older check never stands in the way.
    expect(unseen([{ ...mine, secondReader: reading([{ ...base, records: [{ ...RECORD, key: "F9" }] }]) }, mine])).toBe(0);
    expect(unseen([mine, newer])).toBe(0);
  });

  it("a question reopened in the newest check of the text stays open", () => {
    const reopened = { ...answered(base), secondReader: reading([base]) };
    expect(state(next([base], [reopened, answered(base)]))).toEqual(["open"]);
    expect(state(next([base], [answered(base), reopened]))).toEqual(["answered"]);
  });

  it("an edit that is undone brings its answer back", () => {
    const edited = { ...answered(base, "edited"), secondReader: next([base], [answered(base)], { hash: "edited" })! };
    expect(state(next([base], [edited, answered(base)]))).toEqual(["answered"]);
  });

  it("twins keep their own answers when only one of them is reported again", () => {
    const twin = { ...base, start: base.start + 500, end: base.end + 500 };
    const ids = reportIds([base, twin]);
    const both = { hash: "same", campaignKey: "k", secondReader: reading([base, twin], { dismissals: [answer(ids[0])], asked: ids }) };
    const again = secondReaderNotes(check.claims, check.verdicts, next([twin], [both]));
    expect(again.map((n) => [n.start === twin.start, Boolean(n.dismissal)])).toEqual([[true, false], [false, true]]);
  });

  it("two identical questions in one email are answered one by one", () => {
    const twin = { ...reports[0], start: reports[0].start + 500, end: reports[0].end + 500 };
    const ids = reportIds([reports[0], twin]);
    expect(new Set(ids).size).toBe(2);
  });
});
