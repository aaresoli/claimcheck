import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { cacheOnly, NOT_CACHED, responseCache } from "./cache";
import type { LlmResult } from "./client";
import { vllmTimeoutMs, vllmUrl } from "./config";

/**
 * A local vLLM server through its OpenAI-compatible chat API (CLAIMCHECK_LLM=vllm). The model reasons briefly before it
 * answers (`reasoning_effort: "low"`), at temperature 0. The server's grammar-constrained output is not used: the prompts
 * these models were trained or scored with ask for JSON in plain words, so the answer is found in the text, parsed
 * tolerantly and then validated with Zod like every other provider's. Any failure returns { ok: false }.
 */

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export type ReasoningEffort = "low" | "medium" | "high";

export interface VllmOptions {
  model: string;
  /** Another server for this one model; default CLAIMCHECK_VLLM_URL. The main server's key is not sent to it. */
  url?: string;
  /** The fine-tuned linking model's call: it may have a key of its own (CLAIMCHECK_LINK_API_KEY). */
  linking?: boolean;
  maxTokens: number;
  temperature?: number;
  /** How long the model reasons before it answers; default "low", which linking and its fine-tuned model were measured with. */
  effort?: ReasoningEffort;
}

/** The reasoning comes out of the same output budget as the answer, so a small cap would cut the answer off. */
export const VLLM_MIN_MAX_TOKENS = 4_000;

type KeyResult = { ok: true; key: string | null } | { ok: false; error: string };

/**
 * A bearer key from the environment: the variable itself, or the contents of the file <variable>_FILE names ("~/" is the
 * home folder). Neither set: no key. A file that can't be read is an error, not "no key". The key itself is never logged,
 * stored or put in an error message.
 */
function keyFrom(direct: string | undefined, fileName: string | undefined): KeyResult {
  if (direct?.trim()) return { ok: true, key: direct.trim() };
  const file = fileName?.trim();
  if (!file) return { ok: true, key: null };
  try {
    const key = readFileSync(/* turbopackIgnore: true */ file.startsWith("~/") ? path.join(homedir(), file.slice(2)) : file, "utf8").trim();
    return key ? { ok: true, key } : { ok: false, error: "the API key file is empty" };
  } catch {
    return { ok: false, error: "the API key file could not be read" };
  }
}

/** The key for the server at CLAIMCHECK_VLLM_URL. */
export const vllmApiKey = (): KeyResult => keyFrom(process.env.CLAIMCHECK_VLLM_API_KEY, process.env.CLAIMCHECK_VLLM_API_KEY_FILE);
const linkApiKey = (): KeyResult => keyFrom(process.env.CLAIMCHECK_LINK_API_KEY, process.env.CLAIMCHECK_LINK_API_KEY_FILE);

/** Scheme, host name and port all the same, so both addresses are one server. */
function sameServer(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

/** Each key goes to its own server only: the main server's never leaves it, whatever address a request is sent to. */
function keyForRequest(url: string, linking: boolean): KeyResult {
  const own = linking ? linkApiKey() : null;
  if (own && (!own.ok || own.key)) return own;
  return sameServer(url, vllmUrl()) ? vllmApiKey() : { ok: true, key: null };
}

const ChatResponse = z.object({
  choices: z.array(z.object({ finish_reason: z.string().nullish(), message: z.object({ content: z.string().nullish() }) })).min(1),
});

/** One chat call; returns the answer text (the server returns its reasoning separately, and it is ignored). */
export async function vllmChat(messages: ChatMessage[], opts: VllmOptions): Promise<LlmResult<string>> {
  const request = { model: opts.model, messages, temperature: opts.temperature ?? 0, max_completion_tokens: opts.maxTokens, reasoning_effort: opts.effort ?? "low" };
  const cache = responseCache({ provider: "vllm", ...request }, opts.model, z.string());
  const hit = cache?.read();
  if (hit) return hit;
  if (cacheOnly()) return { ok: false, error: NOT_CACHED };
  const url = opts.url ?? vllmUrl();
  const key = keyForRequest(url, opts.linking ?? false);
  if (!key.ok) return key;
  try {
    const response = await fetch(`${url}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key.key ? { authorization: `Bearer ${key.key}` } : {}) },
      // A redirect would take the key to another server.
      redirect: "error",
      signal: AbortSignal.timeout(vllmTimeoutMs()),
      body: JSON.stringify(request),
    });
    if (response.status === 401 || response.status === 403) return { ok: false, error: "the local server refused the API key" };
    if (response.status === 404) return { ok: false, error: "local model not found" };
    if (!response.ok) return { ok: false, error: `vLLM error ${response.status}` };
    const body = ChatResponse.safeParse(await response.json().catch(() => null));
    if (!body.success) return { ok: false, error: "unparseable output" };
    const [choice] = body.data.choices;
    if (choice.finish_reason === "length") return { ok: false, error: "output truncated" };
    const text = choice.message.content?.trim();
    if (!text) return { ok: false, error: "empty answer" };
    cache?.write(text);
    return { ok: true, value: text };
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") return { ok: false, error: "timed out" };
    return { ok: false, error: "local LLM unreachable" };
  }
}

/**
 * The JSON object in a model's answer: the text from the first "{" to the last "}", so a markdown fence or a sentence
 * around it does no harm. Raw line breaks and tabs inside strings, which JSON forbids and models write, become spaces.
 * Undefined when there is none.
 */
export function jsonObjectIn(text: string): unknown {
  const raw = /\{[\s\S]*\}/.exec(text)?.[0];
  if (!raw) return undefined;
  for (const candidate of [raw, raw.replace(/[\u0000-\u001f]+/g, " ")]) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      /* try the next form */
    }
  }
  return undefined;
}

/** One chat call whose answer must hold a JSON object of this shape. */
export async function vllmJson<S extends z.ZodType>(schema: S, messages: ChatMessage[], opts: VllmOptions): Promise<LlmResult<z.infer<S>>> {
  const r = await vllmChat(messages, opts);
  if (!r.ok) return r;
  const parsed = jsonObjectIn(r.value);
  if (parsed === undefined) return { ok: false, error: "unparseable output" };
  const checked = schema.safeParse(parsed);
  return checked.success ? { ok: true, value: checked.data } : { ok: false, error: "output failed validation" };
}
