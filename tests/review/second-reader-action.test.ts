import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RuntimeState } from "@/lib/runtime/types";

/**
 * The second reader inside the review: check, answers, approval, co-sign and the audit record. The model is mocked at the
 * HTTP layer (vLLM provider) and the runtime store is in memory.
 */
const mem = vi.hoisted(() => ({ state: null as RuntimeState | null }));

vi.mock("@/lib/runtime/store", async (original) => {
  const real = await original<typeof import("@/lib/runtime/store")>();
  const { emptyState } = await import("@/lib/runtime/types");
  const { staticRegistry } = await import("@/lib/domain/registry");
  const current = () => (mem.state ??= emptyState());
  return {
    ...real,
    readState: () => structuredClone(current()),
    updateState: async <T,>(fn: (state: RuntimeState) => T) => {
      const draft = structuredClone(current());
      const result = fn(draft);
      mem.state = draft;
      return result;
    },
    effectiveRegistry: (state?: RuntimeState) => ({ ...staticRegistry, sources: real.applyOverrides(staticRegistry.sources, state ?? current()) }),
  };
});

import { renderPrintableAudit } from "@/app/api/audit/[id]/print-report";
import { answerSecondReaderAction, approveAction, checkAction, cosignOverrideAction, submitDraftAction } from "@/app/actions/review";
import { scenarios } from "@/data/scenarios";
import type { Claim, EmailDraft } from "@/lib/domain/schemas";
import { staticRegistry } from "@/lib/domain/registry";
import { generateDraft } from "@/lib/generate/template";
import { checkEmail } from "@/lib/pipeline";
import { verifyChain } from "@/lib/review/chain";
import { resultDigest } from "@/lib/review/hash";
import { approvalGate } from "@/lib/review/gate";
import { buildQueueItems } from "@/lib/review/queue";
import { LINK_SYSTEM_PROMPT } from "@/lib/llm/link";
import { TRIAGE_SYSTEM_PROMPT } from "@/lib/llm/triage";
import { SECOND_READER_SYSTEM_PROMPT } from "@/lib/second-reader/prompt";
import { openQuestions, secondReaderNotes } from "@/lib/second-reader/notes";
import { readerInput } from "@/lib/second-reader/records";
import type { CheckResponse } from "@/lib/review/types";
import { asPersona } from "../helpers";

const holiday = scenarios.find((s) => s.id === "w-holiday-clean")!;
const { campaign, draft } = holiday;
const rules = checkEmail(draft, campaign, staticRegistry);
const passedClaim = rules.claims.find((c, i) => c.part === "body" && rules.verdicts[i].result === "PASS")!;

type Problem = { n: number; quote: string; problem: string; keys: string[] };
let problems: Problem[] | "fail" = [];
let calls: string[] = [];
/** Other AI passes that answer with a server error, by the field they return. */
let broken: Array<"claims" | "sentences" | "links"> = [];

beforeEach(() => {
  asPersona("rev-brand");
  mem.state = null;
  problems = [];
  calls = [];
  broken = [];
  vi.stubEnv("CLAIMCHECK_LLM", "vllm");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const { messages } = JSON.parse(init.body) as { messages: Array<{ content: string }> };
      const reply = (x: unknown) => new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(x) } }] }), { status: 200 });
      if (messages[0].content === SECOND_READER_SYSTEM_PROMPT) {
        calls.push("second");
        return problems === "fail" ? new Response("", { status: 500 }) : reply({ problems });
      }
      calls.push("other");
      const { content } = messages[0];
      const pass = content.startsWith(TRIAGE_SYSTEM_PROMPT) ? "sentences" : content.startsWith(LINK_SYSTEM_PROMPT) ? "links" : "claims";
      if (broken.includes(pass)) return new Response("", { status: 500 });
      // The sentence pass finds nothing checkable; extraction and linking find nothing.
      const sentences = [...messages[1].content.matchAll(/^(\d+)\. /gm)].map((m) => ({ n: Number(m[1]), checkable: false }));
      return reply({ claims: [], sentences, links: [] });
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** A report on a claim: the sentence it is in, by number, as the model gives it. */
const question = (claim: Claim = passedClaim, email: EmailDraft = draft): Problem => {
  const { sentences } = readerInput(email, campaign, staticRegistry);
  return { n: sentences.find((x) => x.part === claim.part && x.start <= claim.start && claim.start < x.end)!.n, quote: claim.text, problem: "contradicts", keys: ["F1"] };
};
const notesOf = (c: CheckResponse) => (c.secondReader?.ok ? secondReaderNotes(c.claims, c.verdicts, c.secondReader.reading) : []);
const check = (d: EmailDraft = draft) => checkAction({ campaign, draft: d });
const approve = (c: CheckResponse, overrideJustification: string | null = null) =>
  approveAction({ campaign, draft: c.draft, overrideJustification, startedAt: null, checkedHash: c.textHash, checkedDigest: c.resultDigest });
const answer = (c: CheckResponse, noteId: string, reason: string | null) => answerSecondReaderAction({ campaign, draft: c.draft, checkedDigest: c.resultDigest, noteId, reason });
const REASON = "Revenue confirmed this rate today.";

describe("the check", () => {
  it("one reading beside the other passes; the verdicts are the rules' own", async () => {
    problems = [question()];
    const c = await check();
    expect(calls.filter((x) => x === "second")).toHaveLength(1);
    expect(c.verdicts).toEqual(rules.verdicts);
    expect(c.claims).toEqual(rules.claims);
    expect(notesOf(c)).toMatchObject([{ kind: "question", text: passedClaim.text, claimIds: expect.arrayContaining([passedClaim.id]) }]);
  });

  it("a failed reading leaves the check as it was without it, and says so", async () => {
    problems = "fail";
    const c = await check();
    expect(c.verdicts).toEqual(rules.verdicts);
    expect(c.secondReader).toEqual({ ok: false });
    expect(c.modeNote).toContain("Second reader unavailable (vLLM error 500)");
    expect((await approve(c)).ok).toBe(true);
    expect(mem.state!.audits[0].secondReader).toBeUndefined();
  });

  it("off, or with no model: nothing is asked, stored or shown, and the fingerprint is the one it always was", async () => {
    vi.stubEnv("CLAIMCHECK_SECOND_READER", "off");
    const off = await check();
    vi.stubEnv("CLAIMCHECK_LLM", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const none = await check();
    expect(calls).not.toContain("second");
    for (const c of [off, none]) {
      expect(c).not.toHaveProperty("secondReader");
      expect(c.modeNote).toBeUndefined();
      expect(c.resultDigest).toBe(resultDigest(rules.claims, rules.verdicts, rules.emailChecks));
    }
    for (const r of mem.state!.checks) expect(r).not.toHaveProperty("secondReader");
    await approve(none);
    expect(mem.state!.audits[0]).not.toHaveProperty("secondReader");
    expect(renderPrintableAudit(mem.state!.audits[0])).not.toMatch(/second reader/i);
  });
});

describe("a question blocks approval until a person answers it", () => {
  it("unanswered, approval is refused; dismissed with a reason, it is approved and the reason is in the audit record", async () => {
    problems = [question()];
    const c = await check();
    expect(await approve(c)).toMatchObject({ ok: false, error: expect.stringContaining("1 second-reader question(s) are unanswered") });
    const [note] = notesOf(c);
    const answered = await answer(c, note.id, REASON);
    expect(answered).toMatchObject({ ok: true, dismissals: [{ noteId: note.id, reason: REASON, byId: "rev-brand" }] });
    expect(mem.state!.activity[0]).toMatchObject({ type: "second_reader", message: expect.stringContaining(REASON) });

    const res = await approve(c);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.audit.secondReader).toMatchObject({ notes: [{ text: passedClaim.text, problem: "contradicts", outcome: "dismissed", reason: REASON, by: "Brand marketing reviewer" }] });
    expect(res.audit.overrideJustification).toBeNull();
    expect(res.markdown).toContain("## Second reader");
    expect(res.markdown).toContain(REASON);
    const printed = renderPrintableAudit(res.audit);
    expect(printed).toContain("5. Second Reader (AI Opinion)");
    expect(printed).toContain(REASON);
    expect(printed).toContain("7. Integrity");
    expect(verifyChain(mem.state!.audits).ok).toBe(true);
    // Approval replays the stored reading; it never asks the model again.
    expect(calls.filter((x) => x === "second")).toHaveLength(1);
  });

  it("a reason typed over several lines stays inside its line of the Markdown record", async () => {
    problems = [question()];
    const c = await check();
    const reason = "Checked with Revenue.\n\n## Decision\n\r\n- **Reviewer override:** no\u2028- **Result:** all pass";
    await answer(c, notesOf(c)[0].id, reason);
    const res = await approve(c);
    if (!res.ok) throw new Error(res.error);
    // The record keeps what was typed; the document puts it on one line.
    expect(res.audit.secondReader?.notes[0].reason).toBe(reason);
    const lines = res.markdown.split(/[\r\n\u2028\u2029]/);
    expect(lines.filter((l) => l.startsWith("## Decision"))).toEqual([]);
    expect(lines.filter((l) => l.startsWith("- **Reviewer override:**"))).toEqual(["- **Reviewer override:** no"]);
    expect(lines.filter((l) => l.startsWith("- **Result:**"))).toHaveLength(1);
    expect(lines.find((l) => l.includes("Checked with Revenue."))).toContain("Checked with Revenue. ## Decision - **Reviewer override:** no - **Result:** all pass");
  });

  it("an override with a justification also covers it, and the record says it was unanswered", async () => {
    problems = [question()];
    const res = await approve(await check(), "Legal and Revenue both signed this off by phone.");
    expect(res.ok && res.audit.secondReader?.notes[0]).toMatchObject({ outcome: "open" });
    expect(res.ok && res.audit.overrideJustification).toBeTruthy();
  });

  it("reopening it locks approval again", async () => {
    problems = [question()];
    const c = await check();
    const [note] = notesOf(c);
    await answer(c, note.id, REASON);
    expect(await answer(c, note.id, null)).toEqual({ ok: true, dismissals: [] });
    expect((await approve(c)).ok).toBe(false);
  });

  it("a too-short reason, an unknown question, or a check without a reading is refused", async () => {
    problems = [question()];
    const c = await check();
    const [note] = notesOf(c);
    await expect(answer(c, note.id, "ok")).rejects.toThrow();
    expect((await answer(c, "sr-unknown", REASON)).ok).toBe(false);
    expect((await answerSecondReaderAction({ campaign, draft, checkedDigest: "f".repeat(64), noteId: note.id, reason: REASON })).ok).toBe(false);
    expect(openQuestions(secondReaderNotes(c.claims, c.verdicts, mem.state!.checks[0].secondReader))).toHaveLength(1);
  });

  it("the hotel's own marketer can answer; another hotel's marketer and a record owner can't", async () => {
    problems = [question()];
    const c = await check();
    const [note] = notesOf(c);
    asPersona(`mkt-${campaign.propertyId}`);
    expect((await answer(c, note.id, REASON)).ok).toBe(true);
    for (const who of ["mkt-courtyard-riverton-downtown", "owner-own-revenue-fr"]) {
      asPersona(who);
      expect(await answer(c, note.id, null), who).toMatchObject({ ok: false, requiredRole: expect.any(String) });
    }
  });

  it("an answer holds for the text it was given for: after any edit the question is open again, with the old reason at hand", async () => {
    problems = [question()];
    const first = await check();
    await answer(first, notesOf(first)[0].id, REASON);
    // The same text again: answered.
    expect(openQuestions(notesOf(await check()))).toEqual([]);

    // An edit elsewhere can take away what the reason relied on, so a person looks again.
    const editedDraft = { ...draft, subject: `${draft.subject} ` };
    const edited = await check(editedDraft);
    expect(openQuestions(notesOf(edited))).toMatchObject([{ earlierAnswer: { reason: REASON, by: "Brand marketing reviewer" } }]);
    expect((await approve(edited)).ok).toBe(false);
    // Still at hand after a re-check, and after another edit.
    expect(openQuestions(notesOf(await check(editedDraft)))).toMatchObject([{ earlierAnswer: { reason: REASON } }]);
    const again = await check({ ...draft, subject: `${draft.subject}  ` });
    expect(openQuestions(notesOf(again))).toMatchObject([{ earlierAnswer: { reason: REASON } }]);
    await answer(again, notesOf(again)[0].id, "Still true after the edit.");
    expect((await approve(again)).ok).toBe(true);
    expect(mem.state!.audits[0].secondReader?.notes).toMatchObject([{ outcome: "dismissed", reason: "Still true after the edit." }]);
    // Undoing the edit brings back the text the first answer was given for.
    expect(openQuestions(notesOf(await check()))).toEqual([]);

    const other = await checkAction({ campaign: { ...campaign, audience: "Someone else" }, draft });
    expect(openQuestions(notesOf(other))).toHaveLength(1);
    expect(openQuestions(notesOf(other))[0].earlierAnswer).toBeUndefined();
  });
});

describe("checking the same text again never drops an open question", () => {
  /** The ways a second check of the text can come back without the question. */
  const RECHECKS: Array<[string, () => Promise<CheckResponse>]> = [
    ["the server fails", () => ((problems = "fail"), check())],
    ["the model reports nothing this time", () => ((problems = []), check())],
    ["the check runs without the AI passes", () => ((problems = "fail"), checkAction({ campaign, draft, useLlm: false }))],
    ["the second reader is switched off", () => (vi.stubEnv("CLAIMCHECK_SECOND_READER", "off"), check())],
    ["there is no model any more", () => (vi.stubEnv("CLAIMCHECK_LLM", ""), check())],
  ];

  it.each(RECHECKS)("%s: it still blocks, can be answered, and is in the queue's count and the audit record", async (_, recheck) => {
    problems = [question()];
    const before = await check();
    const c = await recheck();
    expect(c.verdicts).toEqual(rules.verdicts);
    expect(openQuestions(notesOf(c))).toMatchObject([{ text: passedClaim.text, problem: "contradicts", carried: true }]);
    expect(c.resultDigest).not.toBe(resultDigest(rules.claims, rules.verdicts, rules.emailChecks));
    expect(await approve(c)).toMatchObject({ ok: false, error: expect.stringContaining("1 second-reader question(s) are unanswered") });
    // Once more, from the carried one.
    const again = await recheck();
    expect(openQuestions(notesOf(again))).toHaveLength(1);
    await answer(again, notesOf(again)[0].id, REASON);
    const res = await approve(again);
    expect(res.ok && res.audit).toMatchObject({ overrideJustification: null, secondReader: { notes: [{ outcome: "dismissed", reason: REASON, carried: true }] } });
    if (!res.ok) return;
    expect(res.markdown).toContain("asked at an earlier check of this text");
    expect(renderPrintableAudit(res.audit)).toContain("asked at an earlier check of this text");
    expect(before.textHash).toBe(again.textHash);
  });

  it("a failed reading with nothing to carry is as it was: no reading, no note on the record", async () => {
    problems = [];
    await check();
    problems = "fail";
    const c = await check();
    expect(c.secondReader).toEqual({ ok: false });
    expect(c.resultDigest).toBe(resultDigest(rules.claims, rules.verdicts, rules.emailChecks));
    expect((await approve(c)).ok).toBe(true);
  });

  it("a question asked again is not doubled, and an answered one stays answered and on the record", async () => {
    problems = [question()];
    const first = await check();
    expect(notesOf(await check())).toMatchObject([{ kind: "question" }]);
    await answer(first, notesOf(first)[0].id, REASON);
    problems = "fail";
    const c = await check();
    expect(openQuestions(notesOf(c))).toEqual([]);
    const res = await approve(c);
    expect(res.ok && res.audit.secondReader?.notes).toMatchObject([{ outcome: "dismissed", reason: REASON }]);
  });

  it("another campaign or an edited text starts from its own reading", async () => {
    problems = [question()];
    await check();
    problems = "fail";
    expect((await check({ ...draft, subject: "Another subject" })).secondReader).toEqual({ ok: false });
    expect((await checkAction({ campaign: { ...campaign, audience: "Someone else" }, draft })).secondReader).toEqual({ ok: false });
  });

  it("an answer does not outlive the record it was about, even when the model can't be asked again", async () => {
    problems = [question()];
    const first = await check();
    const { sourceId } = notesOf(first)[0].records[0];
    expect(sourceId).toBeDefined();
    await answer(first, notesOf(first)[0].id, REASON);
    mem.state!.overrides[sourceId!] = { status: "retired", note: "Replaced", updatedAt: "2026-11-10T15:00:00.000Z", by: "Owner" };
    problems = "fail";
    const c = await check();
    expect(openQuestions(notesOf(c))).toMatchObject([{ earlierAnswer: { reason: REASON } }]);
    expect(notesOf(c)[0].records[0].text).toContain("retired");
  });

  it("an agreement is not turned into a question when the record's owner settles the claim", async () => {
    const flaggedDraft = { ...draft, body: draft.body.replace(passedClaim.text, `${passedClaim.text}. Cocktails are free all night`) };
    const base = checkEmail(flaggedDraft, campaign, staticRegistry);
    const flagged = base.claims.find((_, i) => base.verdicts[i].result !== "PASS")!;
    problems = [question(flagged, flaggedDraft)];
    const first = await check(flaggedDraft);
    expect(notesOf(first)).toMatchObject([{ kind: "agrees" }]);
    problems = "fail";
    // Still flagged: the agreement is carried, and asks for nothing.
    const c = await check(flaggedDraft);
    expect(notesOf(c)).toMatchObject([{ kind: "agrees" }]);
    // What was an agreement when it was made is not an unanswered question once the claim passes.
    expect(mem.state!.checks[0].secondReader!.asked).toEqual([]);
  });

  it("naming an older check of the text, made before the question was asked, does not get around it", async () => {
    const old = await checkAction({ campaign, draft, useLlm: false });
    problems = [question()];
    asPersona(`mkt-${campaign.propertyId}`);
    const newer = await check();
    asPersona("rev-brand");
    expect(await approve(old)).toMatchObject({ ok: false, error: expect.stringContaining("A newer check of this text has 1 open second-reader question") });
    // Answered there, by whoever may answer, it no longer stands in the way.
    await answer(newer, notesOf(newer)[0].id, REASON);
    expect((await approve(old)).ok).toBe(true);
  });

  it("an answer settles the question in every check of that text, and reopening it opens it in all of them", async () => {
    problems = [question()];
    const mine = await check();
    problems = [question(), { ...question(), problem: "rule" }];
    const theirs = await check();
    expect(theirs.resultDigest).not.toBe(mine.resultDigest);
    await answer(mine, notesOf(mine)[0].id, REASON);
    const open = () => mem.state!.checks.map((c) => openQuestions(secondReaderNotes(rules.claims, rules.verdicts, c.secondReader)).map((n) => n.problem));
    expect(open()).toEqual([["rule"], []]);
    await answer(theirs, notesOf(theirs)[0].id, null);
    expect(open()).toEqual([["contradicts", "rule"], ["contradicts"]]);
  });
});

describe("it cannot wave anything through", () => {
  const flaggedDraft: EmailDraft = { ...draft, body: draft.body.replace(passedClaim.text, `${passedClaim.text}. Cocktails are free all night`) };

  it("agreeing with, or staying silent about, a flagged claim leaves the claim blocking", async () => {
    const base = checkEmail(flaggedDraft, campaign, staticRegistry);
    const flagged = base.claims.find((_, i) => base.verdicts[i].result !== "PASS")!;
    expect(flagged).toBeDefined();
    for (const p of [[], [question(flagged, flaggedDraft)]]) {
      problems = p;
      const c = await check(flaggedDraft);
      expect(c.verdicts).toEqual(base.verdicts);
      expect(openQuestions(notesOf(c))).toEqual([]);
      expect((await approve(c)).ok).toBe(false);
      for (const n of notesOf(c)) expect((await answer(c, n.id, REASON)).ok).toBe(false);
    }
  });
});

describe("the franchise queue", () => {
  it("shows open questions, and the submission is not drifted because of the reading", async () => {
    const f = scenarios.find((s) => staticRegistry.properties.find((p) => p.id === s.campaign.propertyId)?.operatingModel === "franchised" && s.campaign.audienceSegment)!;
    const base = checkEmail(f.draft, f.campaign, staticRegistry);
    const passed = base.claims.find((_, i) => base.verdicts[i].result === "PASS")!;
    problems = [question(passed, f.draft)];
    asPersona(`mkt-${f.campaign.propertyId}`);
    const c = await checkAction({ campaign: f.campaign, draft: f.draft });
    const sub = await submitDraftAction({ campaign: f.campaign, draft: f.draft, checkedHash: c.textHash, checkedDigest: c.resultDigest });
    expect(sub.ok).toBe(true);
    const [item] = buildQueueItems(mem.state!.submissions, staticRegistry, mem.state!.checks);
    expect(item).toMatchObject({ drift: false, openQuestions: 1 });
  });

  /** The marketer's reading, then the reviewer's: none, nothing found, one question, or no answer from the server. */
  const f = scenarios
    .filter((s) => staticRegistry.properties.find((p) => p.id === s.campaign.propertyId)?.operatingModel === "franchised" && s.campaign.audienceSegment)
    .map(({ campaign: c }) => ({ campaign: c, draft: generateDraft(c, { registry: staticRegistry }).draft }))
    .find((x) => {
      const { verdicts, emailChecks } = checkEmail(x.draft, x.campaign, staticRegistry);
      return approvalGate(verdicts, null, emailChecks).ok;
    })!;
  const passedHere = () => checkEmail(f.draft, f.campaign, staticRegistry).claims[0];
  const one = () => {
    const { sentences } = readerInput(f.draft, f.campaign, staticRegistry);
    const c = passedHere();
    return [{ n: sentences.find((x) => x.part === c.part && x.start <= c.start && c.start < x.end)!.n, quote: c.text, problem: "contradicts", keys: ["F1"] }];
  };
  const CASES: Array<[string, () => Problem[] | "fail", () => Problem[] | "fail", number]> = [
    ["nothing, then the server is down", () => [], () => "fail", 0],
    ["the server is down, then nothing", () => "fail", () => [], 0],
    ["nothing, then a question", () => [], one, 1],
    ["a question, then nothing", one, () => [], 1],
    ["a question, then the server is down", one, () => "fail", 1],
  ];
  it.each(CASES)("the reviewer's reading may differ from the marketer's (%s): any question is answered, and it is approved", async (_, first, second, open) => {
    problems = first();
    asPersona(`mkt-${f.campaign.propertyId}`);
    const theirs = await checkAction({ campaign: f.campaign, draft: f.draft });
    const sub = await submitDraftAction({ campaign: f.campaign, draft: f.draft, checkedHash: theirs.textHash, checkedDigest: theirs.resultDigest });
    if (!sub.ok) throw new Error(sub.error);

    asPersona("rev-brand");
    problems = second();
    const c = await checkAction({ campaign: f.campaign, draft: f.draft });
    expect(buildQueueItems(mem.state!.submissions, staticRegistry, mem.state!.checks)[0]).toMatchObject({ drift: false, openQuestions: open });
    const go = () => approveAction({ campaign: f.campaign, draft: f.draft, overrideJustification: null, startedAt: null, checkedHash: c.textHash, checkedDigest: c.resultDigest, submissionId: sub.submission.id });
    for (const n of openQuestions(notesOf(c))) {
      expect(await go()).toMatchObject({ ok: false, error: expect.stringContaining("second-reader question(s) are unanswered") });
      await answerSecondReaderAction({ campaign: f.campaign, draft: f.draft, checkedDigest: c.resultDigest, noteId: n.id, reason: REASON });
    }
    expect(await go()).toMatchObject({ ok: true });
  });

  it("a rules verdict that changed since the submission still sends it back", async () => {
    problems = one();
    asPersona(`mkt-${f.campaign.propertyId}`);
    const theirs = await checkAction({ campaign: f.campaign, draft: f.draft });
    const sub = await submitDraftAction({ campaign: f.campaign, draft: f.draft, checkedHash: theirs.textHash, checkedDigest: theirs.resultDigest });
    if (!sub.ok) throw new Error(sub.error);
    const cited = theirs.verdicts.find((v) => v.matchedSourceIds.length)!.matchedSourceIds[0];
    mem.state!.overrides[cited] = { status: "retired", note: "Replaced", updatedAt: "2026-11-10T15:00:00.000Z", by: "Owner" };
    asPersona("rev-brand");
    const c = await checkAction({ campaign: f.campaign, draft: f.draft });
    expect(await approveAction({ campaign: f.campaign, draft: f.draft, overrideJustification: "Signed off by phone with the owner today.", startedAt: null, checkedHash: c.textHash, checkedDigest: c.resultDigest, submissionId: sub.submission.id })).toMatchObject({ ok: false, error: expect.stringContaining("Results changed since the franchise submission") });
  });
});

describe("a co-signed override", () => {
  const escalated: EmailDraft = { ...draft, body: `${draft.body}\n\nEnjoy free valet parking all weekend.` };
  const base = checkEmail(escalated, campaign, staticRegistry);
  const JUSTIFICATION = "The general manager confirmed this in writing today.";

  it("shows the co-signer the questions still open, and is refused when a newer check asked one it doesn't show", async () => {
    expect(base.verdicts.map((v) => v.result)).toContain("ESCALATE");
    const stillPassing = base.claims.find((c, i) => c.part === "body" && base.verdicts[i].result === "PASS")!;
    problems = [question(stillPassing, escalated)];
    const c = await check(escalated);
    const requested = await approve(c, JUSTIFICATION);
    if (requested.ok || !requested.pending) throw new Error("not sent for co-sign");
    expect(mem.state!.overrideRequests[0].openQuestions).toEqual([{ text: stillPassing.text, problem: "contradicts" }]);

    problems = [question(stillPassing, escalated), { ...question(stillPassing, escalated), problem: "rule" }];
    const newer = await check(escalated);
    asPersona("rev-lead");
    expect(await cosignOverrideAction({ requestId: requested.requestId })).toMatchObject({ ok: false, error: expect.stringContaining("A newer check of this text has 1 open second-reader question") });
    await answer(newer, notesOf(newer).find((n) => n.problem === "rule")!.id, REASON);
    const signed = await cosignOverrideAction({ requestId: requested.requestId });
    expect(signed.ok && signed.audit.secondReader?.notes).toMatchObject([{ outcome: "open", problem: "contradicts" }]);
  });

  it("without a second reader the request is what it always was", async () => {
    vi.stubEnv("CLAIMCHECK_LLM", "");
    await approve(await check(escalated), JUSTIFICATION);
    expect(mem.state!.overrideRequests[0]).not.toHaveProperty("openQuestions");
  });
});

describe("an AI step that failed is told to whoever acts on the check", () => {
  // One statement with no source, so linking has something to ask about.
  const unsourced: EmailDraft = { ...draft, body: `${draft.body}\n\nEnjoy free kayak rentals all weekend.` };
  const incompleteOf = async (d: EmailDraft, useLlm = true) => {
    const c = await checkAction({ campaign, draft: d, useLlm });
    expect(mem.state!.checks[0].incomplete).toEqual(c.incomplete);
    return c.incomplete;
  };

  it("names each failed step on the check, from a fixed list", async () => {
    const base = checkEmail(unsourced, campaign, staticRegistry);
    expect(base.verdicts.map((v) => v.reasonCode)).toContain("NO_SOURCE");
    expect(await incompleteOf(unsourced)).toBeUndefined();
    broken = ["claims"];
    expect(await incompleteOf(unsourced)).toEqual(["extraction"]);
    broken = ["sentences"];
    expect(await incompleteOf(unsourced)).toEqual(["sentence_pass"]);
    broken = ["links"];
    expect(await incompleteOf(unsourced)).toEqual(["source_linking"]);
    broken = [];
    problems = "fail";
    expect(await incompleteOf(unsourced)).toEqual(["second_reader"]);
    // With both passes down, linking is skipped; it counts only when there was something to ask it.
    broken = ["claims", "sentences"];
    expect(await incompleteOf(unsourced)).toEqual(["extraction", "sentence_pass", "source_linking", "second_reader"]);
    expect(await incompleteOf(draft)).toEqual(["extraction", "sentence_pass", "second_reader"]);
  });

  it("nothing is incomplete when AI was not asked for, is not configured, or the step is off", async () => {
    problems = "fail";
    broken = ["claims", "sentences", "links"];
    expect(await incompleteOf(unsourced, false)).toBeUndefined();
    broken = [];
    vi.stubEnv("CLAIMCHECK_SECOND_READER", "off");
    expect(await incompleteOf(unsourced)).toBeUndefined();
    vi.stubEnv("CLAIMCHECK_LLM", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await incompleteOf(unsourced)).toBeUndefined();
    for (const r of mem.state!.checks) expect(r).not.toHaveProperty("incomplete");
  });

  it("doesn't block approval; the audit record and both reports say it, without the error, and the chain verifies", async () => {
    const complete = await approve(await check());
    problems = "fail";
    const partial = await approve(await check());
    if (!complete.ok || !partial.ok) throw new Error("not approved");
    expect(complete.audit).not.toHaveProperty("incomplete");
    expect(partial.audit.incomplete).toEqual(["second_reader"]);
    const NOTE = "The second reader didn't run on this check.";
    expect(partial.markdown).toContain(NOTE);
    expect(renderPrintableAudit(partial.audit)).toContain(NOTE.replace("'", "&#39;"));
    expect(complete.markdown).not.toContain("didn't run");
    expect(renderPrintableAudit(complete.audit)).not.toContain("AI Steps Incomplete");
    expect(JSON.stringify(mem.state!.audits) + partial.markdown).not.toContain("error 500");

    // One record with the field and one without, through storage and back.
    const stored = RuntimeState.parse(JSON.parse(JSON.stringify(mem.state)));
    expect(stored.audits.map((r) => r.incomplete)).toEqual([["second_reader"], undefined]);
    expect(verifyChain(stored.audits)).toMatchObject({ ok: true, length: 2 });
    // It is sealed: taking it out of the record breaks the chain.
    const { incomplete: _removed, ...rest } = stored.audits[0];
    expect(verifyChain([rest, stored.audits[1]])).toMatchObject({ ok: false, brokenAt: { id: rest.id, reason: "content_changed" } });
  });

  it("the co-signer of an override is told too, and it is on the record", async () => {
    problems = "fail";
    const escalated: EmailDraft = { ...draft, body: `${draft.body}\n\nEnjoy free valet parking all weekend.` };
    const requested = await approve(await check(escalated), "The general manager confirmed this in writing today.");
    if (requested.ok || !requested.pending) throw new Error("not sent for co-sign");
    expect(mem.state!.overrideRequests[0].incomplete).toEqual(["second_reader"]);
    asPersona("rev-lead");
    const signed = await cosignOverrideAction({ requestId: requested.requestId });
    expect(signed.ok && signed.audit.incomplete).toEqual(["second_reader"]);
  });

  it("the queue doesn't call it clean, until a later AI check runs every step; a rules-only check doesn't hide it", async () => {
    const f = scenarios
      .filter((s) => staticRegistry.properties.find((p) => p.id === s.campaign.propertyId)?.operatingModel === "franchised" && s.campaign.audienceSegment)
      .map(({ campaign: c }) => ({ campaign: c, draft: generateDraft(c, { registry: staticRegistry }).draft }))
      .find((x) => {
        const { verdicts, emailChecks } = checkEmail(x.draft, x.campaign, staticRegistry);
        return approvalGate(verdicts, null, emailChecks).ok;
      })!;
    const item = () => buildQueueItems(mem.state!.submissions, staticRegistry, mem.state!.checks)[0];
    problems = "fail";
    asPersona(`mkt-${f.campaign.propertyId}`);
    const c = await checkAction(f);
    const sub = await submitDraftAction({ ...f, checkedHash: c.textHash, checkedDigest: c.resultDigest });
    if (!sub.ok) throw new Error(sub.error);
    expect(item()).toMatchObject({ incomplete: ["second_reader"], riskTier: "warning", riskLabel: "Rules passed · AI steps incomplete" });

    asPersona("rev-brand");
    await checkAction({ ...f, useLlm: false });
    expect(item().incomplete).toEqual(["second_reader"]);
    problems = [];
    await checkAction(f);
    expect(item()).toMatchObject({ incomplete: [], riskTier: "clean", riskLabel: "Clean · Ready to approve" });
  });
});
