"use client";

import { useState } from "react";
import Link from "next/link";
import type { CheckResponse } from "@/lib/review/types";
import type { AuditRecord } from "@/lib/runtime/types";
import { REASON_LABEL } from "@/lib/domain/labels";
import { MIN_JUSTIFICATION, nonOverridable } from "@/lib/review/gate";
import { sendWindowLine } from "@/lib/review/audit";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { VerdictChip } from "@/components/verdict";
import { RolePrompt } from "@/components/auth/role-prompt";
import { can } from "@/lib/auth/permissions";
import type { Persona } from "@/data/personas";
import { cn } from "@/lib/cn";
import { formatDuration, ReviewTimer } from "./timer";
import type { ReviewState } from "./state";

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ApproveStep({
  check,
  stale,
  persona,
  reviewer: _reviewer,
  timer,
  approval,
  rated,
  approving,
  error,
  onReviewer: _onReviewer,
  onApprove,
  onRate,
  onBack,
  onNew,
}: {
  check: CheckResponse | null;
  stale: boolean;
  persona?: Persona;
  reviewer?: string;
  timer: ReviewState["timer"];
  approval: ReviewState["approval"];
  rated: boolean;
  approving: boolean;
  error: string | null;
  onReviewer?: (r: string) => void;
  onApprove: (justification: string | null) => void;
  onRate: (score: number, comment: string) => void;
  onBack: () => void;
  onNew: () => void;
}) {
  const [override, setOverride] = useState(false);
  const [justification, setJustification] = useState("");
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState("");

  if (approval) return <Approved audit={approval.audit} markdown={approval.markdown} html={approval.html} rated={rated} score={score} setScore={setScore} comment={comment} setComment={setComment} onRate={onRate} onNew={onNew} />;

  const unresolvedClaims = check ? check.claims.map((c, i) => ({ c, v: check.verdicts[i] })).filter((x) => x.v.result !== "PASS") : [];
  const missing = (check?.emailChecks ?? []).filter((c) => c.status === "fail");
  // Each unresolved claim and each missing required element blocks approval (the server applies the same gate).
  const unresolved = [...unresolvedClaims, ...missing];
  // Override policy (lib/review/gate.ts): legal requirements can't be overridden; they are fixed in the copy.
  const legal = check ? nonOverridable(check.verdicts, check.emailChecks ?? []) : { claims: 0, elements: 0 };
  const legalCount = legal.claims + legal.elements;
  const noSegment = Boolean(check) && !check?.campaign.audienceSegment;
  const permission = can(persona, "approve", { propertyId: check?.campaign.propertyId });
  const canApprove =
    Boolean(check) &&
    !stale &&
    !noSegment &&
    permission.ok &&
    (unresolved.length === 0 || (legalCount === 0 && override && justification.trim().length >= MIN_JUSTIFICATION));

  const disabledReason = !check
    ? "Run the check first"
    : !permission.ok
      ? permission.reason
      : stale
        ? "Stale: re-check needed"
        : noSegment
          ? "Audience segment not set"
          : unresolved.length && (!override || justification.trim().length < MIN_JUSTIFICATION)
            ? `Unresolved claims require a written justification (at least ${MIN_JUSTIFICATION} characters)`
            : undefined;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Step 5 · Human approval</CardTitle>
          <p className="mt-1 text-sm text-muted">A person makes the final send decision. ClaimCheck never sends email — approving exports the draft and an audit record.</p>
        </CardHeader>
        <CardBody className="space-y-4">
          {!check ? (
            <p className="text-sm text-muted">Run the check first.</p>
          ) : unresolved.length === 0 ? (
            <div className="rounded-lg bg-pass-soft px-4 py-3 text-sm text-pass ring-1 ring-pass-line">
              <strong>All {check.claims.length} claims pass.</strong> Every claim has a current, approved, in-scope source with an owner
              {check.emailChecks?.length ? ", and every required email element is present" : ""}.
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">
                {[unresolvedClaims.length && `${unresolvedClaims.length} claim(s) unresolved`, missing.length && `${missing.length} required element(s) missing`].filter(Boolean).join(" and ")}, so approval
                is locked:
              </p>
              <ul className="divide-y divide-line rounded-lg ring-1 ring-line">
                {unresolvedClaims.map(({ c, v }) => (
                  <li key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <VerdictChip verdict={v.result} size="sm" />
                    <span className="font-medium text-ink">“{c.text}”</span>
                    <span className="text-xs text-muted">{REASON_LABEL[v.reasonCode]}</span>
                  </li>
                ))}
                {missing.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="inline-flex items-center rounded-full bg-escalate-soft px-2 py-0.5 text-[11px] font-semibold text-escalate ring-1 ring-escalate-line">MISSING</span>
                    <span className="font-medium text-ink">{m.label}</span>
                    <span className="text-xs text-muted">{m.basis === "legal" ? "Required by a legal rule for this region" : "Required by the brand standard"}</span>
                  </li>
                ))}
              </ul>
              {legalCount > 0 ? (
                <p className="rounded-md bg-escalate-soft px-3 py-2 text-sm text-escalate ring-1 ring-escalate-line">
                  <strong>
                    {legalCount} {legalCount === 1 ? "item is a legal requirement" : "items are legal requirements"}
                  </strong>{" "}
                  ({[legal.claims && `${legal.claims} claim(s) on a legal rule`, legal.elements && `${legal.elements} legally required element(s)`].filter(Boolean).join(", ")}), so no override is
                  offered: fix the copy in Step 4 and re-check.
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted">Resolve them in Step 4 (apply a fix, or get the owner to approve and re-check) — or override below with a written justification. Overrides are logged.</p>
                  <label className="flex items-center gap-2 pt-2 text-sm text-ink">
                    <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />
                    Override with written justification
                  </label>
                </>
              )}
              {override && legalCount === 0 && (
                <div>
                  <label htmlFor="justification" className="sr-only">
                    Justification
                  </label>
                  <textarea
                    id="justification"
                    rows={3}
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                    placeholder={`Why is it acceptable to send with these claims unresolved? (min. ${MIN_JUSTIFICATION} characters)`}
                    className="w-full rounded-md border border-line-strong bg-paper p-2 text-sm"
                  />
                  <p className={cn("text-xs", justification.trim().length >= MIN_JUSTIFICATION ? "text-pass" : "text-muted")}>{justification.trim().length}/{MIN_JUSTIFICATION} characters minimum</p>
                </div>
              )}
            </div>
          )}
          {check?.sendWindow && !stale && (
            <p className="rounded-md bg-canvas px-3 py-2 text-xs leading-5 text-ink-soft ring-1 ring-line">
              <span className="font-medium text-ink">Send window:</span>{" "}
              {sendWindowLine({ ...check.sendWindow, persistent: check.sendWindow.persistent.length })}. It goes into the audit record, and approved emails are re-checked
              against the registry until they are sent.
            </p>
          )}
          {noSegment && (
            <p className="rounded-md bg-clarify-soft px-3 py-2 text-sm text-clarify" role="status">
              <strong>Audience segment not set.</strong> Choose who receives this email in Step 1 and re-check: without a segment, member and elite-tier perks aren&apos;t
              checked against the recipients, so approval is locked.
            </p>
          )}
          {stale && (
            <p className="rounded-md bg-clarify-soft px-3 py-2 text-sm text-clarify" role="status">
              <strong>Stale: re-check needed.</strong> The text changed after the last check, so approval is locked. Go back to Step 4 and re-check.
            </p>
          )}
          {error && (
            <p className="rounded-md bg-escalate-soft px-3 py-2 text-sm text-escalate" role="alert">
              {error}
            </p>
          )}
          {!permission.ok && (
            <RolePrompt message={permission.reason} suggestPersonaId={permission.suggestPersonaId} />
          )}
          <div className="rounded-md bg-canvas px-3 py-2 text-xs text-ink-soft ring-1 ring-line">
            <span className="text-muted">Approving as: </span>
            <span className="font-semibold text-ink">{persona?.label ?? "Brand marketing reviewer"}</span>
          </div>
        </CardBody>
        <div className="flex items-center justify-between border-t border-line px-5 py-3">
          <Button variant="secondary" onClick={onBack}>
            ← Back to check
          </Button>
          <Button
            onClick={() => onApprove(unresolved.length ? justification : null)}
            disabled={!canApprove || approving}
            title={disabledReason}
            variant={unresolved.length && override && !legalCount ? "danger" : "primary"}
          >
            {approving ? "Approving…" : unresolved.length && override && !legalCount ? "Approve with override" : "Approve for send"}
          </Button>
        </div>
      </Card>
      <Card className="h-fit">
        <CardBody className="space-y-3 text-sm">
          <p className="font-semibold text-ink">What approval does</p>
          <ul className="list-disc space-y-1 pl-5 text-ink-soft">
            <li>Re-checks the final text on the server and refuses it if its SHA-256 hash differs from the text you checked, or if the results differ from the ones you saw.</li>
            <li>Stores the exact claim set you reviewed, including any claims the LLM found, so later monitoring re-verifies every one of them.</li>
            <li>Exports the email (HTML) and an audit record (JSON + Markdown) with every claim, verdict, source, owner and the dates checked.</li>
            <li>Stores the review time for the ≤ 5 min metric.</li>
          </ul>
          <p className="rounded-md bg-canvas px-3 py-2 text-xs font-medium text-ink ring-1 ring-line">ClaimCheck never sends email.</p>
          <ReviewTimer startedAt={timer.startedAt} stoppedAt={timer.stoppedAt} />
        </CardBody>
      </Card>
    </div>
  );
}

function Approved({
  audit,
  markdown,
  html,
  rated,
  score,
  setScore,
  comment,
  setComment,
  onRate,
  onNew,
}: {
  audit: AuditRecord;
  markdown: string;
  html: string;
  rated: boolean;
  score: number;
  setScore: (n: number) => void;
  comment: string;
  setComment: (s: string) => void;
  onRate: (score: number, comment: string) => void;
  onNew: () => void;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardBody className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-pass text-lg text-white" aria-hidden>
              ✓
            </span>
            <div>
              <h2 className="text-lg font-semibold text-ink">Approved for send by {audit.reviewer}</h2>
              <p className="text-sm text-muted">
                Audit {audit.id} · {audit.summary.pass} pass · {audit.summary.clarify} clarify · {audit.summary.escalate} escalate
                {audit.reviewDurationMs != null && <> · review time {formatDuration(audit.reviewDurationMs)}</>}
              </p>
              {audit.overrideJustification && <p className="mt-1 text-sm text-escalate">Override logged: “{audit.overrideJustification}”</p>}
              {audit.textHash && (
                <p className="mt-1 text-xs text-muted">
                  Approved text SHA-256 <code className="break-all">{audit.textHash}</code> — any later edit no longer matches this record.
                </p>
              )}
              {audit.sendWindow && <p className="mt-1 text-xs text-muted">Send window: {sendWindowLine(audit.sendWindow)}.</p>}
            </div>
          </div>
          <p className="rounded-md bg-canvas px-3 py-2 text-sm text-ink ring-1 ring-line">
            <strong>ClaimCheck never sends email.</strong> Hand the exported HTML to your email platform; keep the audit record with the campaign.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => download(`${audit.id}-email.html`, html, "text/html")}>Download email (HTML)</Button>
            <Button variant="secondary" onClick={() => download(`${audit.id}-audit.json`, JSON.stringify(audit, null, 2), "application/json")}>
              Audit record (JSON)
            </Button>
            <Button variant="secondary" onClick={() => download(`${audit.id}-audit.md`, markdown, "text/markdown")}>
              Audit record (Markdown)
            </Button>
            <ButtonLink variant="ghost" href={`/api/audit/${audit.id}?format=print`} target="_blank">
              Printable audit ↗
            </ButtonLink>
          </div>
          <div className="flex gap-2 pt-2">
            <Button variant="secondary" onClick={onNew}>
              Start a new review
            </Button>
            <Link href="/inbox" className="self-center text-sm text-accent hover:underline">
              Owner inbox →
            </Link>
          </div>
        </CardBody>
      </Card>
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>How useful was this review?</CardTitle>
          <p className="mt-1 text-xs text-muted">Reviewer usefulness survey (target ≥ 4/5).</p>
        </CardHeader>
        <CardBody>
          {rated ? (
            <p className="text-sm text-pass">Thanks — your rating was recorded.</p>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (score) onRate(score, comment);
              }}
            >
              <fieldset>
                <legend className="sr-only">Usefulness, 1 to 5</legend>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n} className={cn("flex size-10 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold ring-1", score === n ? "bg-ink text-white ring-ink" : "bg-paper text-ink ring-line-strong hover:bg-canvas")}>
                      <input type="radio" name="score" value={n} className="sr-only" checked={score === n} onChange={() => setScore(n)} />
                      {n}
                    </label>
                  ))}
                </div>
                <p className="mt-1 flex justify-between text-[11px] text-muted">
                  <span>Not useful</span>
                  <span>Very useful</span>
                </p>
              </fieldset>
              <label htmlFor="comment" className="sr-only">
                Comment
              </label>
              <textarea id="comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Optional comment" className="w-full rounded-md border border-line-strong bg-paper p-2 text-sm" />
              <Button type="submit" size="sm" disabled={!score}>
                Submit rating
              </Button>
            </form>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
