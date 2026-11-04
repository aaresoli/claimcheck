import { DEFAULT_MODEL } from "@/lib/llm/config";

export const hostedEvalCommand = "ANTHROPIC_API_KEY=… npm run eval -- --llm";
export const localEvalCommand = "CLAIMCHECK_LLM=ollama npm run eval -- --llm";
export const fabricationCommand = "ANTHROPIC_API_KEY=… npm run eval:fabrication";

/** No result file is written when a hosted run has no key. */
export function hostedKeyMessage(key: string | undefined, command: string): string | null {
  return key?.trim() ? null : `ANTHROPIC_API_KEY is required. Run: ${command}\nCLAIMCHECK_MODEL defaults to ${DEFAULT_MODEL}.`;
}
