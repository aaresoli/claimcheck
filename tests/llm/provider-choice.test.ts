import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { llmProvider } from "@/lib/llm/config";

const WARNED = Symbol.for("claimcheck.llm.warned");
const KEY = "sk-ant-not-a-real-key";
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  delete (globalThis as unknown as Record<symbol, unknown>)[WARNED];
  vi.stubEnv("ANTHROPIC_API_KEY", KEY);
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it.each([
  ["", "anthropic"],
  ["  ", "anthropic"],
  ["Anthropic", "anthropic"],
  ["ollama", "ollama"],
  ["vllm", "vllm"],
  ["off", null],
  ["mock", null],
])("with a key set, CLAIMCHECK_LLM=%j means %s, without a warning", (value, provider) => {
  vi.stubEnv("CLAIMCHECK_LLM", value);
  expect(llmProvider()).toBe(provider);
  expect(warn).not.toHaveBeenCalled();
});

it("anthropic without a key is no model", () => {
  vi.stubEnv("CLAIMCHECK_LLM", "anthropic");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  expect(llmProvider()).toBeNull();
});

it("a typo never falls through to the hosted service, and is warned about once without repeating the value", () => {
  for (const value of ["ollma", "ollma", KEY]) {
    vi.stubEnv("CLAIMCHECK_LLM", value);
    expect(llmProvider()).toBeNull();
  }
  expect(warn).toHaveBeenCalledTimes(1);
  const message = String(warn.mock.calls[0][0]);
  for (const word of ["CLAIMCHECK_LLM", "ollama", "vllm", "anthropic", "off", "mock"]) expect(message).toContain(word);
  expect(message).not.toContain("ollma");
});
