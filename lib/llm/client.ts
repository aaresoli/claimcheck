import type { Registry } from "@/lib/domain/registry";
import type { BrandId, Campaign, Claim, EmailDraft } from "@/lib/domain/schemas";
import type { GeneratedDraft } from "@/lib/generate/template";
import type { VoiceScore } from "@/lib/voice/heuristic";

/** Optional LLM features. Placeholder until M8: always reports "not configured" so callers fall back to mock. */
export type LlmResult<T> = { ok: true; value: T } | { ok: false; error: string };

export async function llmGenerateDraft(_c: Campaign, _r: Registry): Promise<LlmResult<GeneratedDraft>> {
  return { ok: false, error: "LLM mode not enabled" };
}
export async function llmExtractClaims(_d: EmailDraft, _c: Campaign, _r: Registry): Promise<LlmResult<Claim[]>> {
  return { ok: false, error: "LLM mode not enabled" };
}
export async function llmScoreVoice(_d: EmailDraft, _b: BrandId): Promise<LlmResult<VoiceScore>> {
  return { ok: false, error: "LLM mode not enabled" };
}
