import { z } from "zod";
import { Campaign, ClaimType, DateWindow, EmailDraft, ReasonCode, SourceStatus, Verdict } from "@/lib/domain/schemas";

/** Runtime state persisted to /.runtime/state.json (gitignored). Never written to /data. */

export const SourceOverride = z.object({
  status: SourceStatus.optional(),
  publishWindow: DateWindow.optional(),
  bookingWindow: DateWindow.optional(),
  stayWindow: DateWindow.optional(),
  note: z.string(),
  updatedAt: z.string(),
  by: z.string(),
});
export type SourceOverride = z.infer<typeof SourceOverride>;

export const TicketResolution = z.object({
  note: z.string(),
  action: z.enum(["approved_source", "none"]),
  sourceId: z.string().optional(),
  at: z.string(),
  by: z.string(),
});

export const Ticket = z.object({
  id: z.string(),
  kind: z.enum(["clarification", "escalation"]),
  status: z.enum(["open", "resolved"]),
  createdAt: z.string(),
  ownerId: z.string(),
  claimText: z.string(),
  claimType: ClaimType,
  result: Verdict,
  reasonCode: ReasonCode,
  explanation: z.string(),
  sourceIds: z.array(z.string()),
  campaign: Campaign,
  requestNote: z.string(),
  requestedBy: z.string(),
  resolution: TicketResolution.optional(),
});
export type Ticket = z.infer<typeof Ticket>;

export const ReviewSession = z.object({
  id: z.string(),
  startedAt: z.string(),
  endedAt: z.string(),
  durationMs: z.number().nonnegative(),
  brandId: z.string(),
  claims: z.number().int().nonnegative(),
  overridden: z.boolean(),
});
export type ReviewSession = z.infer<typeof ReviewSession>;

export const Rating = z.object({
  id: z.string(),
  at: z.string(),
  score: z.number().int().min(1).max(5),
  comment: z.string(),
  auditId: z.string().optional(),
});
export type Rating = z.infer<typeof Rating>;

export const BlindTestResult = z.object({
  id: z.string(),
  at: z.string(),
  reviewer: z.string(),
  answers: z.array(z.object({ itemId: z.string(), truth: z.string(), guess: z.string() })),
  correct: z.number().int().nonnegative(),
  total: z.number().int().positive(),
});
export type BlindTestResult = z.infer<typeof BlindTestResult>;

export const AuditClaim = z.object({
  text: z.string(),
  part: z.string(),
  claimType: ClaimType,
  result: Verdict,
  reasonCode: ReasonCode,
  explanation: z.string(),
  sources: z.array(z.object({ id: z.string(), title: z.string(), version: z.string(), status: SourceStatus, provenance: z.string() })),
  owner: z.object({ id: z.string(), role: z.string() }),
  checks: z.array(z.object({ label: z.string(), status: z.string(), detail: z.string() })),
});

export const AuditRecord = z.object({
  id: z.string(),
  approvedAt: z.string(),
  reviewer: z.string(),
  campaign: Campaign,
  propertyName: z.string(),
  brandName: z.string(),
  draft: EmailDraft,
  summary: z.object({ pass: z.number(), clarify: z.number(), escalate: z.number() }),
  overrideJustification: z.string().nullable(),
  reviewDurationMs: z.number().nullable(),
  mode: z.enum(["mock", "llm"]),
  dataVersion: z.string(),
  claims: z.array(AuditClaim),
  statement: z.string(),
});
export type AuditRecord = z.infer<typeof AuditRecord>;

export const ActivityEvent = z.object({
  at: z.string(),
  type: z.string(),
  message: z.string(),
});
export type ActivityEvent = z.infer<typeof ActivityEvent>;

export const RuntimeState = z.object({
  version: z.literal(1),
  overrides: z.record(z.string(), SourceOverride),
  tickets: z.array(Ticket),
  sessions: z.array(ReviewSession),
  ratings: z.array(Rating),
  blindTests: z.array(BlindTestResult),
  audits: z.array(AuditRecord),
  activity: z.array(ActivityEvent),
});
export type RuntimeState = z.infer<typeof RuntimeState>;

export const emptyState = (): RuntimeState => ({
  version: 1,
  overrides: {},
  tickets: [],
  sessions: [],
  ratings: [],
  blindTests: [],
  audits: [],
  activity: [],
});
