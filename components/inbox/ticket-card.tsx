"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Source } from "@/lib/domain/schemas";
import type { Ticket } from "@/lib/runtime/types";
import { REASON_LABEL } from "@/lib/domain/labels";
import { formatWindow } from "@/lib/dates";
import { properties } from "@/data/properties";
import { resolveTicketAction } from "@/app/actions/registry";
import { VerdictChip } from "@/components/verdict";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/badges";
import { SlaCountdown } from "./sla";
import { can } from "@/lib/auth/permissions";
import type { Persona } from "@/data/personas";
import { RolePrompt } from "@/components/auth/role-prompt";

export function TicketCard({
  ticket: t,
  sources,
  ownerRole,
  slaHours,
  clockOffsetMs,
  persona,
}: {
  ticket: Ticket;
  sources: Source[];
  ownerRole: string;
  slaHours: number;
  clockOffsetMs: number;
  persona?: Persona;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const draftSource = sources.find((s) => s.status === "draft" && s.ownerId === t.ownerId);
  const property = properties.find((p) => p.id === t.campaign.propertyId)?.name;
  const canResolve = persona ? can(persona, "resolveTicket", { ownerId: t.ownerId, ticket: t }) : { ok: true as const };
  const disabledReason = !canResolve.ok ? `Only ${ownerRole} can answer this request.` : undefined;

  const resolve = (approve: boolean) =>
    start(async () => {
      await resolveTicketAction({
        ticketId: t.id,
        note: note.trim() || (approve ? `Approved ${draftSource?.title}` : "Reviewed and resolved"),
        approveSourceId: approve ? draftSource!.id : null,
        by: ownerRole,
      });
      router.refresh();
    });

  return (
    <li className="rounded-xl border border-line bg-paper p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={t.kind === "clarification" ? "clarify" : "escalate"}>{t.kind === "clarification" ? "Clarification" : "Escalation"}</Badge>
        <VerdictChip verdict={t.result} size="sm" />
        <span className="text-xs text-muted">{REASON_LABEL[t.reasonCode]}</span>
        {t.status === "open" && (
          canResolve.ok ? (
            <Badge tone="pass">You can answer</Badge>
          ) : (
            <span className="text-[11px] text-muted">Awaiting {ownerRole}</span>
          )
        )}
        <span className="flex-1" />
        <span className="text-[11px] text-muted">
          {t.id} · {new Date(t.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
        </span>
      </div>
      <div className="mt-2">
        <SlaCountdown key={clockOffsetMs} ticket={t} offsetMs={clockOffsetMs} slaHours={slaHours} />
      </div>
      {t.escalation && (
        <p className="mt-2 rounded-md bg-escalate-soft px-3 py-2 text-xs text-escalate ring-1 ring-escalate-line">
          <strong>Auto-escalated</strong> to {t.escalation.to} — {t.escalation.reason}
        </p>
      )}
      {t.items && t.items.length > 0 ? (
        <div className="mt-2 space-y-2">
          <p className="text-xs font-semibold text-ink">Items ({t.items.length}):</p>
          <ul className="divide-y divide-line rounded-md border border-line bg-canvas/40 text-xs">
            {t.items.map((item, idx) => (
              <li key={idx} className="p-2 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <VerdictChip verdict={item.result} size="sm" />
                  <span className="font-medium text-ink">“{item.claimText}”</span>
                  <span className="text-muted">({REASON_LABEL[item.reasonCode]})</span>
                </div>
                <p className="text-muted text-[11px] leading-relaxed">{item.explanation}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm font-medium text-ink">“{t.claimText}”</p>
          <p className="mt-2 text-xs leading-5 text-muted">{t.explanation}</p>
        </>
      )}
      <p className="text-xs text-muted">
        {property} · stay {formatWindow(t.campaign.stayWindow)} · requested by {t.requestedBy}
      </p>
      {t.requestNote && <p className="mt-2 rounded-md bg-canvas px-3 py-2 text-sm text-ink-soft ring-1 ring-line">{t.requestNote}</p>}
      {sources.length > 0 && (
        <ul className="mt-2 space-y-1">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-1.5 text-xs">
              <StatusBadge status={s.status} />
              <span className="text-ink">{s.title}</span>
              <span className="text-muted">
                {s.id} {s.version}
              </span>
            </li>
          ))}
        </ul>
      )}

      {t.status === "resolved" && t.resolution ? (
        <div className="mt-3 rounded-md bg-pass-soft px-3 py-2 text-sm text-pass ring-1 ring-pass-line">
          <strong>Resolved</strong> by {t.resolution.by}: {t.resolution.note}
          {t.resolution.action === "approved_source" && (
            <>
              {" "}
              — source approved.{" "}
              <Link href="/review" className="font-medium underline">
                Back to the review to re-check →
              </Link>
            </>
          )}
        </div>
      ) : (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            resolve(false);
          }}
        >
          {!canResolve.ok && (
            <RolePrompt
              message={`Only ${ownerRole} can answer this request.`}
              suggestPersonaId={canResolve.suggestPersonaId}
              className="mb-2"
            />
          )}
          <label htmlFor={`res-${t.id}`} className="sr-only">
            Resolution note
          </label>
          <textarea
            id={`res-${t.id}`}
            rows={2}
            value={note}
            disabled={!canResolve.ok || pending}
            title={disabledReason}
            onChange={(e) => setNote(e.target.value)}
            placeholder={draftSource ? "e.g., December rates are confirmed." : "Resolution note"}
            className="w-full rounded-md border border-line-strong bg-paper p-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
          />
          <div className="flex flex-wrap gap-2">
            {draftSource && (
              <Button size="sm" disabled={!canResolve.ok || pending} title={disabledReason} onClick={() => resolve(true)}>
                Approve draft source & resolve
              </Button>
            )}
            <Button size="sm" variant="secondary" type="submit" disabled={!canResolve.ok || pending} title={disabledReason}>
              Resolve with note
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
