import type { Registry } from "@/lib/domain/registry";
import type { Campaign, Claim, EmailDraft, VerdictRecord } from "@/lib/domain/schemas";
import { extractClaims } from "@/lib/extract";
import { IncrementalExtractor } from "@/lib/extract/incremental";
import { claimsInSentence, referencedIds } from "./claim-index";
import { totalPriceKeys } from "./legal";

/** An edited email, checked again without computing any fixes. */
export interface Recheck {
  claims: Claim[];
  /** The verdict `verifyClaims` gives `claims[index]`, computed on first use. */
  verdictAt: (index: number) => Pick<VerdictRecord, "result">;
  /** True when claim `index` is known to pass without judging it again; false says nothing. */
  stillPasses: (index: number) => boolean;
}

type LazyPass = (claims: Claim[]) => (index: number) => VerdictRecord;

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
 */
export function createRecheck(draft: EmailDraft, campaign: Campaign, registry: Registry, lazyPass: LazyPass, known?: { claims: Claim[]; verdicts: VerdictRecord[] }): (edited: EmailDraft) => Recheck {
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

  return (edited) => {
    const { claims, origin } = extractor.extract(edited);
    const editedRefs = referencedIds(claims);
    const editedTotals = totalPriceKeys(claims, registry);
    const settled = editedRefs.length === refs.size && editedRefs.every((id) => refs.has(id)) && [...totals].every((t) => editedTotals.has(t));
    const stillPasses = (i: number) => settled && origin[i] >= 0 && passes(origin[i]);
    let judge: ((index: number) => VerdictRecord) | undefined;
    return { claims, stillPasses, verdictAt: (i) => (stillPasses(i) ? PASSED : (judge ??= lazyPass(claims))(i)) };
  };
}
