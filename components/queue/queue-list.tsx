"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { QueueItem } from "@/lib/review/queue";
import type { Persona } from "@/data/personas";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { RolePrompt } from "@/components/auth/role-prompt";
import { formatDate } from "@/lib/dates";
import { diffSegments } from "@/lib/review/staleness";
import { returnSubmissionAction } from "@/app/actions/review";
import { cn } from "@/lib/cn";

export function QueueList({
  items,
  persona,
}: {
  items: QueueItem[];
  persona?: Persona;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "pending" | "returned" | "approved">("all");
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [returningId, setReturningId] = useState<string | null>(null);
  const [returnComment, setReturnComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = items.filter((item) => {
    if (filter === "all") return true;
    return item.submission.status === filter;
  });

  const toggleHistory = (id: string) => {
    setExpandedHistory((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleReturnSubmit = (submissionId: string) => {
    if (returnComment.trim().length < 3) {
      setError("Return comment must be at least 3 characters.");
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const res = await returnSubmissionAction({
          submissionId,
          comment: returnComment.trim(),
        });
        if (res.ok) {
          setReturningId(null);
          setReturnComment("");
          router.refresh();
        } else {
          setError(res.error);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to return submission.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex items-center gap-2">
          {(["all", "pending", "returned", "approved"] as const).map((key) => {
            const count = key === "all" ? items.length : items.filter((i) => i.submission.status === key).length;
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-ink text-white shadow-xs"
                    : "bg-paper text-ink-soft ring-1 ring-line hover:bg-canvas hover:text-ink",
                )}
              >
                {key.charAt(0).toUpperCase() + key.slice(1)} ({count})
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">Sorted by actionable risk derived server-side</p>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-line bg-paper p-8 text-center text-sm text-muted">
          No submissions match this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isPending = item.submission.status === "pending";
            const isReturned = item.submission.status === "returned";
            const isApproved = item.submission.status === "approved";
            const isReviewer = persona?.kind === "reviewer";
            const isReturningThis = returningId === item.submission.id;
            const showHistory = expandedHistory[item.submission.id];

            return (
              <Card key={item.submission.id} className="overflow-hidden">
                <CardHeader className="bg-canvas/50 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink">
                        {item.property?.name ?? item.submission.campaign.propertyId}
                      </span>
                      <span className="rounded bg-paper px-2 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line">
                        {item.brandName}
                      </span>
                      <span className="rounded bg-paper px-2 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line">
                        Franchised
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge tone={isApproved ? "pass" : isReturned ? "escalate" : "clarify"}>
                        {item.submission.status.toUpperCase()}
                      </Badge>
                      <Badge
                        tone={
                          item.riskTier === "critical"
                            ? "escalate"
                            : item.riskTier === "warning"
                              ? "clarify"
                              : item.riskTier === "clean"
                                ? "pass"
                                : "neutral"
                        }
                      >
                        {item.riskLabel}
                      </Badge>
                      <span className="rounded-md bg-canvas px-2 py-0.5 text-xs font-semibold text-ink ring-1 ring-line">
                        Rev {item.submission.revision}
                      </span>
                    </div>
                  </div>
                </CardHeader>

                <CardBody className="space-y-4 pt-3">
                  <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-muted">Submitter</p>
                      <p className="font-medium text-ink">{item.submission.submitterLabel}</p>
                    </div>
                    <div>
                      <p className="text-muted">Submitted</p>
                      <p className="font-medium text-ink">{formatDate(item.submission.submittedAt)}</p>
                    </div>
                    <div>
                      <p className="text-muted">Audience Segment</p>
                      <p className="font-medium text-ink">
                        {item.submission.campaign.audienceSegment?.kind ?? "Not set"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Send Date</p>
                      <p className="font-medium text-ink">{item.submission.campaign.sendDate}</p>
                    </div>
                  </div>

                  <div className="rounded-lg bg-canvas p-3 ring-1 ring-line">
                    <p className="text-xs font-semibold text-ink">
                      Subject: <span className="font-normal">{item.submission.draft.subject}</span>
                    </p>
                    {item.submission.draft.preheader && (
                      <p className="mt-1 text-xs text-ink-soft">
                        Preheader: <span>{item.submission.draft.preheader}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-pass-soft px-2.5 py-0.5 text-xs font-semibold text-pass ring-1 ring-pass-line">
                      {item.passCount} pass
                    </span>
                    {item.clarifyCount > 0 && (
                      <span className="rounded-full bg-clarify-soft px-2.5 py-0.5 text-xs font-semibold text-clarify ring-1 ring-clarify-line">
                        {item.clarifyCount} clarify
                      </span>
                    )}
                    {item.escalateCount > 0 && (
                      <span className="rounded-full bg-escalate-soft px-2.5 py-0.5 text-xs font-semibold text-escalate ring-1 ring-escalate-line">
                        {item.escalateCount} escalate
                      </span>
                    )}
                    {item.missingElements > 0 && (
                      <span className="rounded-full bg-escalate-soft px-2.5 py-0.5 text-xs font-semibold text-escalate ring-1 ring-escalate-line">
                        {item.missingElements} missing elements
                      </span>
                    )}
                    <span className="flex-1" />
                    {item.drift && (
                      <span className="rounded bg-escalate-soft px-2 py-0.5 text-[11px] font-medium text-escalate ring-1 ring-escalate-line">
                        Results drifted vs submission
                      </span>
                    )}
                    {isPending && item.checkMissing && (
                      <span className="rounded bg-clarify-soft px-2 py-0.5 text-[11px] font-medium text-clarify ring-1 ring-clarify-line">
                        Check record unavailable · re-check required
                      </span>
                    )}
                    {item.staleSources && (
                      <span className="rounded bg-clarify-soft px-2 py-0.5 text-[11px] font-medium text-clarify ring-1 ring-clarify-line">
                        Stale source detected
                      </span>
                    )}
                  </div>

                  {isReturned && item.submission.returnComment && (
                    <div className="rounded-lg bg-clarify-soft p-3 text-xs ring-1 ring-clarify-line">
                      <p className="font-semibold text-clarify">
                        Returned by {item.submission.reviewerLabel ?? "Brand reviewer"} on{" "}
                        {item.submission.reviewedAt ? formatDate(item.submission.reviewedAt) : "review"}:
                      </p>
                      <p className="mt-1 text-ink">{item.submission.returnComment}</p>
                    </div>
                  )}

                  {isApproved && (
                    <div className="rounded-lg bg-pass-soft p-3 text-xs text-pass ring-1 ring-pass-line">
                      <strong>Approved for send</strong> by {item.submission.reviewerLabel ?? "Brand reviewer"} on{" "}
                      {item.submission.reviewedAt ? formatDate(item.submission.reviewedAt) : "review"}.
                    </div>
                  )}

                  {item.submission.history.length > 0 && (
                    <div className="border-t border-line pt-3">
                      <button
                        type="button"
                        onClick={() => toggleHistory(item.submission.id)}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        {showHistory ? "Hide" : "Show"} revision history ({item.submission.history.length}{" "}
                        previous revision{item.submission.history.length === 1 ? "" : "s"})
                      </button>

                      {showHistory && (
                        <div className="mt-3 space-y-3">
                          {item.submission.history.map((rev) => {
                            const segs = diffSegments(rev.draft.body, item.submission.draft.body);
                            return (
                              <div
                                key={rev.revision}
                                className="rounded-lg border border-line bg-paper p-3 text-xs space-y-2"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold text-ink">Revision {rev.revision}</span>
                                  <span className="text-muted">{formatDate(rev.submittedAt)}</span>
                                </div>
                                {rev.returnComment && (
                                  <p className="rounded bg-canvas p-2 text-ink-soft">
                                    <strong className="text-ink">Feedback:</strong> &ldquo;{rev.returnComment}&rdquo;
                                  </p>
                                )}
                                {rev.diff && (
                                  <p className="text-[11px] text-muted">
                                    <strong className="text-ink">Changes made in next revision:</strong> {rev.diff.summary}
                                  </p>
                                )}
                                <div className="rounded border border-line bg-canvas/30 p-2 text-[11px] leading-relaxed">
                                  <p className="mb-1 font-semibold text-muted">Body word diff (Rev {rev.revision} vs Rev {item.submission.revision}):</p>
                                  {segs.map((s, idx) => {
                                    if (s.op === "added") {
                                      return (
                                        <span key={idx} className="bg-pass-soft text-pass font-medium px-0.5 rounded">
                                          {s.text}
                                        </span>
                                      );
                                    }
                                    if (s.op === "removed") {
                                      return (
                                        <span key={idx} className="bg-escalate-soft text-escalate line-through px-0.5 rounded">
                                          {s.text}
                                        </span>
                                      );
                                    }
                                    return <span key={idx}>{s.text}</span>;
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {isReturningThis && (
                    <div className="rounded-lg border border-line bg-canvas p-3 space-y-3">
                      <p className="text-xs font-semibold text-ink">Return submission with feedback</p>
                      <textarea
                        rows={3}
                        value={returnComment}
                        onChange={(e) => setReturnComment(e.target.value)}
                        placeholder="Explain what needs to be changed before this email can be approved..."
                        className="w-full rounded-md border border-line-strong bg-paper p-2 text-xs"
                      />
                      {error && <p className="text-xs text-escalate">{error}</p>}
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setReturningId(null);
                            setReturnComment("");
                            setError(null);
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => handleReturnSubmit(item.submission.id)}
                          disabled={pending || returnComment.trim().length < 3}
                        >
                          {pending ? "Returning…" : "Return to marketer"}
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                    <ButtonLink href={`/review?submission=${item.submission.id}`} variant="primary" size="sm">
                      Open in Review
                    </ButtonLink>

                    {isPending && isReviewer && !isReturningThis && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setReturningId(item.submission.id);
                          setReturnComment("");
                          setError(null);
                        }}
                      >
                        Return with comments
                      </Button>
                    )}

                    {isPending && !isReviewer && (
                      <RolePrompt
                        className="text-xs"
                        message="Signed in as property marketer. Switch to Brand reviewer to return or approve:"
                        suggestPersonaId="rev-brand"
                      />
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
