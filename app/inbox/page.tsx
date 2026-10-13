import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ResetDemo } from "@/components/reset-demo";
import { EmptyState } from "@/components/empty-state";
import { TicketCard } from "@/components/inbox/ticket-card";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import { effectiveRegistry, readState } from "@/lib/runtime/store";

export const metadata: Metadata = { title: "Owner inbox" };
export const dynamic = "force-dynamic";

export default function InboxPage() {
  const state = readState();
  const registry = effectiveRegistry(state);
  const open = state.tickets.filter((t) => t.status === "open").length;
  return (
    <>
      <PageHeader
        eyebrow="Owner inbox"
        title="Clarifications and escalations, routed to one owner per content type"
        description="Each content type has exactly one owner. When an owner resolves a ticket — for example, approving December rates — the review re-check passes. That closes the loop."
        actions={<ResetDemo />}
      />
      {state.tickets.length === 0 ? (
        <EmptyState title="No tickets yet" action={<ButtonLink href="/review">Start a review</ButtonLink>}>
          In the review workspace, use “Request clarification” or “Escalate” on any claim. Try the “Courtyard business promo — December rates not set” scenario.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          <p className="text-sm text-muted">
            {open} open · {state.tickets.length - open} resolved
          </p>
          {registry.owners.map((o) => {
            const tickets = state.tickets.filter((t) => t.ownerId === o.id).sort((a, b) => Number(a.status === "resolved") - Number(b.status === "resolved"));
            return (
              <section key={o.id} aria-labelledby={`owner-${o.id}`}>
                <div className="mb-3 flex flex-wrap items-baseline gap-2 border-b border-line pb-2">
                  <h2 id={`owner-${o.id}`} className="text-base font-semibold text-ink">
                    {o.role}
                  </h2>
                  <span className="text-xs text-muted">
                    {o.team} · owns {o.owns.map((t) => CLAIM_TYPE_LABEL[t]).join(", ")} · SLA {o.slaHours}h
                  </span>
                  <span className="flex-1" />
                  <Badge tone={tickets.some((t) => t.status === "open") ? "clarify" : "neutral"}>{tickets.filter((t) => t.status === "open").length} open</Badge>
                </div>
                {tickets.length === 0 ? (
                  <p className="text-sm text-muted">Nothing waiting.</p>
                ) : (
                  <ul className="grid gap-3 lg:grid-cols-2">
                    {tickets.map((t) => (
                      <TicketCard key={t.id} ticket={t} ownerRole={o.role} sources={t.sourceIds.map((id) => registry.sources.find((s) => s.id === id)!).filter(Boolean)} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      {state.activity.length > 0 && (
        <section className="mt-10" aria-labelledby="activity-h">
          <h2 id="activity-h" className="mb-2 text-sm font-semibold text-ink">
            Activity log
          </h2>
          <ol className="divide-y divide-line rounded-xl border border-line bg-paper text-sm">
            {state.activity.slice(0, 25).map((a, i) => (
              <li key={i} className="flex gap-3 px-4 py-2">
                <span className="w-40 shrink-0 text-xs text-muted">{new Date(a.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</span>
                <span className="text-ink-soft">{a.message}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted">
            Runtime overrides are visible in the <Link className="text-accent underline" href="/sources">authority registry</Link>.
          </p>
        </section>
      )}
    </>
  );
}
