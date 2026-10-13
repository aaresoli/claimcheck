/** LLM configuration read from the environment. Without a key the app runs in deterministic mock mode. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

export function llmConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export function llmModel(): string {
  return process.env.CLAIMCHECK_MODEL?.trim() || DEFAULT_MODEL;
}
