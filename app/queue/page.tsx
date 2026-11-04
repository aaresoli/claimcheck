import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ResetDemo } from "@/components/reset-demo";
import { QueueList } from "@/components/queue/queue-list";
import { effectiveRegistry, readState } from "@/lib/runtime/store";
import { buildQueueItems, canViewSubmission } from "@/lib/review/queue";
import { currentPersona } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Brand review queue" };
export const dynamic = "force-dynamic";

export default async function QueuePage() {
  const persona = await currentPersona();
  const state = readState();
  const registry = effectiveRegistry(state);
  const visibleSubmissions = state.submissions.filter((submission) => canViewSubmission(persona, submission));
  const queueItems = buildQueueItems(visibleSubmissions, registry, state.checks);

  const pendingCount = queueItems.filter((i) => i.submission.status === "pending").length;
  const criticalCount = queueItems.filter((i) => i.riskTier === "critical" && i.submission.status === "pending").length;
  const returnedCount = queueItems.filter((i) => i.submission.status === "returned").length;
  const approvedCount = queueItems.filter((i) => i.submission.status === "approved").length;

  return (
    <>
      <PageHeader
        eyebrow="Brand review queue"
        title="Franchise promotional email submissions"
        description="Franchise property marketers submit checked emails for brand approval. Reviewers see an actionable, risk-sorted queue derived from deterministic claim checks, can return submissions with feedback, and can approve only the exact submitted and reviewed text."
        actions={<ResetDemo />}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-paper px-4 py-3">
          <p className="text-xs font-medium text-muted">Pending review</p>
          <p className="mt-0.5 text-2xl font-semibold text-ink">{pendingCount}</p>
          <p className="text-[11px] text-muted">Awaiting brand reviewer</p>
        </div>
        <div className="rounded-xl border border-line bg-paper px-4 py-3">
          <p className="text-xs font-medium text-muted">High actionable risk</p>
          <p className="mt-0.5 text-2xl font-semibold text-escalate">{criticalCount}</p>
          <p className="text-[11px] text-muted">Escalations or required email checks</p>
        </div>
        <div className="rounded-xl border border-line bg-paper px-4 py-3">
          <p className="text-xs font-medium text-muted">Returned for revision</p>
          <p className="mt-0.5 text-2xl font-semibold text-clarify">{returnedCount}</p>
          <p className="text-[11px] text-muted">With reviewer feedback</p>
        </div>
        <div className="rounded-xl border border-line bg-paper px-4 py-3">
          <p className="text-xs font-medium text-muted">Approved for send</p>
          <p className="mt-0.5 text-2xl font-semibold text-pass">{approvedCount}</p>
          <p className="text-[11px] text-muted">Audit sealed to chain</p>
        </div>
      </div>

      <QueueList
        items={queueItems}
        persona={persona}
        overrideRequests={state.overrideRequests ?? []}
      />
    </>
  );
}
