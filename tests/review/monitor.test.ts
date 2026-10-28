import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Source } from "@/lib/domain/schemas";
import { checkEmail } from "@/lib/pipeline";
import { buildAuditRecord } from "@/lib/review/audit";
import { canonicalJson, GENESIS, sealAudit, verifyChain } from "@/lib/review/chain";
import { driftReport, impactOf } from "@/lib/review/drift";
import { textHash } from "@/lib/review/hash";
import type { AuditRecord } from "@/lib/runtime/types";

const byId = (id: string) => scenarios.find((s) => s.id === id)!;

function approve(id: string, registry: Registry = staticRegistry, overrideJustification: string | null = null): AuditRecord {
  const s = byId(id);
  const { claims, verdicts, emailChecks } = checkEmail(s.draft, s.campaign, registry);
  return buildAuditRecord({
    id: `AUD-${id}`,
    reviewer: "Test reviewer",
    campaign: s.campaign,
    draft: s.draft,
    claims,
    verdicts,
    emailChecks,
    overrideJustification,
    reviewDurationMs: 1000,
    mode: "mock",
    registry,
    textHash: textHash(s.draft),
  });
}

/** The static registry with one source edited (what a runtime override does). */
function withSource(id: string, edit: (s: Source) => Source): Registry {
  return { ...staticRegistry, sources: staticRegistry.sources.map((s) => (s.id === id ? edit(s) : s)) };
}

const HOLIDAY_OFFER = "SRC-OFF-WRV-HOLIDAY";

describe("audit chain (tamper evidence)", () => {
  it("canonical JSON sorts keys at every level and drops undefined", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { y: 1, x: 2 }], c: undefined } })).toBe('{"a":{"d":[2,{"x":2,"y":1}]},"b":1}');
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
  });

  function chainOf(ids: string[]): AuditRecord[] {
    const out: AuditRecord[] = []; // newest first, as stored
    for (const id of ids) out.unshift(sealAudit(approve(id), out[0]?.recordHash ?? GENESIS));
    return out;
  }

  it("sealed records verify, and the head is the newest record's hash", () => {
    const chain = chainOf(["w-holiday-clean", "cy-airport-park-fly", "w-edit-after-check"]);
    const check = verifyChain(chain);
    expect(check).toMatchObject({ ok: true, length: 3, legacy: 0, head: chain[0].recordHash });
    expect(chain.at(-1)!.prevHash).toBe(GENESIS);
  });

  it("editing any past record is detected at that record", () => {
    const chain = chainOf(["w-holiday-clean", "cy-airport-park-fly", "w-edit-after-check"]);
    const tampered = chain.map((a, i) => (i === 1 ? { ...a, reviewer: "Someone else" } : a));
    expect(verifyChain(tampered)).toMatchObject({ ok: false, brokenAt: { id: chain[1].id, reason: "content_changed" } });
    const textEdited = chain.map((a, i) => (i === 2 ? { ...a, draft: { ...a.draft, body: `${a.draft.body} Free valet!` } } : a));
    expect(verifyChain(textEdited).brokenAt?.id).toBe(chain[2].id);
  });

  it("deleting or reordering records breaks the link after the gap", () => {
    const chain = chainOf(["w-holiday-clean", "cy-airport-park-fly", "w-edit-after-check"]);
    expect(verifyChain([chain[0], chain[2]])).toMatchObject({ ok: false, brokenAt: { id: chain[0].id, reason: "link_broken" } });
    expect(verifyChain([chain[1], chain[0], chain[2]]).ok).toBe(false);
  });

  it("records written before sealing existed are counted as legacy, not as a break", () => {
    const legacy = approve("w-green-claims");
    const sealed = sealAudit(approve("w-holiday-clean"), GENESIS);
    expect(verifyChain([sealed, legacy])).toMatchObject({ ok: true, length: 1, legacy: 1 });
    expect(verifyChain([legacy, sealed])).toMatchObject({ ok: false, brokenAt: { reason: "unsealed_in_chain" } });
  });
});

describe("post-approval drift monitoring", () => {
  it("an approved email checked against an unchanged registry is current, with its text intact", () => {
    const audit = approve("w-holiday-clean");
    const d = driftReport(audit, staticRegistry);
    expect(d).toMatchObject({ status: "current", worse: 0, better: 0, textIntact: true, newClaims: [], sources: [] });
    expect(d.claims.every((c) => c.change === "same")).toBe(true);
    expect(d.sendWindow.window).not.toBeNull();
  });

  it("retiring a source the approval relied on drifts the email: its claims get worse, and the source change is described", () => {
    const audit = approve("w-holiday-clean");
    const d = driftReport(audit, withSource(HOLIDAY_OFFER, (s) => ({ ...s, status: "retired" })));
    expect(d.status).toBe("drifted");
    expect(d.worse).toBeGreaterThan(0);
    const worse = d.claims.filter((c) => c.change === "worse");
    expect(worse.some((c) => c.text === "Holiday Weekend Takeover")).toBe(true);
    for (const c of worse) expect(c.after?.result).not.toBe("PASS");
    expect(d.sources.find((s) => s.id === HOLIDAY_OFFER)).toMatchObject({ status: { before: "approved", after: "retired" }, changes: ["status approved → retired"] });
  });

  it("cutting a publish window short of the planned send date drifts it as expired", () => {
    const audit = approve("w-holiday-clean");
    const d = driftReport(audit, withSource(HOLIDAY_OFFER, (s) => ({ ...s, publishWindow: { start: s.publishWindow.start, end: "2026-11-05" } })));
    expect(d.status).toBe("drifted");
    expect(d.claims.filter((c) => c.change === "worse").every((c) => c.after?.reasonCode === "EXPIRED")).toBe(true);
    expect(d.sources[0].changes[0]).toMatch(/^publish window Nov 1 – Dec 31, 2026 → Nov 1 – Nov 5, 2026$/);
  });

  it("an email approved over a CLARIFY improves once the owner approves the missing source", () => {
    const audit = approve("cy-december-rates", staticRegistry, "December rate confirmed by phone with the owner's revenue manager.");
    expect(audit.summary.clarify).toBeGreaterThan(0);
    const approvedRate = withSource("SRC-RATE-CYR-KING-2612", (s) => ({ ...s, status: "approved" }));
    const d = driftReport(audit, approvedRate);
    expect(d.status).toBe("improved");
    expect(d.better).toBe(audit.summary.clarify);
  });

  it("an edit to the stored text is caught by the approval hash", () => {
    const audit = approve("w-holiday-clean");
    const d = driftReport({ ...audit, draft: { ...audit.draft, body: audit.draft.body.replace("20% off", "30% off") } }, staticRegistry);
    expect(d.textIntact).toBe(false);
    expect(d.status).toBe("drifted");
  });

  it("impact analysis lists only the approved emails a registry change would affect", () => {
    const audits = [approve("w-holiday-clean"), approve("cy-airport-park-fly")];
    const impact = impactOf(audits, staticRegistry, withSource(HOLIDAY_OFFER, (s) => ({ ...s, status: "retired" })));
    expect(impact.map((x) => x.auditId)).toEqual(["AUD-w-holiday-clean"]);
    expect(impact[0].worse).toBeGreaterThan(0);
    expect(impactOf(audits, staticRegistry, staticRegistry)).toEqual([]);
  });
});
