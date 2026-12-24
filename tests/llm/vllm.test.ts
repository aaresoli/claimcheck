import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { loadCorpus } from "@/lib/eval/corpus";
import { structured } from "@/lib/llm/client";
import { DEFAULT_VLLM_MODEL, DEFAULT_VLLM_URL, llmModel, llmProvider, secondReaderEnabled, tunedLinkModel, vllmTimeoutMs } from "@/lib/llm/config";
import { llmLinkClaims } from "@/lib/llm/link";
import { jsonObjectIn, vllmApiKey, vllmChat, vllmJson } from "@/lib/llm/vllm";

/** The vLLM provider (CLAIMCHECK_LLM=vllm), with the server mocked at the HTTP layer. */

const corpusCampaign = loadCorpus("main")[0].email.campaign;

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(tmpdir(), "cc-vllm-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

type Init = { headers: Record<string, string>; body: string; redirect?: string };
const answer = (content: unknown, finish = "stop") => new Response(JSON.stringify({ choices: [{ finish_reason: finish, message: { content, reasoning_content: "…" } }] }), { status: 200 });

function mockServer(reply: () => Response | Promise<Response>) {
  vi.stubEnv("CLAIMCHECK_LLM", "vllm");
  const calls: Array<{ url: string; init: Init; body: Record<string, unknown> }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: Init) => {
      calls.push({ url, init, body: JSON.parse(init.body) as Record<string, unknown> });
      return reply();
    }),
  );
  return calls;
}

const Out = z.object({ answer: z.number() });
const ask = () => vllmJson(Out, [{ role: "user", content: "q" }], { model: "m", maxTokens: 5000 });

describe("settings", () => {
  it("CLAIMCHECK_LLM=vllm selects the server and its stock model, both of which can be named", () => {
    vi.stubEnv("CLAIMCHECK_LLM", " vLLM ");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    expect(llmProvider()).toBe("vllm");
    expect(llmModel()).toBe(DEFAULT_VLLM_MODEL);
    vi.stubEnv("CLAIMCHECK_VLLM_MODEL", "another");
    expect(llmModel()).toBe("another");
    expect(vllmTimeoutMs()).toBe(180_000);
    vi.stubEnv("CLAIMCHECK_VLLM_TIMEOUT_MS", "5000");
    expect(vllmTimeoutMs()).toBe(5000);
    vi.stubEnv("CLAIMCHECK_VLLM_TIMEOUT_MS", "soon");
    expect(vllmTimeoutMs()).toBe(180_000);
  });

  it("the fine-tuned linking model is off unless it is named, and only exists with this provider", () => {
    vi.stubEnv("CLAIMCHECK_LLM", "vllm");
    expect(tunedLinkModel()).toBeNull();
    vi.stubEnv("CLAIMCHECK_LINK_MODEL", "tuned");
    expect(tunedLinkModel()).toEqual({ model: "tuned", url: DEFAULT_VLLM_URL });
    vi.stubEnv("CLAIMCHECK_LINK_URL", "http://127.0.0.1:9000/v1/");
    expect(tunedLinkModel()).toEqual({ model: "tuned", url: "http://127.0.0.1:9000/v1" });
    // No other step uses it.
    expect(llmModel()).toBe(DEFAULT_VLLM_MODEL);
    vi.stubEnv("CLAIMCHECK_LLM", "ollama");
    expect(tunedLinkModel()).toBeNull();
  });

  it("the second reader is on with this provider unless switched off, and never on with another", () => {
    expect(secondReaderEnabled()).toBe(false);
    vi.stubEnv("CLAIMCHECK_LLM", "vllm");
    expect(secondReaderEnabled()).toBe(true);
    vi.stubEnv("CLAIMCHECK_SECOND_READER", "OFF");
    expect(secondReaderEnabled()).toBe(false);
    vi.stubEnv("CLAIMCHECK_SECOND_READER", "on");
    vi.stubEnv("CLAIMCHECK_LLM", "ollama");
    expect(secondReaderEnabled()).toBe(false);
  });
});

describe("the request", () => {
  it("asks for low reasoning effort at temperature 0, on the configured server", async () => {
    vi.stubEnv("CLAIMCHECK_VLLM_URL", "http://127.0.0.1:9999/v1/");
    const calls = mockServer(() => answer('{"answer": 4}'));
    expect(await ask()).toEqual({ ok: true, value: { answer: 4 } });
    expect(calls[0].url).toBe("http://127.0.0.1:9999/v1/chat/completions");
    expect(calls[0].body).toEqual({ model: "m", messages: [{ role: "user", content: "q" }], temperature: 0, max_completion_tokens: 5000, reasoning_effort: "low" });
    expect(calls[0].init.headers.authorization).toBeUndefined();
    expect(calls[0].init.redirect).toBe("error");
  });

  it("serves the app's other AI steps with the stock model, giving its reasoning room", async () => {
    const calls = mockServer(() => answer('{"answer": 4}'));
    expect(await structured(Out, "system", "user", 300)).toEqual({ ok: true, value: { answer: 4 } });
    expect(calls[0].body).toMatchObject({ model: DEFAULT_VLLM_MODEL, max_completion_tokens: 4000 });
    const messages = calls[0].body.messages as Array<{ role: string; content: string }>;
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(messages[0].content).toContain('"answer"');
  });
});

describe("the API key", () => {
  it("comes from the environment, or from a file the environment names", async () => {
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY", " key-from-env ");
    expect(vllmApiKey()).toEqual({ ok: true, key: "key-from-env" });
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY", "");
    const file = path.join(tmp(), "key.txt");
    writeFileSync(file, "key-from-file\n");
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY_FILE", file);
    const calls = mockServer(() => answer('{"answer": 1}'));
    await ask();
    expect(calls[0].init.headers.authorization).toBe("Bearer key-from-file");
    // "~/" is the home folder.
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY_FILE", `~/${path.relative(homedir(), file)}`);
    expect(vllmApiKey()).toEqual({ ok: true, key: "key-from-file" });
  });

  it("goes to its own server only: a fine-tuned linking model on another one gets that one's key, or none", async () => {
    const file = path.join(tmp(), "link-key.txt");
    writeFileSync(file, "link-secret\n");
    vi.stubEnv("CLAIMCHECK_VLLM_URL", "http://main.example:8000/v1");
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY", "main-secret");
    vi.stubEnv("CLAIMCHECK_LINK_MODEL", "tuned");
    const items = [{ part: "body" as const, text: "Breakfast is free", sentence: "Breakfast is free." }];
    const linkCall = async (over: Record<string, string>) => {
      for (const [k, v] of Object.entries({ CLAIMCHECK_LINK_URL: "", CLAIMCHECK_LINK_API_KEY: "", CLAIMCHECK_LINK_API_KEY_FILE: "", ...over })) vi.stubEnv(k, v);
      const calls = mockServer(() => answer('{"answers": []}'));
      await llmLinkClaims(items, [], corpusCampaign);
      expect(calls).toHaveLength(1);
      return { url: calls[0].url, authorization: calls[0].init.headers.authorization };
    };
    const elsewhere = { CLAIMCHECK_LINK_URL: "http://other-host.example/v1" };
    expect(await linkCall(elsewhere)).toEqual({ url: "http://other-host.example/v1/chat/completions", authorization: undefined });
    expect((await linkCall({ ...elsewhere, CLAIMCHECK_LINK_API_KEY: "link-secret" })).authorization).toBe("Bearer link-secret");
    expect((await linkCall({ ...elsewhere, CLAIMCHECK_LINK_API_KEY_FILE: file })).authorization).toBe("Bearer link-secret");
    // Another port, scheme or host name is another server, also on the same machine.
    for (const url of ["http://main.example:8001/v1", "https://main.example:8000/v1", "http://main.example.evil.example:8000/v1", "http://main.example:8000@evil.example/v1"]) {
      expect((await linkCall({ CLAIMCHECK_LINK_URL: url })).authorization, url).toBeUndefined();
    }
    // The same server: its own key, unless the linking model has one of its own there.
    expect((await linkCall({})).authorization).toBe("Bearer main-secret");
    expect((await linkCall({ CLAIMCHECK_LINK_URL: "http://main.example:8000/tuned/v1" })).authorization).toBe("Bearer main-secret");
    expect((await linkCall({ CLAIMCHECK_LINK_API_KEY: "link-secret" })).authorization).toBe("Bearer link-secret");
    // The other server's key never goes to the main one, and a key file that can't be used stops the call.
    const calls = mockServer(() => answer('{"answer": 1}'));
    vi.stubEnv("CLAIMCHECK_LINK_URL", "http://other-host.example/v1");
    await ask();
    expect(calls[0].init.headers.authorization).toBe("Bearer main-secret");
    vi.stubEnv("CLAIMCHECK_LINK_API_KEY", "");
    vi.stubEnv("CLAIMCHECK_LINK_API_KEY_FILE", path.join(tmp(), "missing.txt"));
    expect(await llmLinkClaims(items, [], corpusCampaign)).toEqual({ ok: false, error: "the API key file could not be read" });
    expect(calls).toHaveLength(1);
  });

  it("a key file that can't be used stops the call; it is not sent without a key", async () => {
    const calls = mockServer(() => answer('{"answer": 1}'));
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY_FILE", path.join(tmp(), "missing.txt"));
    expect(await ask()).toEqual({ ok: false, error: "the API key file could not be read" });
    const empty = path.join(tmp(), "empty.txt");
    writeFileSync(empty, "\n");
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY_FILE", empty);
    expect(await ask()).toEqual({ ok: false, error: "the API key file is empty" });
    expect(calls).toHaveLength(0);
  });

  it("never appears in an error, the console or a cache file", async () => {
    const secret = "sk-very-secret";
    vi.stubEnv("CLAIMCHECK_VLLM_API_KEY", secret);
    const dir = tmp();
    vi.stubEnv("CLAIMCHECK_LLM_CACHE_DIR", dir);
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const results: unknown[] = [];
    for (const reply of [() => new Response(`bad key ${secret}`, { status: 401 }), () => new Response(secret, { status: 500 }), () => Promise.reject(new Error(secret)), () => answer(`not json ${secret.length}`), () => answer('{"answer": 1}')]) {
      mockServer(reply as () => Response);
      results.push(await ask());
    }
    expect(JSON.stringify(results)).not.toContain(secret);
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain(secret);
    for (const f of readdirSync(dir)) expect(readFileSync(path.join(dir, f), "utf8")).not.toContain(secret);
  });
});

describe("answers and failures", () => {
  it.each([
    ["a plain object", '{"answer": 4}'],
    ["a fenced block", '```json\n{"answer": 4}\n```'],
    ["prose around it", 'Here it is:\n{"answer": 4}\nHope that helps.'],
  ])("reads %s", async (_name, text) => {
    mockServer(() => answer(text));
    expect(await ask()).toEqual({ ok: true, value: { answer: 4 } });
  });

  it("reads raw line breaks inside a string, which JSON forbids", () => {
    expect(jsonObjectIn('{"quote": "two\nlines"}')).toEqual({ quote: "two lines" });
    expect(jsonObjectIn("no object")).toBeUndefined();
    expect(jsonObjectIn('{"cut": ')).toBeUndefined();
  });

  it.each([
    ["a refused key", () => new Response("", { status: 401 }), "the local server refused the API key"],
    ["an unknown model", () => new Response("", { status: 404 }), "local model not found"],
    ["a server error", () => new Response("", { status: 500 }), "vLLM error 500"],
    ["a body that isn't JSON", () => new Response("<html>", { status: 200 }), "unparseable output"],
    ["an answer cut off", () => answer('{"answer": 4}', "length"), "output truncated"],
    ["no answer after the reasoning", () => answer(null), "empty answer"],
    ["an answer that isn't JSON", () => answer("I can't do that."), "unparseable output"],
    ["the wrong shape", () => answer('{"answer": "four"}'), "output failed validation"],
    ["no server", () => Promise.reject(new TypeError("fetch failed")), "local LLM unreachable"],
    ["a slow server", () => Promise.reject(new DOMException("late", "TimeoutError")), "timed out"],
  ] as Array<[string, () => Response, string]>)("%s is a failure with a plain reason", async (_name, reply, error) => {
    mockServer(reply);
    expect(await ask()).toEqual({ ok: false, error });
  });

  it("replays an identical call from the cache, keeps a second server run apart by its tag, and never caches a failure", async () => {
    const dir = tmp();
    vi.stubEnv("CLAIMCHECK_LLM_CACHE_DIR", dir);
    let n = 0;
    const calls = mockServer(() => (++n === 1 ? new Response("", { status: 500 }) : answer(`{"answer": ${n}}`)));
    const chat = () => vllmChat([{ role: "user", content: "q" }], { model: "m", maxTokens: 5000 });
    expect((await chat()).ok).toBe(false);
    expect(readdirSync(dir)).toHaveLength(0);
    expect(await chat()).toEqual({ ok: true, value: '{"answer": 2}' });
    expect(await chat()).toEqual({ ok: true, value: '{"answer": 2}' });
    expect(calls).toHaveLength(2);
    vi.stubEnv("CLAIMCHECK_LLM_CACHE_TAG", "round-2");
    expect(await chat()).toEqual({ ok: true, value: '{"answer": 3}' });
    expect(readdirSync(dir)).toHaveLength(2);
  });
});
