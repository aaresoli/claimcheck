import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeState } from "@/lib/runtime/types";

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
import { answerSecondReaderAction, approveAction, checkAction, submitDraftAction } from "@/app/actions/review";
import { scenarios } from "@/data/scenarios";
import type { Claim, EmailDraft } from "@/lib/domain/schemas";
import { staticRegistry } from "@/lib/domain/registry";
import { checkEmail } from "@/lib/pipeline";
import { verifyChain } from "@/lib/review/chain";
import { resultDigest } from "@/lib/review/hash";
import { buildQueueItems } from "@/lib/review/queue";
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

beforeEach(() => {
  asPersona("rev-brand");
  mem.state = null;
  problems = [];
  calls = [];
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

  it("an answer carries over to a re-check after an edit elsewhere, but not to another campaign", async () => {
    problems = [question()];
    const first = await check();
    await answer(first, notesOf(first)[0].id, REASON);
    const edited = await check({ ...draft, subject: `${draft.subject} ` });
    expect(openQuestions(notesOf(edited))).toEqual([]);
    expect((await approve(edited)).ok).toBe(true);
    const other = await checkAction({ campaign: { ...campaign, audience: "Someone else" }, draft });
    expect(openQuestions(notesOf(other))).toHaveLength(1);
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
});
