import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import { checkEmail } from "@/lib/pipeline";
import { apiCheck, apiScope, approvalStatus, ApprovalStatus, CheckRequest, CheckResponse, ScopeResponse, unknownReferences } from "@/lib/api/v1";
import { openApiDocument } from "@/lib/api/openapi";
import { buildAuditRecord } from "@/lib/review/audit";
import { GENESIS, sealAudit } from "@/lib/review/chain";
import { textHash } from "@/lib/review/hash";
import { selectSources } from "@/lib/scope/assess";
import { POST as checkRoute } from "@/app/api/v1/check/route";
import { GET as approvalsRoute } from "@/app/api/v1/approvals/[hash]/route";
import { GET as openapiRoute } from "@/app/api/v1/openapi/route";

const byId = (id: string) => scenarios.find((s) => s.id === id)!;
const req = (id: string) => CheckRequest.parse({ campaign: byId(id).campaign, draft: byId(id).draft });

function approved(id: string, registry: Registry = staticRegistry) {
  const s = byId(id);
  const { claims, verdicts, emailChecks } = checkEmail(s.draft, s.campaign, registry);
  const audit = buildAuditRecord({ id: `AUD-${id}`, reviewer: "Reviewer", campaign: s.campaign, draft: s.draft, claims, verdicts, emailChecks, overrideJustification: null, reviewDurationMs: 1, mode: "mock", registry, textHash: textHash(s.draft) });
  return sealAudit(audit, GENESIS);
}

describe("integration API v1 (pure functions)", () => {
  it("returns schema-valid responses with exactly the review workspace's verdicts, for every demo scenario", () => {
    for (const s of scenarios) {
      const res = apiCheck(req(s.id), staticRegistry);
      expect(() => CheckResponse.parse(res), s.id).not.toThrow();
      const direct = checkEmail(s.draft, s.campaign, staticRegistry);
      expect(res.claims.map((c) => [c.text, c.verdict, c.reason]), s.id).toEqual(direct.claims.map((c, i) => [c.text, direct.verdicts[i].result, direct.verdicts[i].reasonCode]));
      expect(res.summary.pass + res.summary.clarify + res.summary.escalate).toBe(res.summary.claims);
      const blocked = direct.verdicts.some((v) => v.result !== "PASS") || direct.emailChecks.some((c) => c.status === "fail");
      expect(res.summary.approvable).toBe(!blocked);
      expect(res.textSha256).toBe(textHash(s.draft));
    }
  });

  it("includes the send window, so a pre-send hook can say when the email would work", () => {
    const res = apiCheck(req("w-black-friday-early"), staticRegistry);
    expect(res.summary.approvable).toBe(false);
    expect(res.sendWindow?.window).toBeNull();
    expect(res.sendWindow?.nearest).toEqual({ start: "2026-11-27", end: "2026-12-01" });
    expect(apiCheck(CheckRequest.parse({ ...req("w-holiday-clean"), options: { sendWindow: false } }), staticRegistry).sendWindow).toBeUndefined();
    expect(apiCheck(req("w-holiday-clean"), staticRegistry).summary.approvable).toBe(true);
  });

  it("scope lists the valid sources and this brand's excluded ones with reasons", () => {
    const c = byId("cy-december-rates").campaign;
    const res = apiScope(c, staticRegistry);
    expect(() => ScopeResponse.parse(res)).not.toThrow();
    expect(res.included.map((x) => x.id).sort()).toEqual(selectSources(c, staticRegistry.sources).included.map((x) => x.source.id).sort());
    expect(res.excluded.every((x) => x.reasons.length > 0)).toBe(true);
    expect(res.excluded.some((x) => x.id === "SRC-RATE-CYR-KING-2612" && x.reasons.includes("draft"))).toBe(true);
  });

  it("rejects campaigns that name an unknown brand or a hotel of another brand", () => {
    const c = byId("w-holiday-clean").campaign;
    expect(unknownReferences(c, staticRegistry)).toBeNull();
    expect(unknownReferences({ ...c, propertyId: "nowhere" }, staticRegistry)?.issues?.[0].path).toBe("campaign.propertyId");
    const otherBrandsHotel = staticRegistry.properties.find((p) => p.brandId !== c.brandId)!.id;
    expect(unknownReferences({ ...c, propertyId: otherBrandsHotel }, staticRegistry)?.error).toBe("unknown_reference");
  });

  it("the pre-send check: sendable when approved and unchanged; blocked after drift or outside the send window", () => {
    const audit = approved("w-holiday-clean");
    const ok = approvalStatus(audit.textHash!, [audit], staticRegistry)!;
    expect(() => ApprovalStatus.parse(ok)).not.toThrow();
    expect(ok).toMatchObject({ sendable: true, auditId: audit.id, blockers: [], textIntact: true, auditChainIntact: true });
    expect(approvalStatus(audit.textHash!, [audit], staticRegistry, "2026-12-01")?.sendable).toBe(true);
    expect(approvalStatus(audit.textHash!, [audit], staticRegistry, "2026-10-20")?.blockers[0]).toMatch(/outside the email's send window/);

    const retired = { ...staticRegistry, sources: staticRegistry.sources.map((s) => (s.id === "SRC-OFF-WRV-HOLIDAY" ? { ...s, status: "retired" as const } : s)) };
    const drifted = approvalStatus(audit.textHash!, [audit], retired)!;
    expect(drifted.sendable).toBe(false);
    expect(drifted.drift.status).toBe("drifted");
    expect(drifted.blockers[0]).toMatch(/no longer pass/);

    const tampered = { ...audit, reviewer: "Someone else" };
    expect(approvalStatus(audit.textHash!, [tampered], staticRegistry)?.auditChainIntact).toBe(false);
    expect(approvalStatus("0".repeat(64), [audit], staticRegistry)).toBeNull();
  });

  it("the OpenAPI document is generated from the same schemas and names every route", () => {
    const doc = openApiDocument();
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toEqual(["/api/v1/check", "/api/v1/scope", "/api/v1/approvals/{textSha256}"]);
    const schemas = doc.components.schemas as Record<string, { properties?: Record<string, unknown> }>;
    expect(Object.keys(schemas.CheckRequest.properties ?? {})).toEqual(expect.arrayContaining(["campaign", "draft", "options"]));
    expect(Object.keys(schemas.CheckResponse.properties ?? {})).toEqual(expect.arrayContaining(["summary", "claims", "emailChecks", "sendWindow", "textSha256"]));
    for (const name of ["CheckRequest", "ScopeRequest"] as const) {
      const campaign = (schemas[name].properties?.campaign as { properties: Record<string, { description?: string; properties?: Record<string, { enum?: string[] }> }> });
      const segment = campaign.properties.audienceSegment;
      expect(segment.properties?.kind.enum).toEqual(["all_guests", "members", "min_tier"]);
      expect(segment.properties?.minTier.enum).toEqual(["Silver", "Gold", "Platinum", "Titanium", "Ambassador"]);
      expect(segment.description).toMatch(/required exactly when kind is min_tier/);
      expect(segment.description).toMatch(/Omitting audienceSegment skips the audience_eligibility check/);
    }
    const claims = schemas.CheckResponse.properties?.claims as { items: { properties: { reason: { enum: string[] } } } };
    expect(claims.items.properties.reason.enum).toContain("AUDIENCE_NOT_ELIGIBLE");
  });
});

describe("integration API v1 (routes)", () => {
  const post = (body: string) => checkRoute(new Request("http://test/api/v1/check", { method: "POST", body, headers: { "content-type": "application/json" } }));

  const audienceRequest = (audienceSegment?: unknown) => {
    const campaign = { ...byId("w-upgrade-wrong-audience").campaign };
    if (audienceSegment === undefined) delete (campaign as { audienceSegment?: unknown }).audienceSegment;
    else (campaign as { audienceSegment?: unknown }).audienceSegment = audienceSegment;
    return {
      campaign,
      draft: byId("w-upgrade-wrong-audience").draft,
    };
  };

  it("checks both member perks against the declared recipient segment", async () => {
    for (const [segment, verdict, reason] of [
      [{ kind: "members" }, "ESCALATE", "AUDIENCE_NOT_ELIGIBLE"],
      [{ kind: "min_tier", minTier: "Gold" }, "PASS", "VERIFIED"],
    ] as const) {
      const response = await post(JSON.stringify(audienceRequest(segment)));
      expect(response.status).toBe(200);
      const body = CheckResponse.parse(await response.json());
      const perks = body.claims.filter((claim) => ["room upgrade", "late checkout"].includes(claim.text));
      expect(perks).toHaveLength(2);
      expect(perks.map(({ verdict: actual, reason: actualReason }) => [actual, actualReason])).toEqual([[verdict, reason], [verdict, reason]]);
      if (verdict === "ESCALATE") expect(perks.map((claim) => claim.owner.id)).toEqual(["own-loyalty", "own-loyalty"]);
    }
  });

  it("skips eligibility for a legacy campaign with no segment", async () => {
    const response = await post(JSON.stringify(audienceRequest()));
    expect(response.status).toBe(200);
    const body = CheckResponse.parse(await response.json());
    expect(body.claims.filter((claim) => ["room upgrade", "late checkout"].includes(claim.text))).toHaveLength(2);
    const direct = checkEmail(audienceRequest().draft, CheckRequest.parse(audienceRequest()).campaign, staticRegistry);
    const lateCheckout = direct.verdicts[direct.claims.findIndex((claim) => claim.text === "late checkout")];
    expect(lateCheckout.checks).toEqual(expect.arrayContaining([expect.objectContaining({ id: "audience_eligibility", status: "na" })]));
  });

  it("returns normal 400 validation errors for inconsistent audience segments", async () => {
    for (const segment of [{ kind: "min_tier" }, { kind: "members", minTier: "Gold" }]) {
      const response = await post(JSON.stringify(audienceRequest(segment)));
      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error).toBe("invalid_request");
      expect(body.issues).toEqual(expect.arrayContaining([expect.objectContaining({ path: "campaign.audienceSegment.minTier" })]));
    }
  });

  it("answers a valid request with a schema-valid response", async () => {
    const res = await post(JSON.stringify({ campaign: byId("w-holiday-clean").campaign, draft: byId("w-holiday-clean").draft }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(() => CheckResponse.parse(body)).not.toThrow();
  });

  it("returns 400 for invalid JSON, schema violations and unknown hotels, and 413 for oversized bodies", async () => {
    expect((await post("{not json")).status).toBe(400);
    const bad = await post(JSON.stringify({ campaign: { ...byId("w-holiday-clean").campaign, sendDate: "2026-13-45" }, draft: byId("w-holiday-clean").draft }));
    expect(bad.status).toBe(400);
    const body = await bad.json();
    expect(body.error).toBe("invalid_request");
    expect(body.issues.some((i: { path: string }) => i.path.startsWith("campaign.sendDate"))).toBe(true);
    const unknown = await post(JSON.stringify({ campaign: { ...byId("w-holiday-clean").campaign, propertyId: "nowhere" }, draft: byId("w-holiday-clean").draft }));
    expect([unknown.status, (await unknown.json()).error]).toEqual([400, "unknown_reference"]);
    expect((await post(JSON.stringify({ pad: "x".repeat(70 * 1024) }))).status).toBe(413);
  });

  it("the approvals route validates its inputs and returns 404 for text nobody approved", async () => {
    const get = (hash: string, q = "") => approvalsRoute(new Request(`http://test/api/v1/approvals/${hash}${q}`), { params: Promise.resolve({ hash }) });
    expect((await get("not-a-hash")).status).toBe(400);
    expect((await get("f".repeat(64), "?sendDate=tomorrow")).status).toBe(400);
    expect((await get("e".repeat(64))).status).toBe(404);
  });

  it("serves the OpenAPI document with a real request example", async () => {
    const doc = await openapiRoute().json();
    expect(doc.paths["/api/v1/check"].post.requestBody.content["application/json"].example.campaign).toBeDefined();
  });
});
