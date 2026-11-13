"use client";

import { useState } from "react";
import type { Claim, Owner, Source, VerdictRecord } from "@/lib/domain/schemas";
import { CLAIM_TYPE_LABEL, linkLabel, REASON_LABEL } from "@/lib/domain/labels";
import { DECISION_TABLE } from "@/lib/verify/decision-table";
import { VerdictChip, VERDICT_STYLE } from "@/components/verdict";
import { ProvenanceBadge, StatusBadge } from "@/components/badges";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

/**
 * Why this result: the decision-table rows whose conditions were true, in table order. The first one decides; any later
 * ones were outranked (e.g., a price that matches its source but lacks the all-in total).
 */
function DecisionTrace({ decision }: { decision: NonNullable<VerdictRecord["decision"]> }) {
  const rows = DECISION_TABLE.filter((r) => decision.flags.includes(r.flag) || r.rule === decision.rule);
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted hover:text-ink max-sm:py-2.5">How ClaimCheck reached this result</summary>
      <ol className="mt-2 space-y-2 rounded-lg bg-canvas px-4 py-3 group-data-stale/card:bg-paper">
        {rows.map((r) => {
          const fired = r.rule === decision.rule;
          return (
            <li key={r.rule} className={cn("flex gap-2", !fired && "text-muted")}>
              <span className="w-5 shrink-0 text-right tabular-nums">{r.rule}.</span>
              <span>
                <span className={fired ? "font-medium text-ink" : ""}>{r.condition}</span>{" "}
                {fired ? <VerdictChip verdict={r.result} size="sm" /> : <span className="italic">— also true, outranked</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-1 text-[11px] text-muted">
        {DECISION_TABLE.length} rows checked in order — legal, then conflicts, then information gaps, then verified; the first true row decides. A claim never passes by
        default.
      </p>
    </details>
  );
}

const CHECK_ICON = { pass: "✓", fail: "✗", na: "–" } as const;
const CHECK_COLOR = { pass: "text-pass", fail: "text-escalate", na: "text-muted" } as const;

export function ClaimCard({
  claim,
  verdict,
  sources,
  owner,
  focused,
  ticket,
  stale = false,
  busy,
  onFocus,
  onApplyFix,
  onTicket,
  passScope,
}: {
  /** PASS only: what the pass confirms and what it does not (`gap`: the sentence has wording no claim covers). */
  passScope?: { note: string; gap: boolean };
  claim: Claim;
  verdict: VerdictRecord;
  sources: Record<string, Source>;
  owner: Owner | undefined;
  focused: boolean;
  ticket?: { id: string; kind: "clarification" | "escalation" };
  /** The text changed after this check: the card describes old text and must not be acted on. */
  stale?: boolean;
  busy: boolean;
  onFocus: () => void;
  onApplyFix: () => void;
  onTicket: (kind: "clarification" | "escalation", note: string) => void;
}) {
  const [open, setOpen] = useState(verdict.result !== "PASS");
  const [composing, setComposing] = useState<null | "clarification" | "escalation">(null);
  const [note, setNote] = useState("");
  const expanded = open || focused;
  const matched = verdict.matchedSourceIds.map((id) => sources[id]).filter(Boolean);
  const style = VERDICT_STYLE[verdict.result];
  const showScope = verdict.result === "PASS" && passScope !== undefined;

  const startTicket = (kind: "clarification" | "escalation") => {
    setComposing(kind);
    setNote(
      kind === "clarification"
        ? `Please confirm "${claim.text}" for this campaign (${REASON_LABEL[verdict.reasonCode].toLowerCase()}).`
        : `Needs a decision: "${claim.text}" — ${REASON_LABEL[verdict.reasonCode].toLowerCase()}.`,
    );
  };

  return (
    <li
      id={`card-${claim.id}`}
      data-stale={stale || undefined}
      // Stale = an old result: a dashed amber edge on a tinted card (its wells turn white) and the Stale badge. Text keeps
      // its full color: dimming it with opacity took muted text and the PASS stamp below 4.5:1.
      className={cn(
        "group/card rounded-xl border",
        stale ? "border-dashed border-clarify bg-canvas" : focused ? cn("bg-paper ring-2", style.ring, "border-transparent") : "border-line bg-paper",
      )}
    >
      <button type="button" onClick={() => { setOpen(!expanded); onFocus(); }} aria-expanded={expanded} className="flex w-full items-start gap-3 px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <VerdictChip verdict={verdict.result} size="sm" />
            <span className="font-label text-xs text-muted">{CLAIM_TYPE_LABEL[claim.claimType]}</span>
            <span className="text-[11px] text-muted">· {REASON_LABEL[verdict.reasonCode]}</span>
            {stale && <Badge tone="clarify">Stale · re-check</Badge>}
            {claim.extractor === "llm" && <Badge tone="accent">LLM-found</Badge>}
            {verdict.link && (
              <Badge tone="neutral" data-testid="link-badge" title="The AI reading proposed this record; rules checked its status, scope, dates and figures. The match in meaning was judged by the model.">
                {linkLabel(verdict.link)}
              </Badge>
            )}
            {ticket && <Badge tone="accent">{ticket.kind === "clarification" ? "Clarification sent" : "Escalated"}</Badge>}
          </span>
          <span className="font-heading mt-2 block text-base leading-snug text-ink">“{claim.text}”</span>
          {!expanded && (
            <span className="mt-0.5 block truncate text-xs text-muted">
              {matched[0] ? matched[0].title : "No source found"} · {owner?.role}
            </span>
          )}
          {showScope && !expanded && passScope.gap && (
            <span data-testid="pass-scope" className="mt-1 block text-xs leading-5 text-ink-soft">
              {passScope.note}
            </span>
          )}
        </span>
        <span aria-hidden className="text-muted">{expanded ? "▾" : "▸"}</span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-line px-5 py-4 text-sm">
          <p className="leading-6 text-ink-soft">{verdict.explanation}</p>
          {showScope && (
            <p data-testid="pass-scope" className="border-l-2 border-line-strong pl-3 text-xs leading-5 text-ink-soft">
              {passScope.note}
            </p>
          )}

          {verdict.nextSteps && (
            <div className="rounded-lg bg-canvas px-4 py-3 text-xs group-data-stale/card:bg-paper">
              <p className="font-heading text-sm text-ink">What to do next</p>
              <p className="mt-2 leading-5 text-ink-soft">{verdict.nextSteps.action}</p>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm text-ink-soft">
                <dt className="font-label text-xs leading-5 text-muted">Ask</dt>
                <dd>{verdict.nextSteps.ownerRole}</dd>
                <dt className="font-label text-xs leading-5 text-muted">Response</dt>
                <dd>within {verdict.nextSteps.slaHours} business hours (sample SLA) · then {verdict.nextSteps.escalatesTo}</dd>
                <dt className="font-label text-xs leading-5 text-muted">Helpline</dt>
                <dd>{verdict.nextSteps.helpline}</dd>
                {verdict.nextSteps.faqUrl && (
                  <>
                    <dt className="font-label text-xs leading-5 text-muted">FAQ</dt>
                    <dd>
                      <a className="text-accent underline" href={verdict.nextSteps.faqUrl} target="_blank" rel="noreferrer" title="Sample link on a reserved .example domain">
                        {verdict.nextSteps.faqLabel}
                      </a>
                    </dd>
                  </>
                )}
              </dl>
            </div>
          )}

          {verdict.result !== "PASS" && (
            <div className="border-t border-line pt-4">
              <p className="font-heading text-sm text-ink">Suggested fix</p>
              <p className="mt-1 text-xs text-ink-soft">{verdict.fix.description}</p>
              {(verdict.fix.kind === "replace" || verdict.fix.kind === "replace_sentence") && (
                <p className="mt-1 text-xs">
                  <span className="text-muted line-through">{verdict.fix.kind === "replace" ? claim.text : "the sentence"}</span> →{" "}
                  <span className="font-medium text-pass">{verdict.fix.replacement}</span>
                </p>
              )}
            </div>
          )}

          {verdict.result !== "PASS" && (
            <div className="flex flex-wrap gap-2">
              {verdict.fix.kind !== "none" && (
                <Button size="sm" onClick={onApplyFix} disabled={busy}>
                  {verdict.fix.kind === "remove_sentence" ? "Remove sentence" : "Apply suggested fix"}
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => startTicket("clarification")} disabled={busy || Boolean(ticket)}>
                Request clarification
              </Button>
              <Button size="sm" variant="secondary" onClick={() => startTicket("escalation")} disabled={busy || Boolean(ticket)}>
                Escalate
              </Button>
            </div>
          )}

          <details className="border-t border-line pt-4 text-xs">
            <summary className="cursor-pointer font-label text-xs text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-sm:py-2.5">Evidence and check details</summary>
            <div className="mt-3 space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg bg-canvas px-4 py-3 group-data-stale/card:bg-paper">
                  <p className="font-label text-xs text-muted">Source</p>
                  {matched.length ? (
                    matched.slice(0, 3).map((s) => (
                      <div key={s.id} className="mt-1">
                        <p className="text-xs font-medium text-ink">{s.title}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <StatusBadge status={s.status} />
                          <ProvenanceBadge provenance={s.provenance} />
                          <span className="text-[11px] text-muted">{s.id} {s.version}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="mt-1 text-xs font-medium text-escalate">No source found</p>
                  )}
                </div>
                <div className="rounded-lg bg-canvas px-4 py-3 group-data-stale/card:bg-paper">
                  <p className="font-label text-xs text-muted">Owner</p>
                  <p className="mt-1 text-xs font-medium text-ink">{owner?.role}</p>
                  <p className="text-[11px] text-muted">{owner?.team}</p>
                  {verdict.routedBecause && <p className="mt-1 text-[11px] leading-4 text-muted">{verdict.routedBecause}</p>}
                </div>
              </div>

              {verdict.authority && (
                <p className="text-[11px] text-muted">
                  Authority: <span className="font-medium text-ink-soft">{verdict.authority.authorityLabel}</span> · {verdict.authority.label}
                </p>
              )}
              <ul className="space-y-1" aria-label="Checks">
                {verdict.checks.map((k) => (
                  <li key={k.id} className="flex gap-2 text-xs">
                    <span aria-hidden className={cn("w-3 font-bold", CHECK_COLOR[k.status])}>
                      {CHECK_ICON[k.status]}
                    </span>
                    <span className="sr-only">{k.status}: </span>
                    <span>
                      <span className="font-medium text-ink">{k.label}.</span> <span className="text-muted">{k.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>

              {verdict.decision && <DecisionTrace decision={verdict.decision} />}
            </div>
          </details>

          {composing && (
            <form
              className="space-y-2 rounded-lg bg-canvas p-3 ring-1 ring-line"
              onSubmit={(e) => {
                e.preventDefault();
                onTicket(composing, note);
                setComposing(null);
              }}
            >
              <label htmlFor={`note-${claim.id}`} className="block text-xs font-medium text-ink-soft">
                {composing === "clarification" ? "Request clarification from" : "Escalate to"} {owner?.role}
              </label>
              <textarea id={`note-${claim.id}`} rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-md border border-control bg-paper p-2 text-xs focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30" />
              <div className="flex gap-2">
                <Button size="sm" type="submit">
                  Send to owner inbox
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setComposing(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </li>
  );
}
