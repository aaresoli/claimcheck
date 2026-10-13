import { describe, expect, it } from "vitest";
import { llmExtractClaims, llmGenerateDraft, llmScoreVoice } from "@/lib/llm/client";
import { llmModel, DEFAULT_MODEL } from "@/lib/llm/config";
import { staticRegistry } from "@/lib/domain/registry";
import { mergeClaims } from "@/lib/pipeline";
import { extractClaims } from "@/lib/extract";
import type { Claim } from "@/lib/domain/schemas";
import { wHoliday } from "../helpers";

describe("optional LLM mode", () => {
  const draft = { subject: "s", preheader: "p", body: "The Holiday Weekend Takeover: free champagne at check-in." };

  it("without an API key every LLM call reports failure so callers fall back to mock mode", async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    expect((await llmGenerateDraft(wHoliday, staticRegistry)).ok).toBe(false);
    expect((await llmExtractClaims(draft, wHoliday, staticRegistry)).ok).toBe(false);
    expect((await llmScoreVoice(draft, "w-hotels")).ok).toBe(false);
    if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
  });

  it("defaults to the model named in the brief", () => {
    const saved = process.env.CLAIMCHECK_MODEL;
    delete process.env.CLAIMCHECK_MODEL;
    expect(llmModel()).toBe(DEFAULT_MODEL);
    expect(DEFAULT_MODEL).toBe("claude-sonnet-5-5");
    if (saved !== undefined) process.env.CLAIMCHECK_MODEL = saved;
  });

  it("LLM-found claims are merged only where rules found nothing, and inherit same-sentence offer links", () => {
    const base = extractClaims(draft, { campaign: wHoliday });
    const overlapping: Claim = { ...base[0], id: "llm-1", extractor: "llm", subjectRefs: [] };
    const fresh: Claim = {
      id: "llm-2",
      part: "body",
      start: draft.body.indexOf("check-in"),
      end: draft.body.indexOf("check-in") + 8,
      text: "check-in",
      sentenceId: base[0].sentenceId,
      claimType: "offer",
      value: { kind: "feature", featureId: null, name: "check-in", complimentary: false },
      subjectRefs: [],
      confidence: 0.7,
      extractor: "llm",
    };
    const merged = mergeClaims(base, [overlapping, fresh]);
    expect(merged.filter((c) => c.extractor === "llm").map((c) => c.id)).toEqual(["llm-2"]);
    expect(merged.find((c) => c.id === "llm-2")!.subjectRefs).toContain("SRC-OFF-WRV-HOLIDAY");
  });
});
