import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { QueueList } from "@/components/queue/queue-list";
import { ApproveStep } from "@/components/review/approve-step";
import { SecondReaderPanel } from "@/components/review/second-reader";
import { getPersona } from "@/data/personas";
import type { SecondReading } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { campaignKey } from "@/lib/review/hash";
import { buildQueueItems } from "@/lib/review/queue";
import type { CheckResponse } from "@/lib/review/types";
import type { CheckRecord, OverrideRequest, SubmissionRecord } from "@/lib/runtime/types";
import { reportIds, secondReaderNotes } from "@/lib/second-reader/notes";
import { innCampaign, linkRegistry } from "../link/fixture";
import { quayDraft, reading, report } from "../second-reader/fixture";

/** What the second reader's screens say about questions that come from an earlier check, and to a co-signer. */
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
const panel = (r: SecondReading) => {
  const { claims, verdicts } = checkEmail(quayDraft, innCampaign, linkRegistry);
  const notes = secondReaderNotes(claims, verdicts, r);
  return text(renderToStaticMarkup(createElement(SecondReaderPanel, { reading: r, notes, stale: false, busy: false, onAnswer: async () => null, onShowClaim: () => {} })));
};

describe("the second reader's panel", () => {
  const one = report("Come and slow down for a while.", { problem: "no_record" });
  const [id] = reportIds([one]);

  it("says when the second reader did not answer and the question is from an earlier check", () => {
    const html = panel(reading([one], { unanswered: true, carried: [id] }));
    expect(html).toContain("It didn't read the email at this check.");
    expect(html).toContain("1 question blocks approval");
  });

  it("marks a single question it did not repeat", () => {
    expect(panel(reading([one], { carried: [id] }))).toContain("Asked at an earlier check of this same text and not repeated this time.");
    const plain = panel(reading([one]));
    expect(plain).not.toContain("earlier check");
    expect(plain).not.toContain("didn't read");
  });

  it("shows the reason given before the last change, and that it no longer counts", () => {
    const html = panel(reading([one], { earlierAnswers: [{ noteId: id, reason: "The total is stated below.", at: "2026-11-10T15:00:00.000Z", by: "A. Reviewer", byId: "r" }] }));
    expect(html).toContain("Dismissed by A. Reviewer before the last change: “The total is stated below.” Check that it still holds.");
    expect(html).toContain("1 question blocks approval");
  });
});

describe("the co-sign panel", () => {
  const request: OverrideRequest = {
    id: "OVR-1",
    campaign: innCampaign,
    draft: quayDraft,
    textHash: "0".repeat(64),
    campaignKey: "k",
    resultDigest: "d",
    justification: "Signed off by the general manager.",
    requestedBy: { personaId: "rev-brand", label: "Brand marketing reviewer" },
    requestedAt: "2026-11-10T15:00:00.000Z",
    escalatedItems: [{ claimText: "free valet parking", reason: "Contradicts source" }],
    status: "awaiting_cosign",
  };
  const show = (r: OverrideRequest) => text(renderToStaticMarkup(createElement(QueueList, { items: [], persona: getPersona("rev-lead"), overrideRequests: [r] })));

  it("lists the second reader's open questions beside the escalated claims", () => {
    const html = show({ ...request, openQuestions: [{ text: "every evening", problem: "contradicts" }] });
    expect(html).toContain("Second-reader questions nobody answered");
    expect(html).toContain("“every evening”May not match the record");
    expect(show(request)).not.toMatch(/second-reader/i);
  });

  it("says which AI step didn't run at the requester's check", () => {
    expect(show({ ...request, incomplete: ["second_reader"] })).toContain("The second reader didn't run on this check.");
    expect(show(request)).not.toContain("didn't run");
  });
});

describe("a check whose AI step failed", () => {
  const { claims, verdicts, emailChecks } = checkEmail(quayDraft, innCampaign, linkRegistry);
  const base = { claims, verdicts, emailChecks, sources: {}, owners: {}, mode: "llm", llmClaims: 0, checkedAt: "2026-11-10T15:00:00.000Z", draft: quayDraft, campaign: innCampaign, textHash: "0".repeat(64), resultDigest: "d" } as unknown as CheckResponse;
  const step = (check: CheckResponse, stale = false) =>
    text(renderToStaticMarkup(createElement(ApproveStep, { check, stale, approval: null, approving: false, error: null, onApprove: () => {}, onBack: () => {}, onNew: () => {} })));

  it("the approval step says so, but not while the check is stale", () => {
    const partial: CheckResponse = { ...base, incomplete: ["extraction", "second_reader"] };
    expect(step(partial)).toContain("AI claim extraction and the second reader didn't run on this check.");
    expect(step(partial, true)).not.toContain("didn't run");
    expect(step(base)).not.toContain("didn't run");
  });

  it("the queue says so on a pending submission", () => {
    const submission: SubmissionRecord = { id: "SUB-1", campaign: innCampaign, draft: quayDraft, textHash: "0".repeat(64), submitterId: "m", submitterLabel: "Marketer", submittedAt: "2026-11-10T15:00:00.000Z", status: "pending", checkDigest: "d", revision: 1, history: [] };
    const check: CheckRecord = { hash: submission.textHash, campaignKey: campaignKey(innCampaign), at: submission.submittedAt, mode: "llm", llmClaims: [], links: [], resultDigest: "d" };
    const queue = (c: CheckRecord) => text(renderToStaticMarkup(createElement(QueueList, { items: buildQueueItems([submission], linkRegistry, [c]), persona: getPersona("rev-brand") })));
    expect(queue({ ...check, incomplete: ["sentence_pass"] })).toContain("The AI sentence pass didn't run on this check.");
    expect(queue(check)).not.toContain("didn't run");
  });
});
