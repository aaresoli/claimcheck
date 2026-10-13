# Decisions log

One line per decision: what was decided and why. Newest at the bottom of each section.

## Setup / tooling
- **Pinned dependency versions ≥ 2 weeks old** (Next 16.3.6, React 19.2.8, Tailwind 4.3.3, Zod 4.6.5, Vitest 5.0.2, TypeScript 5.9.3, ESLint 9) — reproducible installs; avoid day-old releases. TypeScript 5.9 chosen over 7.x for tooling compatibility.
- **`npm audit` reports advisories on next 16.3.6 (cache poisoning / image-optimizer SSRF in self-hosted SSG/ISR)** — fix is in 16.4.0, released the day before this run. Accepted for a localhost-only demo with no ISR or remote images; upgrade before any hosted deployment.
- **No Google Fonts (system font stack)** — `next/font/google` downloads at build time, which breaks the "works fully offline" requirement.
- **Config copied from `create-next-app@16.3.6`** rather than running it in place (the folder was not empty).

## Domain model & data
- **Fictional city "Riverton" (US) via `data/config.ts`**; properties W Riverton, Courtyard Riverton Downtown, plus **Courtyard Lisbon Sample (EU)**, which exists only to exercise region (EU) legal rules.
- **Empty scope arrays mean "applies to all"** (brands/properties/regions) — keeps global rules (loyalty, legal) compact.
- **`subjectKey` on every source**: sources describing the same fact share a key; approved, date-valid sources with the same key must agree, otherwise SOURCE_CONFLICT. Needed because one property legitimately has several different rates (King vs. Suite) that are not conflicts.
- **`matchTerms` on sources** (offer/program names) let the extractor link a price/percent to the offer named in the same sentence; this is registry data, not test-specific code.
- **Property facts = one fact sheet per property** (owner: Property Operations) listing each amenity as available / not available / complimentary. Property `amenities` and the fact sheet share one constant, so they cannot drift.
- **Optional `bookingWindow`/`stayWindow`**: absent means the source is not bound to those dates (e.g., brand rules); `publishWindow` is always required.
- **Feature lexicon (`data/features.ts`) and phrase lexicons (`data/lexicon.ts`) written before the corpus**, using generic hospitality/advertising vocabulary. Bare "upgrade" deliberately excluded (too generic); "free upgrade" is still caught by the generic free/complimentary pattern.
- **Legal rules modeled as sources** (owner Legal & Compliance): US FTC fee rule (PUBLIC), US substantiation principle (PUBLIC, FTC policy statement), EU UCPD (PUBLIC, EUR-Lex, general level), ASA 'from'-price principle (PUBLIC, asa.org.uk homepage — general level only), and one SAMPLE substantiation record ("Best Rate Guarantee", US only). Same phrase passes in the US with substantiation but always escalates in the EU (team policy: Legal reviews every guarantee/comparison/superlative there).
- **Mandatory fee is W-only ($35/night destination fee, SAMPLE)**; Courtyard properties have explicit "no mandatory fee" sources so "no resort fees" can be verified there.
- **Brand voice data is labeled the team's interpretation of public positioning**, not a Marriott standard.
- **Deliberate conflict**: "Holiday Family Getaway" (Courtyard) has two approved sources at $399 vs $429.

## Verifier (M2)
- **Decision table is `decide(flags)` — a pure function over ten booleans**; the verifier computes the flags. No flag set → CLARIFY/NO_SOURCE (a claim never passes by default).
- **"Valid" source = approved + brand/property/region in scope + publish window contains send date + booking window ⊇ campaign booking window + stay window ⊇ campaign stay window** (inclusive). Absent booking/stay window = not date-bound.
- **Campaign dates are authoritative for temporal checks**; dates written in the email are separate `date_range` claims checked against the linked source's window (not used to narrow the campaign window).
- **Support beats contradiction among valid sources**: if any valid source supports the claim it passes (e.g., "free parking" at Courtyard is backed by Park & Stay even though the fact sheet says parking is normally charged); rule 4 fires only when valid sources exist and none supports the claim.
- **Conflict (rule 3) = valid sources with the same `subjectKey` carry different comparable values.** Claims with no value (an offer *name*) can't conflict; the price claim for that offer does.
- **When no valid source exists, the most relevant candidate explains why** (rank: in scope > stay window overlaps campaign > value matches > approved). This makes "$149 in December" report NOT_YET_VALID (December draft) instead of EXPIRED (November rate).
- **Fee disclosure (rule 2) applies to rate/package prices** at a property with a valid mandatory fee *and* a valid total-price legal rule for the region. Compliant if the price itself is labeled a total, or another price in the email is labeled a total and equals price + fee × nights. A "total" price must equal rate + fee to match.
- **Discounted prices**: a nightly price also matches `rate × (1 − offer%)` when the discount offer is named in the email.
- **Restricted phrases**: region rule with `requiresLegalReview` (EU) → always ESCALATE; otherwise an approved, in-scope substantiation source (matched by phrase) → PASS; else ESCALATE. No rule and no substantiation → NO_SOURCE.
- **Owner**: Legal & Compliance for LEGAL_RULE/FEE_DISCLOSURE; otherwise the focus source's owner; otherwise the default owner for the claim type (so 100% of verdicts carry an owner).
- **Suggested fixes**: `replace` only with values from approved, in-scope, date-valid sources (unit-tested); otherwise `remove_sentence` or `none` (conflicts). ClaimCheck never invents a replacement value.
