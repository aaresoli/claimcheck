import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { approvalStatus } from "@/lib/api/v1";
import { addDays } from "@/lib/dates";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import { checkEmail } from "@/lib/pipeline";
import { buildAuditRecord } from "@/lib/review/audit";
import { GENESIS, sealAudit } from "@/lib/review/chain";
import { driftReport } from "@/lib/review/drift";
import { textHash } from "@/lib/review/hash";
import { runMonitoring } from "@/lib/review/monitor";
import { sendStatus } from "@/lib/review/send-gate";
import { freshnessPolicy } from "@/lib/temporal/staleness";
import { sendWindowReport } from "@/lib/temporal/send-window";
import { emptyState, type AuditRecord, type MonitoringAlert } from "@/lib/runtime/types";
import { sendIntent } from "../helpers";

/** Its rate and links are kept current by a system, so the gate judges their age on the day it is asked. The label on /approved must never be greener than the pre-send API's answer. */
const s = scenarios.find((x) => x.id === "w-edit-after-check")!;
const planned = s.campaign.sendDate;

function approve(): AuditRecord {
  const { claims, verdicts, emailChecks } = checkEmail(s.draft, s.campaign, staticRegistry);
  const { window } = sendWindowReport(claims, s.campaign, staticRegistry);
  return sealAudit(
    buildAuditRecord({
      id: "AUD-send", reviewer: "Test reviewer", campaign: s.campaign, draft: s.draft, claims, verdicts, emailChecks,
      overrideJustification: null, reviewDurationMs: 1000, mode: "mock", registry: staticRegistry, validUntil: window!.end, textHash: textHash(s.draft),
    }),
    GENESIS,
  );
}

/** The registry with its system-kept records (rates, links) last verified on `date`. */
const verifiedOn = (date: string): Registry => ({
  ...staticRegistry,
  sources: staticRegistry.sources.map((x) => (freshnessPolicy(x)?.maintainedBy === "system" ? { ...x, lastVerified: date } : x)),
});
const audit = approve();
const status = (registry: Registry, today: string, { alerts = [] as MonitoringAlert[], chainOk = true } = {}) =>
  sendStatus(audit, { drift: driftReport(audit, registry), chainOk, registry, today, alerts });
const api = (registry: Registry, today: string, sendDate = planned) => approvalStatus(audit.textHash!, [audit], registry, sendIntent(s.campaign, sendDate), today)!;

describe("status of an approved email whose verdicts did not change", () => {
  it("is green only when the pre-send API would let it go", () => {
    const fresh = verifiedOn(planned);
    expect(api(fresh, planned).sendable).toBe(true);
    expect(status(fresh, planned)).toEqual({ label: "Still valid", tone: "pass", blockers: [] });
  });

  it("asks for a re-verify when the API refuses it for old records, with the API's own reasons", () => {
    const old = verifiedOn(addDays(planned, -60));
    const refused = api(old, planned);
    expect(refused).toMatchObject({ sendable: false, drift: { status: "current" } });
    const shown = status(old, planned);
    expect(shown).toMatchObject({ label: "Same verdicts · records need re-verifying before sending", tone: "clarify" });
    expect(shown.blockers.map((b) => b.text)).toEqual(refused.blockers);
  });

  it("says the planned date is past when nothing else is in the way", () => {
    const today = addDays(planned, 5);
    const fresh = verifiedOn(today);
    expect(api(fresh, today, today).sendable).toBe(true);
    expect(status(fresh, today)).toEqual({ label: "Same verdicts · planned send date is past", tone: "clarify", blockers: [] });
  });

  it("stays amber while a stale-record alert is open, and names old records before a past date", () => {
    const today = addDays(planned, 5);
    const old = verifiedOn(addDays(planned, -60));
    const { alerts } = runMonitoring({ ...emptyState(), audits: [audit] }, old, today);
    expect(alerts.some((a) => a.kind === "stale")).toBe(true);
    expect(status(old, today, { alerts }).label).toMatch(/records need re-verifying/);
    expect(status(verifiedOn(today), today, { alerts }).label).toBe("Same verdicts · stale-record alert still open");
    const closed = alerts.map((a) => ({ ...a, status: "acknowledged" as const }));
    expect(status(verifiedOn(today), today, { alerts: closed }).label).toBe("Same verdicts · planned send date is past");
  });

  it("is never green when the approval ran out or the audit trail is broken", () => {
    const fresh = verifiedOn(planned);
    expect(status(fresh, planned, { chainOk: false }).label).toBe("Same verdicts · record can’t be trusted");
    const late = addDays(driftReport(audit, fresh).sendWindow.window!.end, 1);
    expect(status(verifiedOn(late), late)).toMatchObject({ label: "Same verdicts · approval expired", tone: "clarify" });
  });
});
