import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, EmailDraft, Source, VerdictRecord } from "@/lib/domain/schemas";
import { generateDraft, RISKS, type RiskKind } from "@/lib/generate/template";
import { checkEmail } from "@/lib/pipeline";
import { assessSource, selectSources } from "@/lib/scope/assess";
import { drafterSourceBrief } from "@/lib/llm/drafter-prompt";
import { allCorpusItems } from "../helpers";
import { filterSuggestion } from "@/lib/voice/suggestion";
import { applyFix } from "@/lib/review/apply-fix";

/**
 * Audit item 6 (no invention): every value in a suggested fix must come from the approved, in-scope, date-valid
 * sources the fix cites (or be arithmetic the fix states: rate or package + mandatory fee). This test fails if a fix
 * contains a price, number, date or link that is absent from those registry sources.
 */

const MONEY = /(?:US\$|\$|€|\bUSD\s?|\bEUR\s?)\s?(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\s?(?:dollars|euros|USD|EUR|€)/gi;
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const URL = /\bhttps?:\/\/[^\s<>()"']+|\bwww\.[^\s<>()"']+/gi;
const num = (s: string) => Number(s.replace(/,/g, ""));

function windowNumbers(s: Source): number[] {
  return [s.publishWindow, s.bookingWindow, s.stayWindow].flatMap((w) => (w ? [w.start, w.end] : [])).flatMap((d) => d.split("-").map(Number));
}

/** Values the cited sources make available to a fix. */
export function allowedValues(sources: Source[]): { money: Set<number>; numbers: Set<number>; urls: Set<string> } {
  const money = new Set<number>();
  const numbers = new Set<number>();
  const urls = new Set<string>();
  const fees: number[] = [];
  const discounts: number[] = [];
  const prices: Array<{ amount: number; nights: number }> = [];
  for (const s of sources) {
    windowNumbers(s).forEach((n) => numbers.add(n));
    const v = s.value as Record<string, unknown>;
    if (s.claimType === "rate") prices.push({ amount: s.value.amount, nights: 1 });
    if (s.claimType === "fee") {
      money.add(s.value.amount);
      if (s.value.kind === "mandatory") fees.push(s.value.amount);
    }
    if (s.claimType === "offer") {
      if (s.value.packagePrice) prices.push({ amount: s.value.packagePrice.amount, nights: s.value.packagePrice.nights });
      if (s.value.discountPercent) {
        numbers.add(s.value.discountPercent);
        discounts.push(s.value.discountPercent);
      }
      if (s.value.minNights) numbers.add(s.value.minNights);
      if (s.value.conditions?.advancePurchaseDays) numbers.add(s.value.conditions.advancePurchaseDays);
      if (s.value.conditions?.blackout) {
        for (const w of s.value.conditions.blackout) {
          w.start.split("-").map(Number).forEach((n) => numbers.add(n));
          w.end.split("-").map(Number).forEach((n) => numbers.add(n));
        }
      }
    }
    if (s.claimType === "loyalty_perk") {
      for (const k of ["multiplier", "percent", "points"]) if (typeof v[k] === "number") numbers.add(v[k] as number);
      if (s.value.kind === "member_discount" && s.value.percent) discounts.push(s.value.percent);
    }
    if (s.claimType === "property_fact" && s.value.location) {
      for (const loc of s.value.location) {
        if (loc.walkMinutes !== undefined) numbers.add(loc.walkMinutes);
        if (loc.driveMinutes !== undefined) numbers.add(loc.driveMinutes);
      }
    }
    if (s.claimType === "link" && s.value.url.startsWith("tel:")) {
      const digits = s.value.url.replace(/^tel:\+?/, "");
      numbers.add(num(digits));
      if (digits.startsWith("1") && digits.length === 11) {
        numbers.add(1);
        numbers.add(num(digits.slice(1, 4)));
        numbers.add(num(digits.slice(4, 7)));
        numbers.add(num(digits.slice(7, 11)));
      } else if (digits.length >= 8) {
        digits.match(/\d{1,4}/g)?.forEach((d) => numbers.add(num(d)));
      }
    }
    // Any other amount or URL a source carries, at any depth (e.g., exception substitutes, link repository entries).
    const walk = (x: unknown): void => {
      if (typeof x === "string") for (const u of x.match(URL) ?? []) urls.add(u.replace(/[.,;:!?]+$/, ""));
      else if (x && typeof x === "object") {
        for (const [k, y] of Object.entries(x)) {
          if (k === "amount" && typeof y === "number") money.add(y);
          walk(y);
        }
      }
    };
    walk(v);
    if (typeof v.url === "string") urls.add(v.url);
  }
  for (const p of prices) {
    money.add(p.amount);
    numbers.add(p.nights);
    for (const f of fees) money.add(p.amount + f * p.nights);
    for (const d of discounts) {
      const saving = (p.amount * d) / 100;
      const discounted = p.amount - saving;
      for (const val of [saving, discounted]) {
        money.add(Math.round(val));
        money.add(Math.floor(val));
        money.add(Math.round(val * 100) / 100);
      }
    }
  }
  for (const m of money) numbers.add(m);
  return { money, numbers, urls };
}

/** Problems with one fix; empty when every value is grounded in the cited, valid sources. */
export function fixViolations(c: Claim, v: VerdictRecord, campaign: Campaign, registry: Registry): string[] {
  if (v.fix.kind !== "replace" && v.fix.kind !== "replace_sentence") return [];
  const problems: string[] = [];
  const cited = v.fix.sourceIds.map((id) => registry.sources.find((s) => s.id === id));
  if (!cited.length) problems.push("replacement cites no source");
  cited.forEach((s, i) => {
    if (!s) problems.push(`unknown source ${v.fix.kind === "replace" || v.fix.kind === "replace_sentence" ? v.fix.sourceIds[i] : ""}`);
    else if (!assessSource(s, campaign).valid) problems.push(`${s.id} is not approved, in scope and valid for these dates`);
  });
  const allowed = allowedValues(cited.filter((s): s is Source => Boolean(s)));
  let rest = v.fix.replacement;
  for (const u of v.fix.replacement.match(URL) ?? []) {
    const clean = u.replace(/[.,;:!?]+$/, "");
    if (!allowed.urls.has(clean)) problems.push(`link ${clean} is not in the cited sources`);
    rest = rest.replace(u, " ");
  }
  for (const m of rest.matchAll(MONEY)) {
    const amount = num(m[1] ?? m[2]);
    if (!allowed.money.has(amount)) problems.push(`amount ${amount} is not in the cited sources`);
  }
  rest = rest.replace(MONEY, " ");
  const claimNumbers = new Set((c.text.replace(MONEY, " ").match(NUMBER) ?? []).map(num));
  for (const n of rest.match(NUMBER) ?? []) {
    if (!allowed.numbers.has(num(n)) && !claimNumbers.has(num(n))) problems.push(`number ${n} is not in the cited sources`);
  }
  return problems;
}

function cases(): Array<{ label: string; draft: EmailDraft; campaign: Campaign }> {
  const out = allCorpusItems().map((x) => ({ label: x.email.id, draft: x.email.email, campaign: x.email.campaign }));
  for (const s of scenarios) out.push({ label: s.id, draft: s.draft, campaign: s.campaign });
  for (const s of scenarios) {
    for (const risk of Object.keys(RISKS) as RiskKind[]) out.push({ label: `${s.id}+${risk}`, draft: generateDraft(s.campaign, { risk }).draft, campaign: s.campaign });
  }
  return out;
}

describe("no invention — suggested fixes use only registry values", () => {
  it("drops a tone rewrite that invents a price or free breakfast, but keeps the same facts", () => {
    const original = "Stay at our hotel for $149 per night.";
    expect(filterSuggestion(original, "Stay at our hotel for $199 per night.")).toBeUndefined();
    expect(filterSuggestion(original, "Stay at our hotel for $149 per night with free breakfast.")).toBeUndefined();
    expect(filterSuggestion(original, "Your stay is $149 per night at our hotel.")).toBe("Your stay is $149 per night at our hotel.");
  });
  it("every replacement across the corpus, the demo scenarios and injected errors is grounded in the sources it cites", () => {
    let replacements = 0;
    let sentenceFixes = 0;
    const problems: string[] = [];
    for (const { label, draft, campaign } of cases()) {
      const { claims, verdicts } = checkEmail(draft, campaign, staticRegistry);
      verdicts.forEach((v, i) => {
        if (v.fix.kind !== "replace" && v.fix.kind !== "replace_sentence") return;
        replacements += 1;
        if (v.fix.kind === "replace_sentence") sentenceFixes += 1;
        for (const p of fixViolations(claims[i], v, campaign, staticRegistry)) problems.push(`${label} "${claims[i].text}" → "${v.fix.replacement}": ${p}`);
      });
    }
    expect(problems).toEqual([]);
    expect(replacements).toBeGreaterThan(10);
    expect(sentenceFixes).toBeGreaterThan(0);
  });

  it("the check itself catches an invented value (negative control)", () => {
    const campaign = scenarios.find((s) => s.id === "cy-december-rates")!.campaign;
    const nov = { ...campaign, sendDate: "2026-10-20", bookingWindow: { start: "2026-10-20", end: "2026-11-20" }, stayWindow: { start: "2026-11-02", end: "2026-11-20" } };
    const c = { id: "x", part: "body", start: 0, end: 14, text: "$139 per night", sentenceId: "body:0", claimType: "rate", value: { kind: "money", amount: 139, currency: "USD", per: "night", role: "rate", qualifier: "exact" }, subjectRefs: [], confidence: 1, extractor: "rules" } as Claim;
    const invented: VerdictRecord = {
      claimId: "x",
      result: "ESCALATE",
      reasonCode: "CONTRADICTS_SOURCE",
      explanation: "",
      matchedSourceIds: [],
      ownerId: "own-revenue",
      routedBecause: "",
      authority: { category: "rates_fees", label: "Rates and fees", authorityLabel: "Property" },
      checks: [],
      fix: { kind: "replace", replacement: "$149 per night, book at https://example.com/deal", sourceIds: ["SRC-RATE-CYR-KING-2611"], description: "" },
    };
    const problems = fixViolations(c, invented, nov, staticRegistry);
    expect(problems.some((p) => p.includes("amount 149"))).toBe(true);
    expect(problems.some((p) => p.includes("link https://example.com/deal"))).toBe(true);
    const draftSource: VerdictRecord = { ...invented, fix: { kind: "replace", replacement: "$149 per night", sourceIds: ["SRC-RATE-CYR-KING-2612"], description: "" } };
    expect(fixViolations(c, draftSource, nov, staticRegistry).some((p) => p.includes("not approved"))).toBe(true);
  });

  it("the LLM drafter brief exposes only approved, in-scope source values", () => {
    const campaign = scenarios[0].campaign;
    const scoped = selectSources(campaign, staticRegistry.sources);
    const brief = drafterSourceBrief(campaign, staticRegistry);
    for (const { source } of scoped.included) expect(brief).toContain(`[${source.id}]`);
    for (const { source } of scoped.excluded) expect(brief).not.toContain(`[${source.id}]`);
  });

  it("every offered fix, once applied, makes the edited words pass and breaks nothing that passed", () => {
    let checkedFixes = 0;
    const failures: Array<{ label: string; claim: string; failingClaim: string; verdict: string; reason?: string; why: string }> = [];
    const allCases = [
      ...scenarios.map((s) => ({ label: s.id, draft: s.draft, campaign: s.campaign })),
      ...allCorpusItems().map((x) => ({ label: x.email.id, draft: x.email.email, campaign: x.email.campaign })),
    ];
    for (const { label, draft, campaign } of allCases) {
      const { claims, verdicts } = checkEmail(draft, campaign, staticRegistry);
      const flaggedBefore = new Set(claims.flatMap((c, i) => (verdicts[i].result !== "PASS" ? [`${c.part}:${c.text}`] : [])));
      for (let i = 0; i < claims.length; i++) {
        const claim = claims[i];
        const v = verdicts[i];
        if (v.fix.kind === "none") continue;
        checkedFixes++;
        const edited = applyFix(draft, claim, v.fix);
        const before = draft[claim.part];
        const after = edited[claim.part];
        expect(after, `${label}: the fix for "${claim.text}" changes the text`).not.toBe(before);
        let prefix = 0;
        while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
        let suffix = 0;
        while (suffix < before.length - prefix && suffix < after.length - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
        const [regionStart, regionEnd] = [prefix, after.length - suffix];
        const recheck = checkEmail(edited, campaign, staticRegistry);
        recheck.claims.forEach((c, j) => {
          const r = recheck.verdicts[j];
          if (r.result === "PASS") return;
          const touches = c.part === claim.part && c.start <= regionEnd && c.end >= regionStart;
          if (touches) failures.push({ label, claim: claim.text, failingClaim: c.text, verdict: r.result, reason: r.reasonCode, why: "edited words don't pass" });
          else if (!flaggedBefore.has(`${c.part}:${c.text}`)) failures.push({ label, claim: claim.text, failingClaim: c.text, verdict: r.result, reason: r.reasonCode, why: "a claim that passed now fails" });
        });
      }
    }
    expect(failures).toEqual([]);
    expect(checkedFixes).toBeGreaterThan(100);
  });
});
