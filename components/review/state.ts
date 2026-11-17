import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import type { CheckResponse, ScopeResponse } from "@/lib/review/types";
import type { AuditRecord } from "@/lib/runtime/types";
import type { RiskKind } from "@/lib/generate/template";

export type Step = 1 | 2 | 3 | 4 | 5;

export interface GeneratorInfo {
  usedSourceIds: string[];
  notes: string[];
  injected: RiskKind | null;
  generator: "template" | "llm";
  /** `keyOf(campaign)` of the campaign this draft was generated for; another campaign is a new request, not a repeat. */
  campaignKey?: string;
}

export interface ReviewState {
  step: Step;
  campaign: Campaign;
  scenarioId: string | null;
  draft: EmailDraft;
  draftOrigin: "scenario" | "generated" | "pasted" | null;
  generator: GeneratorInfo | null;
  scope: ScopeResponse | null;
  scopeKey: string | null;
  check: CheckResponse | null;
  checkedKey: string | null;
  tickets: Record<string, { id: string; kind: "clarification" | "escalation" }>;
  timer: { startedAt: number | null; stoppedAt: number | null };
  reviewer: string;
  approval: { audit: AuditRecord; markdown: string; html: string } | null;
  rated: boolean;
  submissionId: string | null;
}

/** Bumped when the saved review's shape changes (v2: authority and routing; v3: checked text + hash, next steps). */
export const STORAGE_KEY = "claimcheck.review.v3";

export const emptyDraft: EmailDraft = { subject: "", preheader: "", body: "" };

export function keyOf(campaign: Campaign, draft?: EmailDraft): string {
  return JSON.stringify(draft ? { campaign, draft } : { campaign });
}

export function initialState(campaign: Campaign): ReviewState {
  return {
    step: 1,
    campaign,
    scenarioId: null,
    draft: emptyDraft,
    draftOrigin: null,
    generator: null,
    scope: null,
    scopeKey: null,
    check: null,
    checkedKey: null,
    tickets: {},
    timer: { startedAt: null, stoppedAt: null },
    reviewer: "Demo reviewer",
    approval: null,
    rated: false,
    submissionId: null,
  };
}
