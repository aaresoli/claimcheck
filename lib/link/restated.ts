import type { Claim, VerdictRecord } from "@/lib/domain/schemas";
import { MONTH_RE, monthNumber } from "@/lib/extract/dates";

/**
 * A model-found fragment that only repeats part of a claim the rules already read. The rules read a price together with the
 * month its clause names (`stayMonth`), so a model quote that holds nothing but that month adds no statement of its own:
 * it takes the price's verdict instead of being looked up as a separate claim no record could ever match.
 *
 * Only a passed rule claim settles a fragment, so nothing a rule flagged gets a softer result. It is done where stored link
 * answers are applied (./apply.ts), after the model is asked, so every recheck that replays them agrees with the check.
 */

/** A month and nothing else, with at most a preposition before it. A year, a day or any other word is a statement. */
const ONLY_A_MONTH = new RegExp(`^(?:(?:[Ii]n|[Ff]or|[Dd]uring|[Tt]hroughout)\\s+)?(?:[Tt]his\\s+)?(${MONTH_RE})[.,;:!]?$`);

/** The passed rule claim whose month `claim` repeats, as an index into `claims`. */
export function restatedPrice(claim: Claim, claims: Claim[], verdicts: VerdictRecord[]): number | undefined {
  if (claim.extractor !== "llm" || claim.value.kind !== "feature" || !claim.value.unreviewed) return undefined;
  const month = ONLY_A_MONTH.exec(claim.text.trim())?.[1];
  if (!month) return undefined;
  const i = claims.findIndex(
    (c, j) => c.extractor !== "llm" && c.sentenceId === claim.sentenceId && c.value.kind === "money" && c.value.stayMonth === monthNumber(month) && verdicts[j]?.result === "PASS",
  );
  return i < 0 ? undefined : i;
}

/** The fragment's verdict: its price's pass, saying where it was checked. */
export function restatedVerdict(own: VerdictRecord, price: Claim, passed: VerdictRecord): VerdictRecord {
  return { ...passed, claimId: own.claimId, explanation: `This is the month of "${price.text}" in the same sentence, and was checked with that price. ${passed.explanation}` };
}
