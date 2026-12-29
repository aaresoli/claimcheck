/** LLM configuration read from the environment. With no provider configured the app runs in deterministic mock mode. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";
/** Local default, chosen in a four-model bake-off (see docs/DECISIONS.md): ~24 GB loaded, runs comfortably on a DGX Spark. */
export const DEFAULT_OLLAMA_MODEL = "nemotron-3.5-lightning:30b";
export const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

/** A local vLLM server's OpenAI-compatible API, including its /v1 path. */
export const DEFAULT_VLLM_URL = "http://127.0.0.1:8217/v1";
/** The stock (untrained) model that server serves; every AI step uses it, the whole-email second reader included. */
export const DEFAULT_VLLM_MODEL = "muse-glimmer-1.5-30b-nvfp4";
/** How the stock model is named on screen and in documents. */
export const VLLM_MODEL_TITLE = "Muse Glimmer 1.5 30B";
/** The name a fine-tuned linking adapter is served under; a suggestion for CLAIMCHECK_LINK_MODEL, never a default. */
export const TUNED_LINK_MODEL_NAME = "tuned";

export type LlmProvider = "anthropic" | "ollama" | "vllm";
export const PROVIDER_LABEL: Record<LlmProvider, string> = { anthropic: "Anthropic", ollama: "Ollama", vllm: "vLLM" };

// On globalThis, not module scope: Next.js bundles server code several times, and each copy would warn again.
const WARNED = Symbol.for("claimcheck.llm.warned");

/**
 * `CLAIMCHECK_LLM=ollama` or `vllm` selects a local server; `off` or `mock` no model; unset or `anthropic`, Anthropic when a
 * key is set. Any other value means no model: a misspelled local choice must not send email text to a hosted service.
 */
export function llmProvider(): LlmProvider | null {
  const choice = process.env.CLAIMCHECK_LLM?.trim().toLowerCase();
  if (choice === "ollama" || choice === "vllm") return choice;
  if (!choice || choice === "anthropic") return process.env.ANTHROPIC_API_KEY?.trim() ? "anthropic" : null;
  const g = globalThis as unknown as Record<symbol, boolean | undefined>;
  if (choice !== "off" && choice !== "mock" && !g[WARNED]) {
    g[WARNED] = true;
    // The value is not repeated: it could be a key pasted into the wrong setting.
    console.warn("ClaimCheck: CLAIMCHECK_LLM is not one of ollama, vllm, anthropic, off or mock; running without a model.");
  }
  return null;
}

/** A model served on this machine or network (Ollama or vLLM), as opposed to a hosted API. */
export function isLocalProvider(provider: LlmProvider | null | undefined): provider is "ollama" | "vllm" {
  return provider === "ollama" || provider === "vllm";
}

export function llmConfigured(): boolean {
  return llmProvider() !== null;
}

export function llmModel(): string {
  if (llmProvider() === "ollama") return process.env.CLAIMCHECK_OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
  if (llmProvider() === "vllm") return process.env.CLAIMCHECK_VLLM_MODEL?.trim() || DEFAULT_VLLM_MODEL;
  return process.env.CLAIMCHECK_MODEL?.trim() || DEFAULT_MODEL;
}

/**
 * How long Ollama keeps the model loaded after a request (`CLAIMCHECK_OLLAMA_KEEP_ALIVE`, default 60m). Ollama's own
 * default is 5 minutes, after which the next call reloads ~25 GB first; a longer hold avoids that stall in a live demo.
 * It changes load timing only, never the model's output.
 */
export function ollamaKeepAlive(): string {
  return process.env.CLAIMCHECK_OLLAMA_KEEP_ALIVE?.trim() || "60m";
}

export function ollamaUrl(): string {
  return (process.env.OLLAMA_URL?.trim() || DEFAULT_OLLAMA_URL).replace(/\/+$/, "");
}

const baseUrl = (value: string | undefined, fallback: string) => (value?.trim() || fallback).replace(/\/+$/, "");

export function vllmUrl(): string {
  return baseUrl(process.env.CLAIMCHECK_VLLM_URL, DEFAULT_VLLM_URL);
}

/** Per-call timeout for the vLLM server. A 30B model that reasons before it answers needs longer than a hosted one. */
export function vllmTimeoutMs(): number {
  const n = Number(process.env.CLAIMCHECK_VLLM_TIMEOUT_MS);
  return n > 0 ? n : 180_000;
}

/**
 * The fine-tuned model for source linking (lib/llm/link.ts), off by default: only with the vLLM provider and
 * CLAIMCHECK_LINK_MODEL set. It is asked with the prompt it was trained on. CLAIMCHECK_LINK_URL names another server for
 * it; unset, it is on the same one. A server of its own gets its own key (lib/llm/vllm.ts). No other step ever uses this model.
 */
export function tunedLinkModel(): { model: string; url: string } | null {
  const model = process.env.CLAIMCHECK_LINK_MODEL?.trim();
  if (llmProvider() !== "vllm" || !model) return null;
  return { model, url: baseUrl(process.env.CLAIMCHECK_LINK_URL, vllmUrl()) };
}

/** The whole-email second reader (lib/llm/second-reader.ts): on with the vLLM provider unless CLAIMCHECK_SECOND_READER=off. */
export function secondReaderEnabled(): boolean {
  return llmProvider() === "vllm" && process.env.CLAIMCHECK_SECOND_READER?.trim().toLowerCase() !== "off";
}

/** How long the second reader reasons (`CLAIMCHECK_SECOND_READER_EFFORT`: low, medium or high). Medium unless set. */
export function secondReaderEffort(): "low" | "medium" | "high" {
  const v = process.env.CLAIMCHECK_SECOND_READER_EFFORT?.trim().toLowerCase();
  return v === "low" || v === "high" ? v : "medium";
}
