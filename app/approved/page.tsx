import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ResetDemo } from "@/components/reset-demo";
import { EmptyState } from "@/components/empty-state";
import { BrandChip } from "@/components/badges";
import { VerdictChip } from "@/components/verdict";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { ReopenButton, RunMonitoringButton, TamperButton } from "@/components/approved/controls";
import { SeverityChip } from "@/components/approved/severity-chip";
import { formatDate } from "@/lib/dates";
import { REASON_LABEL } from "@/lib/domain/labels";
import { effectiveRegistry, readState } from "@/lib/runtime/store";
import { demoNow } from "@/lib/runtime/sla";
import { sendWindowLine } from "@/lib/review/audit";
import { verifyChain } from "@/lib/review/chain";
import { driftReport, type DriftReport, type DriftStatus } from "@/lib/review/drift";
import { cn } from "@/lib/cn";
import { currentPersona } from "@/lib/auth/session";
import { auditValidUntil, type MonitoringAlert } from "@/lib/runtime/types";

export const metadata: Metadata = { title: "Approved emails" };
export const dynamic = "force-dynamic";

const STATUS: Record<DriftStatus, { label: string; tone: "pass" | "escalate" | "accent"; icon: string }> = {
  current: { label: "Still valid", tone: "pass", icon: "✓" },
  drifted: { label: "Drifted · re-check before sending", tone: "escalate", icon: "!" },
  improved: { label: "Improved since approval", tone: "accent", icon: "↑" },
};

const BROKEN: Record<string, string> = {
  content_changed: "its content was changed after it was sealed (its SHA-256 no longer matches)",
  link_broken: "the link to the record before it is broken (a record was removed or reordered)",
  unsealed_in_chain: "an unsealed record sits inside the chain",
  signature_mismatch: "signature mismatch: record rewritten without the audit key",
};

function Stat({ label, value, note, tone }: { label: string; value: number | string; note: string; tone?: "escalate" | "pass" }) {
  return (
    <div className="rounded-xl border border-line bg-paper px-4 py-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={cn("mt-0.5 text-2xl font-semibold", tone === "escalate" ? "text-escalate" : tone === "pass" ? "text-pass" : "text-ink")}>{value}</p>
      <p className="text-[11px] text-muted">{note}</p>
    </div>
  );
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

export default async function ApprovedPage() {
  const persona = await currentPersona();
  const state = readState();
  const registry = effectiveRegistry(state);
  const today = new Date(demoNow(state)).toISOString().slice(0, 10);
  const rows = state.audits.map((audit) => ({ audit, drift: driftReport(audit, registry) }));
  const chain = verifyChain(state.audits);
  const count = (s: DriftStatus) => rows.filter((r) => r.drift.status === s).length;
  const overrides = Object.keys(state.overrides).length;
  const lastRun = state.monitorRuns?.[0];
  const openAlertsCount = (state.alerts ?? []).filter((a) => a.status === "open").length;

  return (
    <>
      <PageHeader
        eyebrow="Approved emails"
        title="Approval is a point in time. ClaimCheck keeps checking until the send date."
        description={
          <>
            Between approval and the planned send date, the registry keeps changing: a rate is revised, an offer is withdrawn, a publish window is cut short. Every
            approved email is re-verified here against the registry as it is now — the same deterministic verifier, on the exact approved text and campaign from its
            audit record — and any claim that no longer passes is flagged before anything goes out. ClaimCheck still never sends email.
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <RunMonitoringButton persona={persona} />
            <a className={buttonClass("secondary", "md")} href="/api/recall" download>
              Export recall list (CSV)
            </a>
            <ResetDemo size="md" />
          </div>
        }
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3 text-xs text-muted">
        <div>
          <span className="font-semibold text-ink">Last monitoring run:</span>{" "}
          {lastRun ? (
            <span>
              {new Date(lastRun.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} at{" "}
              {new Date(lastRun.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
              {" · "}{lastRun.emailsChecked} email(s) checked · {lastRun.newAlerts} new alert(s)
            </span>
          ) : (
            <span>None yet · click &ldquo;Run monitoring now&rdquo; to scan all approved emails</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span>Open monitoring alerts:</span>
          <Badge tone={openAlertsCount > 0 ? "clarify" : "pass"}>
            {openAlertsCount} open
          </Badge>
        </div>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Approved emails" value={rows.length} note={`${overrides} registry override(s) in effect`} />
        <Stat label="Still valid" value={count("current")} note="Same verdicts as at approval" tone={count("current") ? "pass" : undefined} />
        <Stat label="Drifted" value={count("drifted")} note="A claim no longer passes — re-check" tone={count("drifted") ? "escalate" : undefined} />
        <div className={cn("rounded-xl border bg-paper px-4 py-3", chain.ok ? "border-line" : "border-escalate-line")}>
          <p className="text-xs font-medium text-muted">Audit trail (HMAC-keyed)</p>
          <p className={cn("mt-0.5 text-sm font-semibold", chain.ok ? "text-pass" : "text-escalate")}>
            <span aria-hidden>{chain.ok ? "✓ " : "✗ "}</span>
            {chain.ok ? (chain.length ? "Chain intact (HMAC verified)" : "No sealed records yet") : "Chain broken"}
          </p>
          <p className="text-[11px] text-muted">
            {chain.length} sealed record(s){chain.legacy ? ` · ${chain.legacy} older unsealed` : ""}{chain.unkeyed ? ` · ${chain.unkeyed} unkeyed (written before keyed signing)` : ""}
            {chain.head ? (
              <>
                {" "}
                · head <code>{chain.head.slice(0, 10)}…</code>
              </>
            ) : null}
          </p>
          <p className="mt-1 text-[10px] text-muted">
            Verification is keyed (HMAC). In production the key would live in a key-management service, not on the same disk as the records.
          </p>
        </div>
      </div>

      {!chain.ok && chain.brokenAt && (
        <p className="mb-6 rounded-lg bg-escalate-soft px-4 py-3 text-sm text-escalate ring-1 ring-escalate-line" role="alert">
          <strong>Audit trail broken at {chain.brokenAt.id}:</strong> {BROKEN[chain.brokenAt.reason]}. Records after it can no longer be trusted to be unaltered. Reset
          demo restores a clean state.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState title="No approved emails yet" action={<ButtonLink href="/review">Start a review</ButtonLink>}>
          Approve an email in the review workspace (try “W holiday weekend — clean”). Then open a source it relies on in the{" "}
          <Link className="text-accent underline" href="/sources">
            authority registry
          </Link>{" "}
          — say, retire the offer — and come back: the approval is re-checked and the drift is flagged here.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {rows.map(({ audit, drift }) => (
            <ApprovedCard key={audit.id} audit={audit} drift={drift} today={today} alerts={state.alerts} />
          ))}
        </ul>
      )}

      <section className="mt-10 grid gap-4 lg:grid-cols-[2fr_1fr]" aria-labelledby="how-h">
        <div className="rounded-xl border border-line bg-paper p-5 text-sm leading-6 text-ink-soft">
          <h2 id="how-h" className="mb-2 text-sm font-semibold text-ink">
            How monitoring works
          </h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Each approval stores the exact text (with its SHA-256), the campaign, and every claim&apos;s verdict and sources — including the sources&apos; status and
              windows at that moment.
            </li>
            <li>
              Monitoring re-runs the rule-based pipeline on that text against the registry as it is now, and compares claim by claim: <em>worse</em> (needs a re-check
              before sending), <em>better</em> (an open question was answered), or unchanged. LLM-found claims are compared by text but not re-extracted.
            </li>
            <li>Saving a registry edit logs every approved email it affects, and the registry&apos;s source panel previews that impact before you save.</li>
            <li>
              Records are sealed into an HMAC-SHA-256 keyed hash chain: each one&apos;s SHA-256 covers its content and the previous record&apos;s hash, signed with the audit key so a later edit or whole-chain recomputation is detectable. In production the key would live in a KMS, paired with a write-once store.
            </li>
          </ul>
        </div>
        <div className="h-fit rounded-xl border border-dashed border-line-strong bg-paper p-5 text-sm">
          <p className="font-semibold text-ink">Demo: tamper with the record</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Edits the oldest sealed audit record in place — reviewer and text — the way someone with file access might, without re-sealing it. The chain check and the
            text hash both catch it.
          </p>
          <div className="mt-3">
            {!chain.ok ? (
              <p className="text-xs text-escalate">Done — the chain check above caught it. Reset demo to start clean.</p>
            ) : state.audits.some((a) => a.recordHash) ? (
              <TamperButton persona={persona} />
            ) : (
              <p className="text-xs text-muted">Approve an email first.</p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function ApprovedCard({
  audit,
  drift,
  today,
  alerts,
}: {
  audit: ReturnType<typeof readState>["audits"][number];
  drift: DriftReport;
  today: string;
  alerts?: MonitoringAlert[];
}) {
  const s = STATUS[drift.status];
  const worse = drift.claims.filter((c) => c.change === "worse");
  const better = drift.claims.filter((c) => c.change === "better");
  // The same words in the subject and the body drift together: show them once, with a count.
  const worseGroups = [...Map.groupBy(worse, (c) => `${c.text}|${c.before.result}|${c.after?.result}|${c.after?.reasonCode}`).values()];
  const passed = audit.campaign.sendDate < today;
  const windowNow = sendWindowLine(drift.sendWindow);
  const windowThen = audit.sendWindow ? sendWindowLine(audit.sendWindow) : null;
  const validUntil = auditValidUntil(audit);

  let validityText = "";
  let validityTone: "pass" | "clarify" | "escalate" = "pass";
  if (validUntil) {
    if (validUntil < today) {
      validityText = `Expired (${formatDate(validUntil)})`;
      validityTone = "escalate";
    } else {
      const days = daysBetween(today, validUntil);
      const daysStr = days === 0 ? "expires today" : `expires in ${days} day${days === 1 ? "" : "s"}`;
      validityText = `Valid until ${formatDate(validUntil)} (${daysStr})`;
      validityTone = days <= 3 ? "clarify" : "pass";
    }
  }

  const openAlerts = (alerts ?? []).filter((a) => a.auditId === audit.id && a.status === "open");

  return (
    <li className={cn("rounded-xl border bg-paper shadow-sm", drift.status === "drifted" ? "border-escalate-line" : "border-line")}>
      <div className="flex flex-wrap items-start gap-3 px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={s.tone}>
              <span aria-hidden>{s.icon}</span> {s.label}
            </Badge>
            {validityText && (
              <Badge tone={validityTone}>
                {validityText}
              </Badge>
            )}
            <BrandChip brandId={audit.campaign.brandId} short />
            <span className="text-xs text-muted">{audit.propertyName}</span>
          </div>
          <p className="mt-1.5 text-base font-semibold text-ink">{audit.draft.subject}</p>
          <p className="mt-0.5 text-xs text-muted">
            Planned send <span className="font-medium text-ink-soft">{formatDate(audit.campaign.sendDate)}</span>
            {validUntil && (
              <> · Valid until <span className="font-medium text-ink-soft">{formatDate(validUntil)}</span> {validUntil < today ? "(expired)" : `(${daysBetween(today, validUntil) === 0 ? "expires today" : `expires in ${daysBetween(today, validUntil)} day${daysBetween(today, validUntil) === 1 ? "" : "s"}`})`}</>
            )}
            {passed && " (before today on the demo clock — still checked; ClaimCheck can't know whether it was sent)"} · approved{" "}
            {formatDate(audit.approvedAt.slice(0, 10))} by {audit.reviewer} · {audit.summary.pass} pass / {audit.summary.clarify} clarify / {audit.summary.escalate} escalate at
            approval{audit.overrideJustification ? " (with override)" : ""} · {audit.id}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ReopenButton campaign={audit.campaign} draft={audit.draft} reviewer={audit.reviewer} label={drift.status === "drifted" ? "Re-check in review" : "Re-open in review"} />
          <a className={buttonClass("secondary", "sm")} href={`/api/audit/${audit.id}?format=print`} target="_blank" rel="noreferrer">
            Audit record ↗
          </a>
        </div>
      </div>

      <div className="space-y-3 border-t border-line px-5 py-4 text-sm">
        {openAlerts.length > 0 && (
          <div className="rounded-lg bg-clarify-soft/70 p-3 ring-1 ring-clarify-line space-y-2">
            <p className="font-semibold text-xs text-ink flex items-center justify-between">
              <span>Open monitoring alert{openAlerts.length > 1 ? "s" : ""} ({openAlerts.length})</span>
            </p>
            <ul className="space-y-1.5">
              {openAlerts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-baseline gap-2 text-xs">
                  <Badge tone={a.kind === "expired" || a.kind === "drift" ? "escalate" : "clarify"}>
                    {a.kind}
                  </Badge>
                  <span className="text-ink-soft font-medium">{a.detail}</span>
                  <span className="text-[11px] text-muted">
                    · Owner: {a.owners.map((o) => o.role).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!drift.textIntact && (
          <p className="rounded-md bg-escalate-soft px-3 py-2 text-escalate ring-1 ring-escalate-line">
            <strong>The stored text no longer matches its approved SHA-256.</strong> This record was edited after approval; the approval does not cover this text.
          </p>
        )}
        {worse.length > 0 && (
          <div className="rounded-lg bg-escalate-soft/60 p-3 ring-1 ring-escalate-line">
            <p className="font-medium text-ink">
              {worse.length} claim(s) passed at approval and no longer do{drift.newlyFailingEmailChecks.length ? `, and ${drift.newlyFailingEmailChecks.length} required element(s) now fail` : ""}:
            </p>
            <ul className="mt-2 space-y-1.5">
              {worseGroups.map(([c, ...rest], i) => (
                <li key={i} className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-medium text-ink">
                    “{c.text}”{rest.length > 0 && <span className="font-normal text-muted"> ×{rest.length + 1}</span>}
                  </span>
                  <VerdictChip verdict={c.before.result} size="sm" /> →
                  {c.after ? <VerdictChip verdict={c.after.result} size="sm" /> : <span className="text-muted">not extracted</span>}
                  <span className="text-ink-soft">{c.after ? REASON_LABEL[c.after.reasonCode] : ""}</span>
                  {c.severity && <SeverityChip severity={c.severity} />}
                </li>
              ))}
            </ul>
          </div>
        )}
        {better.length > 0 && (
          <p className="text-xs text-ink-soft">
            <span className="font-medium text-ink">Answered since approval:</span>{" "}
            {better.map((c) => `“${c.text}” ${c.before.result} → ${c.after?.result}`).join(" · ")}
          </p>
        )}
        {drift.sources.length > 0 && (
          <div className="text-xs">
            <p className="font-medium text-ink">What changed in the registry</p>
            <ul className="mt-1 space-y-0.5 text-ink-soft">
              {drift.sources.map((x) => (
                <li key={x.id}>
                  <Link href={`/sources?source=${encodeURIComponent(x.id)}`} className="text-accent underline">
                    {x.title}
                  </Link>{" "}
                  <span className="text-muted">({x.id})</span>: {x.changes.join("; ")}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-ink-soft">
          <span className="font-medium text-ink">Send window now:</span> {windowNow}
          {windowThen && windowThen !== windowNow && <span className="text-muted"> · at approval: {windowThen}</span>}
        </p>
        {drift.newClaims.length > 0 && (
          <p className="text-xs text-clarify">
            {drift.textIntact ? "Found now but not at approval (a pipeline change)" : "Claims in the edited text"}: {drift.newClaims.map((c) => `“${c.text}” ${c.result}`).join(", ")}
          </p>
        )}
        <details className="text-xs">
          <summary className="cursor-pointer text-accent hover:underline">Every claim: at approval → now</summary>
          <table className="mt-2 w-full text-left">
            <thead className="text-[11px] text-muted">
              <tr>
                <th className="py-1 pr-3 font-medium">Claim</th>
                <th className="py-1 pr-3 font-medium">At approval</th>
                <th className="py-1 font-medium">Now</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {drift.claims.map((c, i) => (
                <tr key={i} className={cn("align-top", c.change === "worse" && "bg-escalate-soft/40")}>
                  <td className="py-1 pr-3 text-ink">
                    “{c.text}” <span className="text-muted">({c.part})</span>
                  </td>
                  <td className="py-1 pr-3">
                    <VerdictChip verdict={c.before.result} size="sm" /> <span className="text-muted">{REASON_LABEL[c.before.reasonCode]}</span>
                  </td>
                  <td className="py-1">
                    {c.after ? (
                      <>
                        <VerdictChip verdict={c.after.result} size="sm" /> <span className="text-muted">{REASON_LABEL[c.after.reasonCode]}</span>
                      </>
                    ) : (
                      <span className="text-muted">not extracted</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </li>
  );
}
