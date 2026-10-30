import { z } from "zod";
import { API_VERSION, ApiError, ApprovalStatus, CheckRequest, CheckResponse, ScopeRequest, ScopeResponse } from "./v1";

/**
 * OpenAPI 3.1 description of the v1 API, generated from the same Zod schemas that validate requests and type responses,
 * so the document can't drift from the implementation (JSON Schema 2020-12 is OpenAPI 3.1's schema dialect).
 */

function schema(s: z.ZodType, io: "input" | "output") {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(s, { target: "draft-2020-12", io }) as Record<string, unknown>;
  return rest;
}

function campaignRequestSchema(s: z.ZodType) {
  const result = schema(s, "input") as { properties: { campaign: { properties: { audienceSegment: { description?: string } } } } };
  result.properties.campaign.properties.audienceSegment.description =
    "Optional recipient segment. kind is all_guests, members, or min_tier; minTier is required exactly when kind is min_tier and must be omitted otherwise. minTier is Silver, Gold, Platinum, Titanium, or Ambassador. Omitting audienceSegment skips the audience_eligibility check (backward compatible).";
  return result;
}

const json = (ref: string) => ({ "application/json": { schema: { $ref: `#/components/schemas/${ref}` } } });
const error = (description: string) => ({ description, content: json("ApiError") });

export function openApiDocument(exampleRequest?: unknown) {
  return {
    openapi: "3.1.0",
    info: {
      title: "ClaimCheck API",
      version: API_VERSION,
      description:
        "Temporal authority checks for brand marketing emails (POC). Dry-run only: the API never writes state, never approves and never sends email. Approval is a human action in the ClaimCheck review workspace. Sample data — not Marriott data or systems. This demo has no authentication; production would require service credentials and rate limits.",
    },
    paths: {
      "/api/v1/check": {
        post: {
          operationId: "checkEmail",
          summary: "Check every claim in a promotional email",
          description:
            "Extracts every price, fee, offer, loyalty perk, hotel fact and link from the draft and verifies each against the authority registry for this hotel, region and the send, booking and stay dates. Returns one verdict per claim with its source and owner, the email-level checks, whether anything blocks approval, and the send window.",
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CheckRequest" }, ...(exampleRequest ? { example: exampleRequest } : {}) } } },
          responses: { "200": { description: "Verdicts", content: json("CheckResponse") }, "400": error("Invalid JSON, schema violation or unknown brand/hotel"), "413": error("Body too large") },
        },
      },
      "/api/v1/scope": {
        post: {
          operationId: "scopeCampaign",
          summary: "List the sources that apply to a campaign",
          description: "Step 2 of the review flow: approved, in-scope, in-date sources for this hotel, region and dates, plus this brand's excluded sources with the reasons.",
          requestBody: { required: true, content: json("ScopeRequest") },
          responses: { "200": { description: "Sources", content: json("ScopeResponse") }, "400": error("Invalid request") },
        },
      },
      "/api/v1/approvals/{textSha256}": {
        get: {
          operationId: "approvalStatus",
          summary: "Pre-send check: is this exact text approved, and does the approval still hold?",
          description:
            "Call right before sending, with the SHA-256 of JSON [subject, preheader, body] (returned by /api/v1/check as textSha256). Sendable only if a person approved this exact text, the stored text still matches, the audit chain verifies, no claim has drifted against the current registry, and (if given) sendDate is inside the send window.",
          parameters: [
            { name: "textSha256", in: "path", required: true, schema: { type: "string", pattern: "^[0-9a-f]{64}$" } },
            { name: "sendDate", in: "query", required: false, schema: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, description: "The date the platform intends to send on." },
          ],
          responses: { "200": { description: "Approval status", content: json("ApprovalStatus") }, "400": error("Malformed hash or date"), "404": error("No approval for this exact text") },
        },
      },
    },
    components: {
      schemas: {
        CheckRequest: campaignRequestSchema(CheckRequest),
        CheckResponse: schema(CheckResponse, "output"),
        ScopeRequest: campaignRequestSchema(ScopeRequest),
        ScopeResponse: schema(ScopeResponse, "output"),
        ApprovalStatus: schema(ApprovalStatus, "output"),
        ApiError: schema(ApiError, "output"),
      },
    },
  };
}
