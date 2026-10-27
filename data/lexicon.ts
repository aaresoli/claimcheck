import type { ClaimCategory } from "@/lib/domain/schemas";

/**
 * Phrase lexicons used by the rule-based extractor. These are generic advertising/hospitality vocabulary,
 * written before the test corpus (anti-overfitting). Patterns are case-insensitive regular expression sources.
 */

/** Restricted marketing language: guarantees, superlatives, price comparisons. */
export const restrictedPhrasePatterns: Array<{ category: ClaimCategory; pattern: string }> = [
  // Guarantees
  { category: "guarantee", pattern: "best rate guarantee(?:d)?" },
  { category: "guarantee", pattern: "(?:lowest|best|cheapest) (?:price|rate|fare)s? (?:is |are )?guaranteed" },
  { category: "guarantee", pattern: "guaranteed (?:lowest|best|cheapest) (?:price|rate|fare)s?" },
  { category: "guarantee", pattern: "(?:price|rate) guarantee" },
  { category: "guarantee", pattern: "price[- ]match(?:ing)?(?: guarantee)?" },
  { category: "guarantee", pattern: "we(?:'ll| will) (?:match|beat) any (?:price|rate)" },
  { category: "guarantee", pattern: "money[- ]back guarantee" },
  // Superlatives
  { category: "superlative", pattern: "(?:the )?(?:best|lowest) (?:price|rate|deal)s? (?:anywhere|in town|in the city|online|around|on the market)" },
  { category: "superlative", pattern: "(?:the )?best (?:price|rate|deal)s? (?:you(?:'ll| will) find|available)" },
  { category: "superlative", pattern: "cheapest (?:rooms?|rates?|prices?|stay|hotel)" },
  { category: "superlative", pattern: "unbeatable (?:price|rate|deal|value)s?" },
  { category: "superlative", pattern: "nowhere (?:cheaper|better value)" },
  { category: "superlative", pattern: "(?:#1|number one|no\\. 1) hotel" },
  { category: "superlative", pattern: "(?:won't|will not|can't|cannot) find (?:a |any )?(?:better|lower|cheaper) (?:price|rate|deal)s?(?: anywhere(?: else)?)?" },
  { category: "superlative", pattern: "(?:better|lower|cheaper) (?:price|rate|deal)s? anywhere(?: else)?" },
  { category: "superlative", pattern: "(?:at |for )?the (?:best|lowest) (?:price|rate)s?" },
  { category: "superlative", pattern: "best hotel in (?:town|the city|[A-Z][a-z]+)" },
  // Comparisons
  { category: "comparison", pattern: "(?:cheaper|lower|less) than (?:(?:on|at|via|through|with) )?(?:any|other|third[- ]party|online|booking|the competition|competitors?)[\\w\\s'.-]{0,30}" },
  { category: "comparison", pattern: "\\d{1,2}\\s?% (?:cheaper|less) than [\\w\\s'.-]{3,30}" },
  { category: "comparison", pattern: "beats? (?:any|every|other) (?:price|rate|site|booking site)s?" },
];

/**
 * Words that mark restricted language. A guarantee/superlative/comparison found by the LLM pass is kept only if its
 * quote contains one of these, so slogans and taglines ("Summer, turned up") are not escalated as restricted claims.
 */
export const restrictedLanguageCues = [
  "guarantee", "guaranteed", "guarantees", "promise", "promised", "match", "matched", "beat", "beats", "unbeatable", "unmatched",
  "best", "lowest", "cheapest", "finest", "greatest", "most", "top", "leading", "#1", "number one", "no. 1", "only",
  "better", "lower", "cheaper", "less", "than", "nowhere", "anywhere", "compare", "compared",
];

/** Names of fees that hotels charge (used to classify money amounts and "no fee" statements). */
export const feeTerms = [
  "destination fee",
  "resort fee",
  "amenity fee",
  "facility fee",
  "urban fee",
  "service fee",
  "hidden fees",
  "hidden fee",
  "booking fee",
  "parking fee",
  "pet fee",
];

/** Words that mark an amount as an all-in total. */
export const totalCues = ["total", "including", "includes", "incl.", "incl", "all-in", "inclusive of", "taxes and fees included"];

/** Words that mark something as free / included. */
export const complimentaryCues = ["complimentary", "free", "included", "includes", "including", "on us", "at no extra charge", "at no charge", "no extra cost"];
