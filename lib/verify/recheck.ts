import type { Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, EmailDraft, Verdict } from "@/lib/domain/schemas";
import { extractClaims } from "@/lib/extract";
import { IncrementalExtractor } from "@/lib/extract/incremental";
import { claimsInSentence, referencedIds } from "./claim-index";
import { totalPriceKeys } from "./legal";

/** An edited email, checked again without computing any fixes. */
export interface Recheck {
  claims: Claim[];
  /** The result `verifyClaims` gives `claims[index]`, computed on first use. */
  verdictAt: (index: number) => Judged;
  /** True when claim `index` is known to pass without judging it again; false says nothing. */
  stillPasses: (index: number) => boolean;
}

/**
 * How much work the re-checks of one email may take. The unit is one character read again; each claim of the edited email
 * counts as 5, and one that was extracted again as 50 more. A normal email of the largest size (20,000 characters)
 * uses about 1 million. One made of thousands of prices would use hundreds of millions, a check that runs for hours; past the limit
 * its fixes are not proven, so they are not offered. This counts work, not time, so an email gets the same answer on
 * every machine.
 */
export const RECHECK_WORK = 4_000_000;

type Judged = { result: Verdict };
type LazyPass = (claims: Claim[]) => (index: number) => Judged;

const PASSED = { result: "PASS" } as const;

/**
 * Re-checks edits of one email. The claims come from `IncrementalExtractor`; a claim the edit didn't touch keeps its
 * PASS when everything that verdict was based on is unchanged. A verdict reads the campaign and the registry (fixed
 * here), its claim, and of the rest of the email only:
 *  - the claims of its own sentence and of the clause a detail is read against: always inside one extraction chunk, so
 *    unchanged with it. A date also reads its neighbours' matched sources, so it keeps its PASS only beside claims
 *    that all pass;
 *  - which offers and perks the email names anywhere (`referencedIds`);
 *  - whether some claim states the total price (`totalPriceKeys`). More totals can only disclose more, so a PASS holds
 *    as long as none was lost.
 * A new email-wide input to a verdict must be added here; the differential test in tests/verify/incremental.test.ts
 * compares every kept PASS with a full verification.
 *
 * Returns null once the re-checks before it have used up RECHECK_WORK.
 */
export function createRecheck(draft: EmailDraft, campaign: Campaign, registry: Registry, lazyPass: LazyPass, known?: { claims: Claim[]; verdicts: Judged[] }): (edited: EmailDraft) => Recheck | null {
  const base = known?.claims ?? extractClaims(draft, { campaign, registry });
  const verdictOf = known ? (i: number) => known.verdicts[i] : lazyPass(base);
  const extractor = new IncrementalExtractor(draft, base, campaign, registry);
  const refs = new Set(referencedIds(base));
  const totals = totalPriceKeys(base, registry);
  const indexOf = new Map(base.map((c, i) => [c, i]));
  const passes = (i: number): boolean => {
    if (verdictOf(i).result !== "PASS") return false;
    if (base[i].value.kind !== "date_range") return true;
    return claimsInSentence(base, base[i].sentenceId).every((c) => verdictOf(indexOf.get(c)!).result === "PASS");
  };

  let work = 0;
  return (edited) => {
    if (work >= RECHECK_WORK) return null;
    const { claims, origin, read } = extractor.extract(edited);
    work += read + 5 * claims.length + 50 * origin.filter((o) => o < 0).length;
    const editedRefs = referencedIds(claims);
    const editedTotals = totalPriceKeys(claims, registry);
    const settled = editedRefs.length === refs.size && editedRefs.every((id) => refs.has(id)) && [...totals].every((t) => editedTotals.has(t));
    const stillPasses = (i: number) => settled && origin[i] >= 0 && passes(origin[i]);
    let judge: ReturnType<LazyPass> | undefined;
    return { claims, stillPasses, verdictAt: (i) => (stillPasses(i) ? PASSED : (judge ??= lazyPass(claims))(i)) };
  };
}
