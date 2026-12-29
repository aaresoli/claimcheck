import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDraft } from "@/lib/domain/schemas";
import { factCatalog, findEntry } from "@/lib/link/catalog";
import { linkModeNote, linkNoSourceClaims } from "@/lib/link";
import { DEFAULT_VLLM_MODEL } from "@/lib/llm/config";
import { LINK_BATCH, LINK_SYSTEM_PROMPT, llmLinkClaims, TUNED_LINK_REPLY, TUNED_LINK_SYSTEM_PROMPT, type LinkItem } from "@/lib/llm/link";
import { checkEmail } from "@/lib/pipeline";
import { innCampaign as campaign, linkRegistry as registry, sentenceClaim } from "./fixture";

/**
 * The fine-tuned model as an option for the linking step (CLAIMCHECK_LINK_MODEL, vLLM provider only). It only changes who
 * is asked and with which prompt: the guards in lib/link/decide.ts decide what a proposal may do, whoever made it.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("asks with the prompt the model was trained on, to the byte", () => {
  expect(TUNED_LINK_SYSTEM_PROMPT).toBe(readFileSync("training/system-prompt-hard.txt", "utf8"));
});

type Link = { n: number; keys: string[]; relation: "same" | "conflicts" | "not_covered" };
interface Call {
  url: string;
  model: string;
  system: string;
  user: string;
}

function mockServer(links: (numbers: number[], call: Call) => Link[]) {
  vi.stubEnv("CLAIMCHECK_LLM", "vllm");
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { model: string; messages: Array<{ content: string }> };
      const call = { url, model: body.model, system: body.messages[0].content, user: body.messages[1].content };
      calls.push(call);
      const numbers = [...call.user.matchAll(/^(\d+)\. Statement: /gm)].map((m) => Number(m[1]));
      return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ links: links(numbers, call) }) } }] }), { status: 200 });
    }),
  );
  return calls;
}

const catalog = factCatalog(campaign, registry);
const key = (path: string) => findEntry(catalog, { sourceId: "SRC-FACT-LQI", path })!.key;
const BIKES = key("amenities.bike_rental");
const PHONE_KEY = key("amenities.mobile_key");
const items = (n: number): LinkItem[] => Array.from({ length: n }, (_, i) => ({ part: "body", text: `Statement ${i + 1}.`, sentence: `Statement ${i + 1}.` }));

describe("which model links", () => {
  it("the stock model with the app's own prompt, unless a fine-tuned model is named", async () => {
    const calls = mockServer((ns) => ns.map((n) => ({ n, keys: [BIKES], relation: "same" })));
    await llmLinkClaims(items(1), catalog, campaign, registry);
    expect(calls[0].model).toBe(DEFAULT_VLLM_MODEL);
    expect(calls[0].system.startsWith(LINK_SYSTEM_PROMPT)).toBe(true);
    expect(calls[0].system).not.toContain("More rules:");
    expect(calls[0].user).not.toContain(TUNED_LINK_REPLY);
  });

  it("the fine-tuned model gets its training prompt and layout, on its own server if one is named", async () => {
    vi.stubEnv("CLAIMCHECK_LINK_MODEL", "tuned");
    vi.stubEnv("CLAIMCHECK_LINK_URL", "http://127.0.0.1:9001/v1");
    const calls = mockServer((ns) => ns.map((n) => ({ n, keys: [BIKES], relation: "same" })));
    await llmLinkClaims(items(1), catalog, campaign, registry);
    expect(calls[0]).toMatchObject({ url: "http://127.0.0.1:9001/v1/chat/completions", model: "tuned", system: TUNED_LINK_SYSTEM_PROMPT });
    expect(calls[0].user.endsWith(`\n\n${TUNED_LINK_REPLY}`)).toBe(true);
  });

  it("every batch is numbered from 1, as in training, and its answers land on the right statements", async () => {
    vi.stubEnv("CLAIMCHECK_LINK_MODEL", "tuned");
    let batch = 0;
    const calls = mockServer((ns) => {
      const k = batch++ === 0 ? BIKES : PHONE_KEY;
      return [...ns.map((n): Link => ({ n, keys: [k], relation: "same" })), { n: ns.length + 1, keys: ["F1"], relation: "same" }];
    });
    const r = await llmLinkClaims(items(LINK_BATCH + 2), catalog, campaign, registry);
    expect(calls.map((c) => [...c.user.matchAll(/^(\d+)\. Statement: /gm)].map((m) => Number(m[1])))).toEqual([Array.from({ length: LINK_BATCH }, (_, i) => i + 1), [1, 2]]);
    expect(r.ok && r.value.map((a) => a.keys[0])).toEqual([...Array.from({ length: LINK_BATCH }, () => BIKES), PHONE_KEY, PHONE_KEY]);
  });
});

describe("the guards stay in charge", () => {
  const PHONE = "Your phone opens your door.";
  const WRONG = "Borrow a bicycle until midnight.";
  const draft: EmailDraft = { subject: "Your quay weekend", preheader: "Settle in by the water", body: `${PHONE} ${WRONG}\n\nUnsubscribe. Lantern Quay Inn, 8 Lantern Quay, Riverton` };
  const base = checkEmail(draft, campaign, registry, [sentenceClaim(draft, "body", PHONE), sentenceClaim(draft, "body", WRONG)]);
  const result = (vs: typeof base.verdicts, text: string) => vs[base.claims.findIndex((c) => c.text === text)].result;

  it('a "same" the guards can confirm passes; one the record does not support stays with a person', async () => {
    vi.stubEnv("CLAIMCHECK_LINK_MODEL", "tuned");
    mockServer((ns, { user }) => ns.map((n) => ({ n, keys: [new RegExp(`^${n}\\. Statement: "Your phone`, "m").test(user) ? PHONE_KEY : BIKES], relation: "same" })));
    const run = await linkNoSourceClaims(draft, campaign, registry, base);
    expect(run.summary.ok).toBe(true);
    expect(result(run.verdicts, PHONE)).toBe("PASS");
    expect(result(run.verdicts, WRONG)).not.toBe("PASS");
  });

  it("no answer from the fine-tuned model leaves every verdict as it was, with a note", async () => {
    vi.stubEnv("CLAIMCHECK_LLM", "vllm");
    vi.stubEnv("CLAIMCHECK_LINK_MODEL", "tuned");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const run = await linkNoSourceClaims(draft, campaign, registry, base);
    expect(run.verdicts).toBe(base.verdicts);
    expect(linkModeNote(run.summary)).toContain("local model not found");
  });
});
