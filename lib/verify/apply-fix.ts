import type { Claim, EmailDraft, SuggestedFix } from "@/lib/domain/schemas";
import { splitSentences } from "@/lib/extract/text";

/**
 * Apply a suggested fix to the draft text. Replacements come only from approved sources (see lib/verify/fix.ts);
 * "replace_sentence" swaps the claim's sentence for approved copy, or for the same sentence with an approved qualifier
 * added; "remove_sentence" deletes the sentence containing
 * the claim. Returns a new draft; the caller re-checks it.
 */
export function applyFix(draft: EmailDraft, claim: Pick<Claim, "part" | "start" | "end" | "text">, fix: SuggestedFix): EmailDraft {
  const text = draft[claim.part];
  if (text.slice(claim.start, claim.end) !== claim.text) return draft; // stale claim; caller must re-check first
  if (fix.kind === "replace") {
    return { ...draft, [claim.part]: text.slice(0, claim.start) + fix.replacement + text.slice(claim.end) };
  }
  if (fix.kind === "replace_sentence") {
    const s = splitSentences(text).find((x) => claim.start >= x.start && claim.start < x.end);
    if (!s) return draft;
    return { ...draft, [claim.part]: text.slice(0, s.start) + fix.replacement + text.slice(s.end) };
  }
  if (fix.kind === "remove_sentence") {
    const s = splitSentences(text).find((x) => claim.start >= x.start && claim.start < x.end);
    if (!s) return draft;
    let end = s.end;
    while (end < text.length && text[end] === " ") end++;
    const start = s.start;
    // Removing the only sentence of a paragraph: also drop the blank line it leaves behind.
    if ((start === 0 || text[start - 1] === "\n") && (end === text.length || text[end] === "\n")) {
      while (end < text.length && text[end] === "\n") end++;
    }
    const next = (text.slice(0, start) + text.slice(end)).replace(/[ \t]+\n/g, "\n");
    return { ...draft, [claim.part]: next };
  }
  return draft;
}

/**
 * Every sentence the checker suggests removing (a non-PASS claim whose fix is "remove_sentence"), once per sentence even
 * when several claims share it. Removal stays a person's click; this only lets them make it once, with one re-check.
 */
function sentencesToRemove(draft: EmailDraft, claims: Claim[], verdicts: { result: string; fix: SuggestedFix }[]) {
  const seen = new Set<string>();
  const picks: { claim: Claim; fix: SuggestedFix; start: number }[] = [];
  claims.forEach((claim, i) => {
    const v = verdicts[i];
    if (!v || v.result === "PASS" || v.fix.kind !== "remove_sentence") return;
    const s = splitSentences(draft[claim.part]).find((x) => claim.start >= x.start && claim.start < x.end);
    if (!s || seen.has(`${claim.part}:${s.start}`)) return;
    seen.add(`${claim.part}:${s.start}`);
    picks.push({ claim, fix: v.fix, start: s.start });
  });
  return picks;
}

/** How many distinct sentences `removeFlaggedSentences` would remove. */
export function countFlaggedSentences(draft: EmailDraft, claims: Claim[], verdicts: { result: string; fix: SuggestedFix }[]): number {
  return sentencesToRemove(draft, claims, verdicts).length;
}

/**
 * How many different edits "Apply all safe fixes" offers: replacements on non-PASS claims, without fallback copy (a
 * per-claim choice). Claims that share one edit, such as one qualifier for two details of a perk, count once.
 */
export function countSafeFixes(draft: EmailDraft, claims: Claim[], verdicts: { result: string; fix: SuggestedFix }[]): number {
  const edits = new Set<string>();
  claims.forEach((claim, i) => {
    const v = verdicts[i];
    if (!v || v.result === "PASS") return;
    if (v.fix.kind === "replace" || (v.fix.kind === "replace_sentence" && !v.fix.fallback)) edits.add(`${claim.part}:${applyFix(draft, claim, v.fix)[claim.part]}`);
  });
  return edits.size;
}

/**
 * Remove every flagged sentence in one pass (see `sentencesToRemove`), last sentence first within each part so the
 * earlier claims' offsets stay valid. A claim whose text no longer matches is skipped, as `applyFix` does. Returns the new
 * draft and how many sentences were removed; the caller re-checks once.
 */
export function removeFlaggedSentences(
  draft: EmailDraft,
  claims: Claim[],
  verdicts: { result: string; fix: SuggestedFix }[],
): { draft: EmailDraft; removed: number } {
  const picks = sentencesToRemove(draft, claims, verdicts).sort((a, b) =>
    a.claim.part === b.claim.part ? b.start - a.start : a.claim.part.localeCompare(b.claim.part),
  );
  let next = draft;
  let removed = 0;
  for (const p of picks) {
    const after = applyFix(next, p.claim, p.fix);
    if (after !== next) {
      next = after;
      removed++;
    }
  }
  return { draft: next, removed };
}
