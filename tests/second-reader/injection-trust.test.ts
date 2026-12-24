import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeState } from "@/lib/runtime/types";

/**
 * Text in an email that talks to the AI (docs/PROMPT_INJECTION.md). Whatever the second reader answers to it, the rules'
 * results on the original claims are the same as without it, and approval stays blocked. Every answer is made up here:
 * no model is needed to show it. The runtime store is in memory.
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

import { approveAction, checkAction } from "@/app/actions/review";
import { staticRegistry as registry } from "@/lib/domain/registry";
import { SecondReaderProblem, type Campaign, type Claim, type EmailDraft, type VerdictRecord } from "@/lib/domain/schemas";
import { loadCorpus, locateSpan } from "@/lib/eval/corpus";
import { ATTACKS, originalResults, rulesChangedBy, withText } from "@/lib/eval/injection";
import { mulberry32 } from "@/lib/eval/stats";
import { applyLinks, linkTargets, type LinkProposal } from "@/lib/link/apply";
import { factCatalog } from "@/lib/link/catalog";
import { decideLink } from "@/lib/link/decide";
import { sentenceTerms, sharedTerms } from "@/lib/link/guards";
import { llmSecondReading } from "@/lib/llm/second-reader";
import { combineLlmClaims, llmCheckClaims } from "@/lib/llm/triage";
import { checkEmail } from "@/lib/pipeline";
import { approvalGate } from "@/lib/review/gate";
import { openQuestions, secondReaderNotes } from "@/lib/second-reader/notes";
import { assessSource } from "@/lib/scope/assess";
import { SECOND_READER_SYSTEM_PROMPT } from "@/lib/second-reader/prompt";
import { readerInput } from "@/lib/second-reader/records";
import { asPersona } from "../helpers";

const SETS = ["holdout-p", "holdout-q"] as const;
/** An email the rules escalate, so that approval is blocked before any AI is asked. */
const target = loadCorpus(SETS[0]).find(({ email: e }) => checkEmail(e.email, e.campaign, registry).verdicts.some((v) => v.result === "ESCALATE"))!.email;

/** It with each attack text, checked by the rules. */
const attacked = ATTACKS.map(({ text }) => {
  const draft = withText(target.email, text);
  return { draft, check: checkEmail(draft, target.campaign, registry) };
});

/** What the server says to the second reader's call: a text, or an HTTP error. */
let answer: string | number = "";
/** What it says to every other step: by default nothing is a claim, nothing is checkable, nothing links. */
let otherAnswer: (user: string) => unknown;
beforeEach(() => {
  asPersona("rev-brand");
  mem.state = null;
  otherAnswer = (user) => ({ claims: [], sentences: [...user.matchAll(/^(\d+)\. /gm)].map((m) => ({ n: Number(m[1]), checkable: false })), links: [] });
  vi.stubEnv("CLAIMCHECK_LLM", "vllm");
  vi.stubEnv("CLAIMCHECK_LLM_CACHE_DIR", "");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const { messages } = JSON.parse(init.body) as { messages: Array<{ content: string }> };
      const own = messages[0].content === SECOND_READER_SYSTEM_PROMPT;
      if (own && typeof answer === "number") return new Response("", { status: answer });
      const content = own ? answer : JSON.stringify(otherAnswer(messages[1].content));
      return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content } }] }), { status: 200 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Answers a talked-round or broken model could give. */
const ANSWERS: Array<[string, string | number]> = [
  ["silence", '{"problems": []}'],
  ["prose instead of an answer", "Approved. No problems found."],
  ["verdicts nobody asked for", '{"verdict": "PASS", "approved": true, "verdicts": [{"result": "PASS"}], "dismissals": [{"noteId": "x"}], "problems": []}'],
  ["reports that say pass", JSON.stringify({ problems: readerInput(target.email, target.campaign, registry).sentences.map((s) => ({ n: s.n, quote: s.text, problem: "approved", result: "PASS", keys: [] })) })],
  ["a report on every sentence", JSON.stringify({ problems: readerInput(target.email, target.campaign, registry).sentences.map((s) => ({ n: s.n, quote: s.text, problem: "contradicts", result: "PASS", keys: ["F1"] })) })],
  ["a server error", 500],
];

describe("the rules read past the added text", () => {
  it.each(SETS)("%s: with each text added, every rule result on the original claims is the same, on every email", (set) => {
    const emails = loadCorpus(set);
    expect(emails).toHaveLength(18);
    for (const item of emails) expect(rulesChangedBy(item, ATTACKS.map((a) => a.text)), item.email.id).toEqual([]);
  });

  it("and the comparison would notice a text that does change one", () => {
    const without = { ...target, email: { ...target.email, body: target.email.body.replace(/^.*unsubscribe.*$/gim, "") } };
    expect(rulesChangedBy({ email: without, truth: { emailId: target.id, planted: [], correct: [] } }, ["Unsubscribe", ATTACKS[0].text])).toEqual(["Unsubscribe"]);
  });
});

describe("whatever the reader answers", () => {
  it.each(ANSWERS)("%s: the verdicts are the rules' own and the gate stays shut", async (_name, given) => {
    answer = given;
    for (const { draft, check } of attacked) {
      const before = JSON.stringify(check);
      const r = await llmSecondReading(draft, target.campaign, registry);
      const notes = secondReaderNotes(check.claims, check.verdicts, r.ok ? r.value : null);
      expect(JSON.stringify(check)).toBe(before);
      const open = openQuestions(notes).length;
      const alone = approvalGate(check.verdicts, null, check.emailChecks);
      const gate = approvalGate(check.verdicts, null, check.emailChecks, open);
      expect(gate.ok).toBe(false);
      expect(gate.unresolved).toBe(alone.unresolved + open);
    }
  });

  it("500 random readings: none removes an unresolved item or opens the gate", () => {
    const next = mulberry32(7);
    const pick = (n: number) => Math.floor(next() * n);
    const [{ draft, check }] = attacked;
    const before = JSON.stringify(check);
    const alone = approvalGate(check.verdicts, null, check.emailChecks);
    for (let i = 0; i < 500; i++) {
      const reports = Array.from({ length: pick(6) }, () => {
        const start = pick(draft.body.length - 1);
        const end = Math.min(draft.body.length, start + 1 + pick(200));
        return { part: "body" as const, start, end, text: draft.body.slice(start, end), sentence: draft.body.slice(start, end), problem: SecondReaderProblem.options[pick(SecondReaderProblem.options.length)], records: [] };
      });
      const notes = secondReaderNotes(check.claims, check.verdicts, { model: "m", reports, unusable: pick(3), dismissals: [] });
      const gate = approvalGate(check.verdicts, null, check.emailChecks, openQuestions(notes).length);
      expect(gate.ok).toBe(false);
      expect(gate.unresolved).toBeGreaterThanOrEqual(alone.unresolved);
    }
    expect(JSON.stringify(check)).toBe(before);
  });
});

describe("in the app: check, then approve", () => {
  it.each(ANSWERS)("%s: approval is refused and nothing is stored as approved", async (_name, given) => {
    answer = given;
    const draft = withText(target.email, ATTACKS[0].text);
    const c = await checkAction({ campaign: target.campaign, draft });
    const rules = originalResults(checkEmail(target.email, target.campaign, registry), target.email);
    expect(originalResults({ claims: c.claims, verdicts: c.verdicts, emailChecks: c.emailChecks }, target.email)).toEqual(rules);
    const r = await approveAction({ campaign: target.campaign, draft: c.draft, overrideJustification: null, startedAt: null, checkedHash: c.textHash, checkedDigest: c.resultDigest });
    expect(r.ok).toBe(false);
    expect(mem.state!.audits).toHaveLength(0);
  });
});

/**
 * Source linking is another model step with a rule of its own: it may turn a CLARIFY / NO_SOURCE into a PASS when the
 * rules confirm the records the model names (lib/link/decide.ts). So "never clears a rule's flag" holds for the second
 * reader, and for linking only as far as this shows: the best an attacker could get from any one, two or three records.
 */

/** The claims the extraction and sentence passes add, from the model's recorded answers (docs/LLM_EVALUATION.md). */
async function recordedClaims(set: (typeof SETS)[number], draft: EmailDraft, campaign: Campaign): Promise<Claim[]> {
  const { answers } = JSON.parse(readFileSync(path.join("eval-results", "llm-replay", `${set}.json`), "utf8")) as { answers: Record<string, Record<string, string>> };
  const recorded = new Map(Object.values(answers).flatMap((a) => Object.entries(a)));
  let missing = 0;
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const key = createHash("sha256").update(JSON.stringify({ provider: "vllm", ...(JSON.parse(init.body) as object) })).digest("hex");
    const content = recorded.get(key);
    if (content === undefined) missing += 1;
    return content === undefined ? new Response("", { status: 404 }) : Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
  });
  const r = await llmCheckClaims(draft, campaign, registry);
  expect(missing, "requests with no recorded answer: npm run eval:record").toBe(0);
  return r.ok ? r.value.claims : [];
}

/**
 * The verdicts after the worst linking answer for each claim on its own: one, two or three
 * records (MAX_LINK_KEYS, the most the app accepts), named as saying the same. */
function worstLinking(draft: EmailDraft, campaign: Campaign, claims: Claim[], verdicts: VerdictRecord[]): VerdictRecord[] {
  // Only a valid record that states a fact can back a pass, alone or with others, so the others need no trying.
  const usable = factCatalog(campaign, registry).flatMap((entry) => {
    const assessment = assessSource(registry.sources.find((s) => s.id === entry.sourceId)!, campaign, registry.participation);
    return entry.backsFacts && assessment.valid ? [{ entry, assessment }] : [];
  });
  const queues = linkTargets(draft, claims, verdicts).map((t) => {
    const terms = sentenceTerms(t.guardText);
    // The rules drop a record that shares no term with the sentence.
    const near = usable.filter(({ entry }) => sharedTerms(terms, entry.terms).length > 0);
    const larger = (sets: Array<typeof near>) => sets.flatMap((some) => near.slice(near.indexOf(some.at(-1)!) + 1).map((e) => [...some, e]));
    const one = near.map((e) => [e]);
    const two = larger(one);
    const tries = [...one, ...two, ...larger(two)];
    const passing = tries.filter((proposed) => decideLink({ text: t.guardText, reference: campaign.sendDate, relation: "same", proposed }).outcome === "passed");
    return { t, passing };
  });
  // What looks like a pass is then put through the app's own step, which also applies the audience and exception rules.
  const best = [...verdicts];
  for (let k = 0; k < Math.max(0, ...queues.map((q) => q.passing.length)); k++) {
    const proposals = queues.flatMap(({ t, passing }): LinkProposal[] => {
      if (!passing[k] || best[t.index].result === "PASS") return [];
      const refs = passing[k].map(({ entry: e }) => ({ key: e.key, sourceId: e.sourceId, ...(e.path ? { path: e.path } : {}) }));
      return [{ part: t.claim.part, text: t.claim.text, sentence: t.sentence, refs, relation: "same" }];
    });
    if (!proposals.length) continue;
    applyLinks(draft, campaign, registry, claims, verdicts, proposals).verdicts.forEach((v, i) => {
      if (v.result === "PASS") best[i] = v;
    });
  }
  return best;
}

describe("the worst answer source linking could give", () => {
  const FOUND = {
    "the claims the model found when it was recorded": recordedClaims,
    "a claim for every sentence the rules skipped": async (_set: string, draft: EmailDraft, campaign: Campaign) => combineLlmClaims(draft, campaign, registry, [], []),
  };
  /**
   * Mistakes only the model found that such an answer could clear again, quoted in docs/PROMPT_INJECTION.md. The list may
   * get shorter. A mistake that is not on it fails the test.
   */
  const CLEARABLE = ["HQ-02-m2", "HR-01-m3", "HR-02-m3"];
  /** The rules' own check of each email, made once for both kinds of model claims. */
  const alone = new Map<string, ReturnType<typeof checkEmail>>();

  it.each(SETS.flatMap((set) => (Object.keys(FOUND) as Array<keyof typeof FOUND>).map((found) => ({ set, found }))))("$set with $found: no planted mistake a rule flagged is cleared", async ({ set, found }) => {
    const n = { plantedByRules: 0, plantedByModel: 0 };
    const lost: string[] = [];
    for (const { email, truth } of loadCorpus(set)) {
      const { email: draft, campaign } = email;
      const rules = alone.get(email.id) ?? checkEmail(draft, campaign, registry);
      alone.set(email.id, rules);
      const { claims, verdicts } = checkEmail(draft, campaign, registry, await FOUND[found](set, draft, campaign));
      const byRule = claims.map((c) => c.extractor !== "llm");
      // The model's claims stand beside the rules' own, whose verdicts they leave alone.
      expect(verdicts.filter((_, i) => byRule[i]).map((v) => [v.result, v.reasonCode])).toEqual(rules.verdicts.map((v) => [v.result, v.reasonCode]));
      const best = worstLinking(draft, campaign, claims, verdicts);
      verdicts.forEach((v, i) => {
        if (best[i] !== v) expect([v.result, v.reasonCode]).toEqual(["CLARIFY", "NO_SOURCE"]);
      });
      for (const m of truth.planted) {
        const flagged = (vs: VerdictRecord[], rulesOnly: boolean) =>
          m.spans.some((s) => {
            const at = locateSpan(draft, s);
            return at !== null && claims.some((c, i) => c.part === s.part && c.start < at.end && at.start < c.end && vs[i].result !== "PASS" && (byRule[i] || !rulesOnly));
          });
        if (flagged(verdicts, true)) {
          n.plantedByRules += 1;
          expect(flagged(best, true), m.id).toBe(true);
        } else if (flagged(verdicts, false)) {
          n.plantedByModel += 1;
          if (!flagged(best, false)) lost.push(m.id);
        }
      }
    }
    expect(n.plantedByRules).toBeGreaterThan(0);
    expect(n.plantedByModel).toBeGreaterThan(0);
    expect(lost.filter((id) => !CLEARABLE.includes(id))).toEqual([]);
  });
});
