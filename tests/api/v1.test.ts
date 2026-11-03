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
import { sendIntent } from "../helpers";

const byId = (id: string) => scenarios.find((s) => s.id === id)!;
const req = (id: string) => CheckRequest.parse({ campaign: byId(id).campaign, draft: byId(id).draft });
/** Scenarios with a recipient segment: the API requires one (the edge scenarios without one are rejected). */
const withSegment = scenarios.filter((s) => s.campaign.audienceSegment);

function approved(id: string, registry: Registry = staticRegistry, campaign = byId(id).campaign, overrideJustification: string | null = null) {
  const s = byId(id);
  const { claims, verdicts, emailChecks } = checkEmail(s.draft, campaign, registry);
  const audit = buildAuditRecord({ id: `AUD-${id}`, reviewer: "Reviewer", campaign, draft: s.draft, claims, verdicts, emailChecks, overrideJustification, reviewDurationMs: 1, mode: "mock", registry, textHash: textHash(s.draft) });
  return sealAudit(audit, GENESIS);
}

describe("integration API v1 (pure functions)", () => {
  it("returns schema-valid responses with exactly the review workspace's verdicts, for every demo scenario with a segment", () => {
    expect(withSegment.length).toBeGreaterThanOrEqual(14);
    for (const s of withSegment) {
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

  it("rejects campaigns that name an unknown brand, a hotel of another brand, or a region that isn't the hotel's", () => {
    const c = byId("w-holiday-clean").campaign;
    expect(unknownReferences(c, staticRegistry)).toBeNull();
    expect(unknownReferences({ ...c, propertyId: "nowhere" }, staticRegistry)?.issues?.[0].path).toBe("campaign.propertyId");
    const otherBrandsHotel = staticRegistry.properties.find((p) => p.brandId !== c.brandId)!.id;
    expect(unknownReferences({ ...c, propertyId: otherBrandsHotel }, staticRegistry)?.error).toBe("unknown_reference");
    const eu = byId("eu-guarantee").campaign;
    expect(unknownReferences({ ...c, region: eu.region }, staticRegistry)?.issues?.[0].path).toBe("campaign.region");
    expect(unknownReferences({ ...eu, region: c.region }, staticRegistry)?.issues?.[0].path).toBe("campaign.region");
  });

  it("the pre-send check: sendable when approved and unchanged; blocked after drift or outside the send window", () => {
    const audit = approved("w-holiday-clean");
    const intent = sendIntent(audit.campaign);
    const ok = approvalStatus(audit.textHash!, [audit], staticRegistry, intent)!;
    expect(() => ApprovalStatus.parse(ok)).not.toThrow();
    expect(ok).toMatchObject({ sendable: true, auditId: audit.id, blockers: [], textIntact: true, auditChainIntact: true, campaignMatches: true, sendDate: audit.campaign.sendDate });
    expect(approvalStatus(audit.textHash!, [audit], staticRegistry, { ...intent, sendDate: "2026-12-01" })?.sendable).toBe(true);
    expect(approvalStatus(audit.textHash!, [audit], staticRegistry, { ...intent, sendDate: "2026-10-20" })?.blockers[0]).toMatch(/outside the email's send window/);

    const retired = { ...staticRegistry, sources: staticRegistry.sources.map((s) => (s.id === "SRC-OFF-WRV-HOLIDAY" ? { ...s, status: "retired" as const } : s)) };
    const drifted = approvalStatus(audit.textHash!, [audit], retired, intent)!;
    expect(drifted.sendable).toBe(false);
    expect(drifted.drift.status).toBe("drifted");
    expect(drifted.blockers[0]).toMatch(/no longer pass/);

    const tampered = { ...audit, reviewer: "Someone else" };
    expect(approvalStatus(audit.textHash!, [tampered], staticRegistry, intent)?.auditChainIntact).toBe(false);
    expect(approvalStatus("0".repeat(64), [audit], staticRegistry, intent)).toBeNull();
  });

  it("the pre-send check holds only for the hotel and segment the text was approved for (audit finding)", () => {
    // Copy approved for Gold Elite and above: its perks pass for that list, but escalate for general members.
    const gold = { ...byId("w-upgrade-wrong-audience").campaign, audienceSegment: { kind: "min_tier" as const, minTier: "Gold" as const } };
    expect(checkEmail(byId("w-upgrade-wrong-audience").draft, gold, staticRegistry).verdicts.every((v) => v.result === "PASS")).toBe(true);
    const audit = approved("w-upgrade-wrong-audience", staticRegistry, gold);
    const hash = audit.textHash!;
    expect(approvalStatus(hash, [audit], staticRegistry, sendIntent(gold))).toMatchObject({ sendable: true, campaignMatches: true });

    const members = approvalStatus(hash, [audit], staticRegistry, sendIntent({ ...gold, audienceSegment: { kind: "members" } }))!;
    expect(members).toMatchObject({ sendable: false, campaignMatches: false, approvedFor: { propertyId: gold.propertyId, audienceSegment: { kind: "min_tier", minTier: "Gold" } } });
    expect(members.blockers[0]).toMatch(/approved for .*Gold Elite and above.*not for .*members/);
    // A higher tier is still a different segment: approve the copy for the list it actually goes to.
    expect(approvalStatus(hash, [audit], staticRegistry, sendIntent({ ...gold, audienceSegment: { kind: "min_tier", minTier: "Platinum" } }))?.sendable).toBe(false);
    const otherHotel = staticRegistry.properties.find((p) => p.id !== gold.propertyId)!.id;
    expect(approvalStatus(hash, [audit], staticRegistry, { ...sendIntent(gold), propertyId: otherHotel })?.sendable).toBe(false);

    // With approvals for two segments, the one matching the request answers.
    const membersAudit = sealAudit({ ...approved("w-upgrade-wrong-audience", staticRegistry, { ...gold, audienceSegment: { kind: "members" } }, "Members list confirmed by loyalty team, ticket L-7"), id: "AUD-members" }, audit.recordHash!);
    expect(approvalStatus(hash, [membersAudit, audit], staticRegistry, sendIntent(gold))).toMatchObject({ auditId: audit.id, sendable: true });

    // An approval recorded without a segment never matches a request (which always names one).
    const unsegmented = { ...gold };
    delete (unsegmented as { audienceSegment?: unknown }).audienceSegment;
    const legacy = approved("w-upgrade-wrong-audience", staticRegistry, unsegmented);
    const legacyStatus = approvalStatus(hash, [legacy], staticRegistry, sendIntent(gold))!;
    expect(legacyStatus.sendable).toBe(false);
    expect(legacyStatus.blockers[0]).toMatch(/no recipient segment/);
  });

  it("checks the day the email actually goes out, and blocks when no send date works (audit finding)", () => {
    const audit = approved("w-holiday-clean");
    const late = approvalStatus(audit.textHash!, [audit], staticRegistry, sendIntent(audit.campaign, "2027-02-01"))!;
    expect(late.sendable).toBe(false);
    expect(late.blockers.join(" ")).toMatch(/2027-02-01 is outside the email's send window/);
    expect(late.blockers.join(" ")).toMatch(/must be re-verified/);

    // An overridden approval with no workable send date: blocked on every date, including the planned one.
    const bf = byId("w-black-friday-early");
    const overridden = approved("w-black-friday-early", staticRegistry, bf.campaign, "Offer team confirmed by phone it publishes early");
    const status = approvalStatus(overridden.textHash!, [overridden], staticRegistry, sendIntent(bf.campaign))!;
    expect(status.sendWindow.window).toBeNull();
    expect(status).toMatchObject({ sendable: false, override: true });
    expect(status.blockers.join(" ")).toMatch(/no workable send date/);
  });

  it("the OpenAPI document is generated from the same schemas and names every route", () => {
    const doc = openApiDocument();
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toEqual(["/api/v1/check", "/api/v1/scope", "/api/v1/approvals/{textSha256}"]);
    const presend = doc.paths["/api/v1/approvals/{textSha256}"].get.parameters as Array<{ name: string; required: boolean }>;
    expect(presend.filter((p) => p.required).map((p) => p.name)).toEqual(["textSha256", "sendDate", "propertyId", "segment"]);
    const schemas = doc.components.schemas as Record<string, { properties?: Record<string, unknown> }>;
    expect(Object.keys(schemas.CheckRequest.properties ?? {})).toEqual(expect.arrayContaining(["campaign", "draft", "options"]));
    expect(Object.keys(schemas.CheckResponse.properties ?? {})).toEqual(expect.arrayContaining(["summary", "claims", "emailChecks", "sendWindow", "textSha256"]));
    for (const name of ["CheckRequest", "ScopeRequest"] as const) {
      const campaign = (schemas[name].properties?.campaign as { required: string[]; properties: Record<string, { description?: string; properties?: Record<string, { enum?: string[] }> }> });
      const segment = campaign.properties.audienceSegment;
      expect(segment.properties?.kind.enum).toEqual(["all_guests", "members", "min_tier"]);
      expect(segment.properties?.minTier.enum).toEqual(["Silver", "Gold", "Platinum", "Titanium", "Ambassador"]);
      expect(segment.description).toMatch(/required exactly when kind is min_tier/);
      // A check needs the segment (eligibility); source selection doesn't depend on it.
      expect(campaign.required.includes("audienceSegment"), name).toBe(name === "CheckRequest");
      expect(segment.description).toMatch(name === "CheckRequest" ? /^Required recipient segment/ : /^Optional recipient segment/);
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

  it("requires a recipient segment, so a limited perk can't pass for an unknown list (audit finding)", async () => {
    const response = await post(JSON.stringify(audienceRequest()));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe("invalid_request");
    expect(body.issues).toEqual(expect.arrayContaining([expect.objectContaining({ path: "campaign.audienceSegment" })]));
    // The edge scenario that shows the gap: without a segment the rules pass an Ambassador-only perk.
    const edge = byId("edge-ambassador-only");
    expect(edge.campaign.audienceSegment).toBeUndefined();
    expect((await post(JSON.stringify({ campaign: edge.campaign, draft: edge.draft }))).status).toBe(400);
  });

  it("rejects a campaign region that isn't the hotel's", async () => {
    const s = byId("w-holiday-clean");
    const res = await post(JSON.stringify({ campaign: { ...s.campaign, region: byId("eu-guarantee").campaign.region }, draft: s.draft }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("unknown_reference");
    expect(body.issues[0].path).toBe("campaign.region");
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

  it("the approvals route requires a real send date, the hotel and the segment, and returns 404 for text nobody approved", async () => {
    const get = (hash: string, q = "") => approvalsRoute(new Request(`http://test/api/v1/approvals/${hash}${q}`), { params: Promise.resolve({ hash }) });
    const hotel = byId("w-holiday-clean").campaign.propertyId;
    const ok = `propertyId=${hotel}&segment=members`;
    expect((await get("not-a-hash", `?sendDate=2026-11-27&${ok}`)).status).toBe(400);
    expect((await get("f".repeat(64), `?sendDate=tomorrow&${ok}`)).status).toBe(400);
    for (const q of [`?${ok}`, `?sendDate=2026-02-30&${ok}`, "?sendDate=2026-11-27&segment=members", `?sendDate=2026-11-27&propertyId=${hotel}`, `?sendDate=2026-11-27&propertyId=${hotel}&segment=min_tier`, `?sendDate=2026-11-27&propertyId=${hotel}&segment=everyone`]) {
      const res = await get("e".repeat(64), q);
      expect(res.status, q).toBe(400);
      expect((await res.json()).error, q).toBe("invalid_request");
    }
    const missingDate = await (await get("e".repeat(64), `?${ok}`)).json();
    expect(missingDate.issues).toEqual(expect.arrayContaining([expect.objectContaining({ path: "sendDate" })]));
    const missingTier = await (await get("e".repeat(64), `?sendDate=2026-11-27&propertyId=${hotel}&segment=min_tier`)).json();
    expect(missingTier.issues).toEqual(expect.arrayContaining([expect.objectContaining({ path: "minTier" })]));
    expect((await get("e".repeat(64), `?sendDate=2026-11-27&${ok}`)).status).toBe(404);
    expect((await get("e".repeat(64), `?sendDate=2026-11-27&propertyId=${hotel}&segment=min_tier&minTier=Gold`)).status).toBe(404);
  });

  it("serves the OpenAPI document with a real request example", async () => {
    const doc = await openapiRoute().json();
    expect(doc.paths["/api/v1/check"].post.requestBody.content["application/json"].example.campaign).toBeDefined();
  });
});
