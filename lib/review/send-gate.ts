import { getOwner, type Registry } from "@/lib/domain/registry";
import { plural } from "@/lib/format";
import { auditValidUntil, type AuditRecord, type MonitoringAlert } from "@/lib/runtime/types";
import { freshnessPolicy, isStaleOn } from "@/lib/temporal/staleness";
import type { DriftReport } from "./drift";

/**
 * The send gate: why an approved email can't go out on a given day. The pre-send API (approvalStatus in lib/api/v1.ts)
 * and the Approved page both ask it, so the page can't call an email fine that the API would refuse.
 */

export interface SendBlocker {
  kind: "expired" | "drifted" | "text" | "chain" | "window" | "stale";
  /** Plain language, as the API returns it. */
  text: string;
}

/**
 * Records behind the approved text's passing claims that are too old to rely on (E12): records a person re-attests, as
 * of the send date; records a system keeps current (rate feed, link checker), as of `today` — the day the gate is asked.
 * The passing claims are the approved claim set re-verified now (lib/review/drift.ts), including LLM-found claims.
 */
function staleBlockers(passingSourceIds: string[], registry: Registry, sendDate: string, today: string | undefined): string[] {
  const ids = new Set(passingSourceIds);
  const out: string[] = [];
  for (const s of registry.sources.filter((x) => ids.has(x.id))) {
    const policy = freshnessPolicy(s);
    const asOf = policy?.maintainedBy === "system" ? today : sendDate;
    if (!policy || !asOf || !isStaleOn(s, asOf)) continue;
    const when = policy.maintainedBy === "system" ? "today" : `on ${asOf}`;
    out.push(`"${s.title}" was last verified on ${s.lastVerified} and must be re-verified every ${plural(policy.maxAgeDays ?? 0, "day")}, so it is too old to rely on ${when}. Ask ${getOwner(s.ownerId, registry).role} to re-verify it before sending.`);
  }
  return out;
}

export function sendBlockers(
  audit: AuditRecord,
  { drift, chainOk, registry, sendDate, today }: { drift: DriftReport; chainOk: boolean; registry: Registry; sendDate: string; today?: string },
): SendBlocker[] {
  const w = drift.sendWindow.window;
  const inWindow = Boolean(w && w.start <= sendDate && sendDate <= w.end);
  const validUntil = auditValidUntil(audit);
  const isExpired = Boolean(validUntil && ((today && today > validUntil) || sendDate > validUntil));
  const out: SendBlocker[] = [];
  if (isExpired) out.push({ kind: "expired", text: `Approval expired on ${validUntil}: re-check and re-approve.` });
  if (drift.status === "drifted") out.push({ kind: "drifted", text: `${plural(drift.worse, "claim")} no longer ${drift.worse === 1 ? "passes" : "pass"} against the current registry — re-check and re-approve.` });
  if (!drift.textIntact) out.push({ kind: "text", text: "The stored text no longer matches the approved SHA-256." });
  if (!chainOk) out.push({ kind: "chain", text: "The audit trail does not verify, so this record can't be trusted." });
  if (!inWindow) out.push({ kind: "window", text: `${sendDate} is outside the email's send window (${w ? `${w.start} to ${w.end}` : "no workable send date around the planned one"}).` });
  for (const text of staleBlockers(drift.passingSourceIds, registry, sendDate, today)) out.push({ kind: "stale", text });
  return out;
}

export interface SendStatus {
  label: string;
  tone: "pass" | "clarify";
  /** What the send gate says for the planned send date, or for today when that date is past. */
  blockers: SendBlocker[];
}

/**
 * How the Approved page labels an email whose verdicts are the same as at approval. Green only when the gate would let
 * it go on its planned send date. When that date is past, the gate is asked about today, as monitoring does, and the
 * label is never green: someone has to pick a new date. Records that need work are named first.
 */
export function sendStatus(
  audit: AuditRecord,
  { drift, chainOk, registry, today, alerts }: { drift: DriftReport; chainOk: boolean; registry: Registry; today: string; alerts: MonitoringAlert[] },
): SendStatus {
  const planned = audit.campaign.sendDate;
  const past = planned < today;
  const blockers = sendBlockers(audit, { drift, chainOk, registry, sendDate: past ? today : planned, today });
  const has = (kind: SendBlocker["kind"]) => blockers.some((b) => b.kind === kind);
  const amber = (reason: string): SendStatus => ({ label: `Same verdicts · ${reason}`, tone: "clarify", blockers });
  if (has("text") || has("chain")) return amber("record can’t be trusted");
  if (has("expired")) return amber("approval expired");
  if (has("stale")) return amber("records need re-verifying before sending");
  // The records are fresh again, but nobody has closed the alert yet.
  if (alerts.some((a) => a.auditId === audit.id && a.kind === "stale" && a.status === "open")) return amber("stale-record alert still open");
  if (past) return amber(has("window") ? "planned send date is past, and today is outside the send window" : "planned send date is past");
  if (has("window")) return amber("outside its send window");
  return { label: "Still valid", tone: "pass", blockers };
}
