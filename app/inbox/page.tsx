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
import { DemoClock, SimulateTimeButton } from "@/components/inbox/sla";
import { currentPersona } from "@/lib/auth/session";
import { AcknowledgeAlertButton } from "@/components/inbox/acknowledge-alert-button";
import { cn } from "@/lib/cn";
import { clientClockOffsetMs, clockInfo } from "@/lib/runtime/clock";
import { formatDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Owner inbox" };
export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const persona = await currentPersona();
  const state = readState();
  const clockOffset = clientClockOffsetMs(state);
  const clock = clockInfo();
  const registry = effectiveRegistry(state);
  const open = state.tickets.filter((t) => t.status === "open").length;

  const alerts = state.alerts ?? [];
  const openAlertsCount = alerts.filter((a) => a.status === "open").length;

  const alertsByOwner = new Map<string, { ownerId: string; ownerRole: string; alerts: typeof alerts }>();
  for (const a of alerts) {
    const alertOwners = a.owners.length > 0 ? a.owners : [{ id: "own-brand", role: "Brand Standards" }];
    for (const o of alertOwners) {
      const existing = alertsByOwner.get(o.id) ?? { ownerId: o.id, ownerRole: o.role, alerts: [] };
      if (!existing.alerts.some((x) => x.id === a.id)) {
        existing.alerts.push(a);
      }
      alertsByOwner.set(o.id, existing);
    }
  }
  return (
    <>
      <PageHeader
        eyebrow="Owner inbox"
        title="Clarifications and escalations, routed to one owner per content type"
        description="Each content type has exactly one owner per operating model. Owners answer within a response SLA (sample: 24 business hours); unanswered tickets escalate automatically. When an owner resolves a ticket — for example, approving December rates — the review re-check passes. That closes the loop."
        actions={<ResetDemo />}
      />
      <div className="mb-6 flex flex-wrap items-center gap-3 border-y border-line py-4 text-sm">
        <DemoClock key={clockOffset} offsetMs={clockOffset} simulatedMs={state.clockOffsetMs} anchorLabel={clock.anchor ? formatDate(clock.anchor) : null} />
        <span className="flex-1" />
        <SimulateTimeButton />
      </div>
      {state.tickets.length === 0 ? (
        <EmptyState title="No tickets yet" action={<ButtonLink href="/review">Start a review</ButtonLink>}>
          In the review workspace, use “Request clarification” or “Escalate” on any claim. Try the “Courtyard business promo — December rates not set” scenario.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          <p className="text-sm text-muted">
            {open} open · {state.tickets.length - open} resolved
          </p>
          {registry.owners
            .filter((o) => state.tickets.some((t) => t.ownerId === o.id))
            .map((o) => {
            const tickets = state.tickets.filter((t) => t.ownerId === o.id).sort((a, b) => Number(a.status === "resolved") - Number(b.status === "resolved"));
            const canAnswer = persona.kind === "owner" && Boolean(persona.ownerIds?.includes(o.id));
            return (
              <section key={o.id} aria-labelledby={`owner-${o.id}`}>
                <div className="mb-3 flex flex-wrap items-baseline gap-2 border-b border-line pb-2">
                  <h2 id={`owner-${o.id}`} className="font-heading text-lg text-ink">
                    {o.role}
                  </h2>
                  <span className="text-xs text-muted">
                    {o.team} · owns {o.owns.map((t) => CLAIM_TYPE_LABEL[t]).join(", ")} · SLA {o.slaHours} business hours · escalates to {o.escalatesTo}
                  </span>
                  <span className="flex-1" />
                  {canAnswer && <Badge tone="pass">You can answer</Badge>}
                  <Badge tone={tickets.some((t) => t.status === "open") ? "clarify" : "neutral"}>{tickets.filter((t) => t.status === "open").length} open</Badge>
                </div>
                {tickets.length === 0 ? (
                  <p className="text-sm text-muted">Nothing waiting.</p>
                ) : (
                  <div className="space-y-6">
                    {tickets.some((t) => t.status === "open") && <div><h3 className="font-heading mb-3 text-base text-ink">Open tickets</h3><ul className="space-y-4">
                    {tickets.filter((t) => t.status === "open").map((t) => (
                      <TicketCard
                        key={t.id}
                        ticket={t}
                        ownerRole={o.role}
                        slaHours={o.slaHours}
                        clockOffsetMs={clockOffset}
                        sources={t.sourceIds.map((id) => registry.sources.find((s) => s.id === id)!).filter(Boolean)}
                        persona={persona}
                      />
                    ))}
                    </ul></div>}
                    {tickets.some((t) => t.status === "resolved") && <div><h3 className="font-heading mb-3 text-base text-ink">Resolved tickets</h3><ul className="space-y-4">
                    {tickets.filter((t) => t.status === "resolved").map((t) => (
                      <TicketCard
                        key={t.id}
                        ticket={t}
                        ownerRole={o.role}
                        slaHours={o.slaHours}
                        clockOffsetMs={clockOffset}
                        sources={t.sourceIds.map((id) => registry.sources.find((s) => s.id === id)!).filter(Boolean)}
                        persona={persona}
                      />
                    ))}
                    </ul></div>}
                  </div>
                )}
              </section>
            );
          })}
          <p className="text-sm text-muted">
            Nothing waiting for:{" "}
            {registry.owners
              .filter((o) => !state.tickets.some((t) => t.ownerId === o.id))
              .map((o) => o.role)
              .join(" · ")}
          </p>
        </div>
      )}

      {/* Monitoring alerts section (R6.10) */}
      <section className="mt-10" aria-labelledby="monitoring-alerts-heading">
        <div className="mb-4 flex flex-wrap items-baseline gap-2 border-b border-line pb-2">
          <h2 id="monitoring-alerts-heading" className="font-heading text-lg text-ink">
            Monitoring alerts
          </h2>
          <span className="text-xs text-muted">
            Automated alerts raised when approved emails drift against current sources, approach valid-until expiration, or rely on stale records.
          </span>
          <span className="flex-1" />
          <Badge tone={openAlertsCount > 0 ? "clarify" : "neutral"}>
            {openAlertsCount} open · {alerts.length - openAlertsCount} acknowledged
          </Badge>
        </div>

        {alerts.length === 0 ? (
          <p className="text-sm text-muted">
            No monitoring alerts recorded. All monitored emails are within their valid windows and current against the authority registry.
          </p>
        ) : (
          <div className="space-y-6">
            {[...alertsByOwner.values()].map((group) => {
              const canAckGroup =
                persona.kind === "reviewer" ||
                persona.kind === "admin" ||
                (persona.kind === "owner" && Boolean(persona.ownerIds?.includes(group.ownerId)));
              const openInGroup = group.alerts.filter((a) => a.status === "open").length;

              return (
                <div key={group.ownerId} className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 border-b border-line/60 pb-2">
                    <h3 className="text-sm font-semibold text-ink">
                      {group.ownerRole}
                    </h3>
                    <span className="flex-1" />
                    {canAckGroup && <Badge tone="pass">You can acknowledge</Badge>}
                    <Badge tone={openInGroup > 0 ? "clarify" : "neutral"}>
                      {openInGroup} open
                    </Badge>
                  </div>
                  <ul className="space-y-3">
                    {group.alerts.map((a) => (
                      <li
                        key={a.id}
                        className={cn("border-b border-line py-3 text-xs space-y-2", a.status !== "open" && "text-muted")}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={a.kind === "expired" || a.kind === "drift" ? "escalate" : "clarify"}>
                              {a.kind}
                            </Badge>
                            <span className="font-semibold text-ink">{a.hotel}</span>
                            <span className="text-ink-soft">&ldquo;{a.subject}&rdquo;</span>
                            <span className="text-muted font-mono text-[11px]">({a.auditId})</span>
                          </div>
                          <div>
                            {a.status === "open" ? (
                              <AcknowledgeAlertButton alert={a} persona={persona} />
                            ) : (
                              <span className="text-pass font-medium">
                                ✓ Acknowledged by {a.acknowledgedBy?.label ?? "reviewer"}{" "}
                                {a.acknowledgedAt && `on ${new Date(a.acknowledgedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-ink-soft text-xs leading-relaxed">{a.detail}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {state.activity.length > 0 && (
        <section className="mt-10" aria-labelledby="activity-h">
          <h2 id="activity-h" className="mb-2 text-sm font-semibold text-ink">
            Activity log <span className="font-normal text-muted">· times on the demo clock</span>
          </h2>
          <ol className="divide-y divide-line rounded-xl border border-line bg-paper text-sm">
            {state.activity.slice(0, 25).map((a, i) => (
              <li key={i} className="flex flex-wrap gap-2 px-4 py-3 sm:flex-nowrap">
                <span className="w-full sm:w-40 shrink-0 text-xs text-muted">{new Date(a.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</span>
                <span className="text-ink-soft">{a.message}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted">
            Changes made for this demo are visible in the <Link className="text-accent underline" href="/sources">authority registry</Link>.
          </p>
        </section>
      )}
    </>
  );
}
