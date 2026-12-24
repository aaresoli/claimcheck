import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { emailTooLong, MAX_BODY_CHARS } from "@/lib/domain/email-size";
import { staticRegistry } from "@/lib/domain/registry";
import { extractClaims } from "@/lib/extract";
import { MAX_SPACES, normalizeTextWithOffsets } from "@/lib/extract/text";
import { checkEmail } from "@/lib/pipeline";
import { RECHECK_WORK } from "@/lib/verify/recheck";
import { cpuTimed } from "../helpers";

/**
 * Text no one writes, that took from seconds to hours to check. The limits below are far above what a check takes and
 * far below what it took.
 */
const { draft, campaign } = scenarios[0];
const withBody = (body: string) => ({ ...draft, body });

describe("many spaces after a price", () => {
  it("are checked as quickly as a few, with the same result", () => {
    const body = (spaces: number) => `Rooms are $159${" ".repeat(spaces)}per night. Breakfast is free.`;
    const { result, ms } = cpuTimed(() => checkEmail(withBody(body(19_000)), campaign));
    expect(ms).toBeLessThan(5_000);
    const few = checkEmail(withBody(body(MAX_SPACES)), campaign);
    expect(result.verdicts.map((v) => [v.result, v.reasonCode])).toEqual(few.verdicts.map((v) => [v.result, v.reasonCode]));
  });

  it("leave every claim at its place in the text as written", () => {
    const body = `Stay from $159${" ".repeat(400)}per night.\t${" \t".repeat(300)}Valet parking is $45.\n${" ".repeat(90)}\n\nBreakfast is free.`;
    const claims = extractClaims(withBody(body), { registry: staticRegistry, campaign });
    expect(claims.length).toBeGreaterThan(2);
    for (const c of claims) if (c.part === "body") expect(body.slice(c.start, c.end), c.text).toBe(c.text);
    expect(claims.some((c) => c.part === "body" && c.start > 1_000)).toBe(true);
  });

  it("are cut only when there are more than the limit, and keep a line break found among them", () => {
    const at = `a${" ".repeat(MAX_SPACES)}b`;
    expect(normalizeTextWithOffsets(at).normalized).toBe(at);
    expect(normalizeTextWithOffsets(`a${" ".repeat(MAX_SPACES + 50)}b`).normalized).toBe(at);
    expect(normalizeTextWithOffsets(`a${" ".repeat(MAX_SPACES + 50)}\n  b`).normalized).toMatch(/^a\s*\n\s*b$/);
  });
});

describe("hundreds of prices in one sentence", () => {
  it("are checked in time, and every one is still flagged", () => {
    const { result, ms } = cpuTimed(() => checkEmail(withBody("$1 ".repeat(600)), campaign));
    expect(ms).toBeLessThan(10_000);
    expect(result.claims.filter((c) => c.part === "body")).toHaveLength(600);
    result.claims.forEach((c, i) => c.part === "body" && expect(result.verdicts[i].result).not.toBe("PASS"));
  });
});

describe("the limit on proving suggested fixes", () => {
  const prices = withBody("Rooms from $1. ".repeat(1_000));

  it("leaves the verdicts as they are and stops offering fixes it did not prove", () => {
    const first = checkEmail(prices, campaign);
    const fixes = first.claims.flatMap((c, i) => (c.part === "body" ? [first.verdicts[i].fix] : []));
    expect(fixes.some((f) => f.kind !== "none")).toBe(true);
    expect(fixes.at(-1)).toMatchObject({ kind: "none", description: expect.stringContaining("manual rewrite") });
    first.claims.forEach((c, i) => c.part === "body" && expect(first.verdicts[i].result).not.toBe("PASS"));
    // Counted in work, not in time: a second run stops at the same fix.
    expect(checkEmail(prices, campaign).verdicts).toEqual(first.verdicts);
  }, 30_000);

  it("is far above what a long real email needs", () => {
    expect(RECHECK_WORK).toBeGreaterThanOrEqual(4_000_000);
    const text = scenarios.map((s) => s.draft.body).join("\n\n");
    const long = checkEmail(withBody(text.repeat(Math.ceil(10_000 / text.length)).slice(0, 10_000)), campaign);
    const last = long.verdicts.filter((v) => v.fix.kind !== "none");
    expect(last.length).toBeGreaterThan(20);
  });
});

describe("the length limit", () => {
  it("names the part that is too long and says by how much", () => {
    expect(emailTooLong(withBody("a".repeat(MAX_BODY_CHARS)))).toBeNull();
    expect(emailTooLong(withBody("a".repeat(MAX_BODY_CHARS + 1)))).toBe("The email body is limited to 20,000 characters of text; this one is 20,001.");
    expect(emailTooLong({ ...draft, subject: "a".repeat(501) })).toContain("email subject is limited to 500");
    expect(emailTooLong({ ...draft, preheader: "a".repeat(2_001) })).toContain("email preheader is limited to 2,000");
  });
});
