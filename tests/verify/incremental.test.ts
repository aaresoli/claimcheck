import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { loadCorpus } from "@/lib/eval/corpus";
import { staticRegistry } from "@/lib/domain/registry";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import { extractClaims } from "@/lib/extract";
import { IncrementalExtractor } from "@/lib/extract/incremental";
import { applyFix } from "@/lib/verify/apply-fix";
import { createRecheck } from "@/lib/verify/recheck";
import { verifyClaims } from "@/lib/verify/verify";

/**
 * Fix verification re-reads only the text around each edit (lib/extract/incremental.ts) and keeps verdicts it can prove
 * unchanged (lib/verify/recheck.ts). Both must agree exactly with checking the edited email from scratch.
 */

const registry = staticRegistry;

/** Mulberry32: the same edits on every run. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Compare both layers with the full computation; returns how much of the edited email was not read again. */
function compare(draft: EmailDraft, campaign: Campaign, edits: EmailDraft[]) {
  const base = extractClaims(draft, { campaign, registry });
  const extractor = new IncrementalExtractor(draft, base, campaign, registry);
  const recheck = createRecheck(draft, campaign, registry, (claims) => {
    const all = verifyClaims(claims, campaign, registry);
    return (i) => all[i];
  });
  let kept = 0;
  let total = 0;
  for (const edited of edits) {
    const full = extractClaims(edited, { campaign, registry });
    const { claims, origin } = extractor.extract(edited);
    expect(claims).toEqual(full);
    const verdicts = verifyClaims(full, campaign, registry);
    const again = recheck(edited);
    full.forEach((c, i) => {
      if (again.stillPasses(i)) expect(verdicts[i].result, `${c.part}: ${c.text}`).toBe("PASS");
    });
    kept += origin.filter((o) => o >= 0).length;
    total += claims.length;
  }
  return { kept, total };
}

/** Emails joined into long bodies, so edits have untouched text on both sides. */
function longDrafts(): Array<{ draft: EmailDraft; campaign: Campaign }> {
  const emails = [...loadCorpus("main"), ...loadCorpus("holdout-e")].map((x) => x.email);
  const out: Array<{ draft: EmailDraft; campaign: Campaign }> = [];
  for (let i = 0; i + 6 <= emails.length; i += 6) {
    const group = emails.slice(i, i + 6);
    out.push({ campaign: group[0].campaign, draft: { ...group[0].email, body: group.map((e) => e.email.body).join("\n\n") } });
  }
  return out;
}

/** Pieces chosen to reach past an edit: list headings, continuations, offer names, totals, odd whitespace. */
const PIECES = [
  "November rates:\nKing: $159\nTwo Queens: $169\n",
  "It leaves every 30 minutes, day and night. ",
  "They are open until 11 pm. ",
  "The total is $324 per night with the destination fee. ",
  "free\n\nbreakfast\n\nand parking",
  "two-night minimum stay ",
  "Book by Dec. ",
  "\n\n",
  "\u200b",
  "Relax… ",
  "$",
  " 18",
  ...scenarios.flatMap((s) => s.draft.body.split(/(?<=[.!?])\s+/).slice(1, 3)),
];

function randomEdit(draft: EmailDraft, rand: () => number): EmailDraft {
  const body = draft.body;
  const at = Math.floor(rand() * (body.length + 1));
  const cut = rand() < 0.4 ? 0 : Math.floor(rand() ** 3 * 400);
  const piece = rand() < 0.35 ? "" : PIECES[Math.floor(rand() * PIECES.length)];
  return { ...draft, body: body.slice(0, at) + piece + body.slice(at + cut) };
}

describe("incremental re-check equals a full check", () => {
  it("for every fix suggested on the demo emails and two corpora", () => {
    let fixes = 0;
    const emails = [...scenarios.map((s) => ({ draft: s.draft, campaign: s.campaign })), ...[...loadCorpus("main"), ...loadCorpus("holdout-e")].map((x) => ({ draft: x.email.email, campaign: x.email.campaign }))];
    for (const { draft, campaign } of emails) {
      const claims = extractClaims(draft, { campaign, registry });
      const edits = verifyClaims(claims, campaign, registry).flatMap((v, i) => (v.fix.kind === "none" ? [] : [applyFix(draft, claims[i], v.fix)]));
      fixes += edits.length;
      compare(draft, campaign, edits);
    }
    expect(fixes).toBeGreaterThan(80);
  });

  it("for random edits of long emails, while re-reading only a small part of them", () => {
    let kept = 0;
    let total = 0;
    longDrafts().forEach(({ draft, campaign }, i) => {
      const rand = random(1_000 + i);
      const r = compare(draft, campaign, Array.from({ length: 60 }, () => randomEdit(draft, rand)));
      kept += r.kept;
      total += r.total;
    });
    // Not vacuous: if the extractor fell back to full extraction (origin -1 everywhere), this would be near zero.
    expect(kept / total).toBeGreaterThan(0.6);
  });

  it("for edits of the subject and preheader", () => {
    const { draft, campaign } = longDrafts()[0];
    compare(draft, campaign, [{ ...draft, subject: "" }, { ...draft, subject: "Kings from $99" }, { ...draft, preheader: `${draft.preheader} Free parking.` }, { ...draft, subject: "Two-night minimum" }]);
  });
});
