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

## Test corpus (M3) — written and committed before the extractor
- **Layout**: `data/corpus/main/emails/<id>.json` (campaign + subject/preheader/body) and `data/corpus/main/truth/<id>.json` (planted mistakes + correct claims). IDs: `TE-W01..12`, `TE-C01..12`, `CTL-W1..3`, `CTL-C1..3`; holdout will be `HO-01..08` in `data/corpus/holdout/`.
- **Spans are stored as exact text + part + occurrence**, not offsets (hand-written offsets are fragile); the harness resolves them with `locateSpan`.
- **One planted mistake may have several spans** (e.g., the same wrong price in preheader and body, or a price and its derived "total"); it counts as caught if any span overlaps a non-PASS claim. Repeated occurrences of one error are one mistake.
- **Expected verdicts follow the decision table's precedence**, even when it differs from the error's "name": e.g., TE-C06 uses a retired $179 rate, but the current approved $159 rate contradicts it, so rule 4 (ESCALATE/CONTRADICTS_SOURCE) applies before rule 5 (EXPIRED). "Missing fee disclosure" in TE-W12 is a "no resort fees" statement at W (CONTRADICTS_SOURCE).
- **Claim taxonomy for ground truth**: prices, fees, percentages, points multipliers/bonus points, offer mechanics, perks/amenities, date ranges, offer/program names, brand-exclusive terms, restricted (superlative/guarantee/comparison) phrases. Minimum-night terms and times of day are not annotated as claims.
- **Added one extra error type, `not_yet_valid_offer`** (an approved offer whose publish window hasn't opened) — the brief's 13 types are each covered ≥ 2 times; this one appears once.
- **Totals**: 30 emails, 47 planted mistakes (1–3 per email), 190 annotated correct claims.

## Extractor + evaluation harness (M4)
- **Rule-based extractor = 12 pattern families** (restricted phrases, registry offer names, money, mechanics, multipliers, bonus points, percentages, "no fee", dates, brand terms, lexicon features, generic "free X"), run per email part with sentence offsets, then **overlap resolution by priority** (restricted > offer name > money > mechanic > points/percent > no-fee > date > brand term > feature > generic).
- **Same-sentence linking**: a price/percent/date is linked to offer names in its sentence (`subjectRefs`); a non-nightly price in a sentence naming a package becomes the package price.
- **Two-pass verification**: dates are verified after other claims and checked against the sources matched by claims in the same sentence (then email-level offer names, then in-scope rates/offers).
- **Month-name dates are capitalized-only** (avoids "may"), and **"<Month> stays" requires the plural** — singular "your December stay" is a call to action, not a date-bound claim (fixed after the first run flagged it in TE-C11 preheader; generic rule).
- **"10% more" is a percentage, not a comparison**; only "cheaper/less/lower than" is skipped as a comparison.
- **Scoring**: planted mistake caught if any of its spans overlaps a non-PASS claim; strict metric = an overlapping claim has the expected verdict; false positive = a ground-truth correct claim overlapped by a non-PASS claim; "unlabeled flags" = non-PASS claims overlapping no ground-truth span (reported, not hidden). Provenance coverage = verdicts with a valid owner and either resolvable source IDs or an explicit NO_SOURCE.
- **`eval-results/latest.json` is committed** so the Overview/Evaluate pages show real numbers from a clean clone; UI-triggered runs write to `.runtime/`.
- **Honesty note on the main set**: the corpus was committed before the extractor (M3), but the same author wrote both, so main-set numbers are optimistic (first run: 47/47 caught, 1/190 false positives). The holdout set (written after the extractor, with different phrasing) is the credible generalization estimate.
- **Known false positive kept**: TE-W09 "book by December 15" is flagged PARTIAL_COVERAGE because a date inherits the validity of the promo it describes (Holiday Double Points only partly covers January stays). The underlying promo claim is correctly flagged; the date flag is redundant, not wrong-headed. Not tuned away.

## Holdout set (written after the extractor was complete)
- **8 holdout emails (`HO-01..08`, 15 planted mistakes, 51 correct claims)** in `data/corpus/holdout/`, written after M4 with deliberately different phrasing (number-before-currency "129€", spelled-out "thirty percent", "between X and Y" dates, "destination charge", "two … for the price of one", superlative/comparison variants).
- **First-run holdout results (mock mode, before any iteration): 11/15 caught (73.3%, below the 85% target), 11/15 with the expected verdict, 100% provenance, 2/51 false positives, 38/51 correct claims extracted.** Reported as-is.
- **Failure modes found**: (1) spelled-out percentages ("thirty percent off") not extracted; (2) restricted phrases outside the lexicon ("won't find a better rate anywhere else", "lower than on any travel website"); (3) policy gap — "self-parking is complimentary for every guest" passes because an approved Park & Stay offer includes free parking (support beats contradiction, and the "every guest" scope isn't modeled); (4) "$35 per-night destination charge" not recognized as a fee (hyphenated "per-night"), causing a FEE_DISCLOSURE false positive; (5) generic "free X" rule fired on "Wi-Fi is free throughout the hotel" ("free throughout" isn't a perk), causing a NO_SOURCE false positive; (6) not extracted (no penalty, lower recall): "129€", "between December 18 and January 3", "bubbly", "2 pm check-out", "for the price of one", "costs nothing", "no daily resort charge".

## Review workspace (M5)
- **Server actions re-verify everything**: `checkAction` and `approveAction` recompute claims/verdicts on the server from the text; the client never supplies verdicts. Approval with unresolved claims requires a written justification (≥ 20 chars), enforced server-side.
- **Review state persists in `localStorage`** so the closed-loop demo works (request clarification → visit Owner inbox → come back → re-check). The workspace therefore renders client-only (`next/dynamic`, `ssr: false`) with a skeleton.
- **Timer starts the first time Step 4 opens and stops at approval**; durations are stored in `.runtime/state.json` sessions for the "≤ 5 min" metric.
- **Generated drafts show the generator's source tags, labeled "not trusted"**; the check step states that claims are re-extracted from the final text (defense in depth made visible).
- **"Apply suggested fix"** applies the approved-value replacement (or removes the sentence) client-side via the pure `applyFix`, then re-checks on the server.
- **Five demo scenarios** (`data/scenarios.ts`), each covered by a unit test: clean pass; December draft rate → owner approval → pass; missing destination fee → apply fix → pass; pool-party perks (NO_SOURCE + CONTRADICTS); EU guarantee (LEGAL_RULE).
- **PASS highlights are dotted and quiet; CLARIFY/ESCALATE are filled** so problems stand out when scanning.
- **Downloads**: Blob downloads in the browser plus `/api/audit/[id]?format=json|md|html|print` route.
- **Playwright 1.63 installed now** (needed for UI verification; formal smoke test in M8).
- **Generator copy reads brand vocabulary from brand data** (e.g., the W service term, "The Bistro") and derives perk phrasing from the feature lexicon. The anti-overfitting guard flagged literal strings that coincided with corpus text (same author); the generator's demo-error sentences were reworded rather than weakening the guard.

## Sources registry + Owner inbox (M6)
- **Demo edits are runtime overrides** (`/.runtime/state.json`, status + windows only); `/data` is never modified. "Revert to registry" clears an override; "Reset demo" deletes `/.runtime` and the browser's saved review.
- **Only the ticket owner can approve a source, and only a source attached to that ticket** (server-side check in `resolveTicketAction`) — keeps "one owner per content type" true in the closed loop.
- **Timeline axis fixed to Sep 2026 – Apr 2027** (the demo period); evergreen approved sources (valid across the whole axis) are hidden with a count, so date-bound sources are readable. The active review's campaign (from the browser) is overlaid: booking window band, stay window band, send-date line.
- **Inbox groups tickets by owner role, open first**, with an activity log of requests, resolutions, overrides and approvals.

## Evaluate page + human study (M7)
- **Displayed results** come from a run triggered in the app (`/.runtime/eval-latest.json`) if present, else the committed `eval-results/latest.json`. UI runs always use the **committed registry**, ignoring demo overrides, so numbers stay comparable (a note says so).
- **Main and holdout are separate tabs**; the holdout tab lists its failure modes (missed mistakes, false positives) automatically.
- **Charts follow the dataviz skill**: one stat-hero number (catch rate) per view; single-series horizontal bars in one validated hue with value-at-tip and an 85% target hairline; confusion matrix as a single-hue sequential table with counts. Hover titles give the stricter exact-verdict counts.
- **Blind brand test** uses corpus emails (main + holdout) with hotel names, brand names and exclusive terms masked; 8 per set; seeded and reproducible (`?seed=`); grading happens server-side; the heuristic voice scorer's guess is shown as a machine baseline. Default seed advances after each completed session (no `Math.random` in render).
- **Usefulness survey** is collected after each approval; review times come from timed sessions. All human-study data lives in `/.runtime` and is cleared by Reset demo.
- **Exports**: `/api/eval?format=csv|json` (one CSV row per planted mistake and per annotated correct claim).

## Overview / How it works / Why + LLM mode + smoke test (M8)
- **LLM model default stays `claude-sonnet-5-5`** because the brief names it (`CLAIMCHECK_MODEL`); configurable by env.
- **LLM calls use `messages.parse` + `zodOutputFormat` structured outputs, effort `low`, 25 s timeout, 1 retry**; refusals, truncation, invalid output, auth/rate-limit/timeouts all return `{ ok: false }` and the caller falls back to mock mode with a visible note. Server-side refusal `fallbacks` (beta) were not enabled: the deterministic fallback already covers a declined request, and it keeps the integration on the stable API surface.
- **LLM drafts must pass the deterministic verifier with zero non-PASS claims, otherwise they are discarded** and the template draft is used (with a note). This enforces "the generator never emits a value not in an approved source" even for the LLM.
- **LLM extraction claims must quote text verbatim** (located with `indexOf`; unlocatable or schema-invalid claims are dropped), are merged only where the rules found nothing, inherit same-sentence offer links, and are verified by the same deterministic verifier. Approval re-runs the LLM pass when configured and records the mode in the audit.
- **LLM evaluation**: `npm run eval -- --llm` writes `eval-results/latest-llm.json` separately (never overwrites the mock results); the Evaluate page shows a "Run in LLM mode" button only when a key is set. Not run in this build (no API key available) — mock mode is the reported baseline.
- **Why page keeps claims modest**: cases summarized from the brief without amounts or dates we couldn't verify (e.g., no damages figure for Moffatt v. Air Canada, no ruling date for the ASA cases).
- **Playwright smoke test** (`npm run test:e2e`, builds first) runs against `next start` on port 3210 and deletes `/.runtime` before each test: all pages render; December clarify → owner approves → re-check passes → approve; destination fee → apply fix → pass; approval locked while unresolved.

## Polish (M9)
- **Automated accessibility pass with axe-core** (`e2e/a11y.spec.ts`, WCAG 2.1 A/AA tags) on every page and the review check step; zero serious/critical violations. The confusion-matrix ramp was capped at a light blue with ink text after axe flagged white-on-blue contrast.
- **Added `app/error.tsx` and `app/not-found.tsx`**; empty states exist on the inbox, evaluate, registry (no matches), and check step.
- **Layout verified at 1440px and 1024px** (laptop widths per the brief); wide tables scroll horizontally inside their own containers.

## M10a — generic extractor iteration (before/after)
Changes (each a phrasing *class*, not a specific email): euro sign after the number ("129€"); hyphenated "per-night" fees; spelled-out percentages ("thirty percent", "twenty-five per cent"); "no [daily] <fee-type> charge(s)" (a fee type is required so "at no charge" is not a no-fee claim); "between <date> and <date>"; mechanics "two X for the price of one" and "third night costs nothing / on the house"; superlatives "won't find a better/lower rate", "better rate anywhere", "the best/lowest price"; comparisons "lower than **on/at** any …"; "on the house" as a complimentary cue; "bubbly" as a champagne synonym; adverbs ("throughout", "daily", …) end a generic "free X" phrase; **"for every guest / all guests"** marks a perk claim as universal, which an offer or members-only perk can no longer back (only a fact sheet that says complimentary can).

| Set | Before (M4/M7, committed) | After M10a |
|---|---|---|
| Main: caught | 47/47 (100%) | 47/47 (100%) |
| Main: false positives | 1/190 | 1/190 |
| Holdout: caught | **11/15 (73.3%)** | 15/15 (100%) |
| Holdout: false positives | 2/51 | 0/51 |
| Holdout: correct claims extracted | 38/51 | 48/51 |

**The post-iteration holdout number is contaminated** — these fixes were motivated by its misses — so it is no longer an unseen-data estimate. The pre-iteration snapshot is kept in `eval-results/baseline-before-m10.json`, and a **second fresh holdout set** (written after this iteration, before any further extractor changes) is reported separately.

## M10b — Holdout B (fresh) and finishing touches
- **Holdout B (`HB-01..08`, 12 planted mistakes, 53 correct claims) was written after M10a and committed before any run.** First (and reported) result: **8/12 caught (66.7%), 6/12 exact verdict, 53/53 provenance, 4/53 false positives, 43/53 correct claims extracted** — below the 85% target. Not tuned afterwards.
- **Holdout B failure modes** (documented, deliberately not fixed so the set stays unseen): (1) superlative/comparison phrasings outside the lexicon — "lowest-priced rooftop New Year's package in town", "our rates beat every online travel agency"; (2) amenities absent from the feature lexicon — "hot tub", "car service is free for all W guests"; (3) abbreviated months with periods ("Dec. 18 through Jan. 3") split sentences, so the range is misread as "through Jan" (whole month) → false CONTRADICTS; (4) "all-in at $869" isn't recognized as a total (only "all-in" immediately before the amount) → false FEE_DISCLOSURE; (5) generic "complimentary X" for unlisted phrasings ("complimentary drink on arrival", "complimentary high-speed internet") → false NO_SOURCE.
- **Presentation**: the Evaluate page shows Main, Holdout B ("fresh, unseen") and Holdout A ("used for iteration", with its first-run 73.3% shown from `eval-results/baseline-before-m10.json`). The Overview's holdout tile uses Holdout B.
- **Dockerfile** added (Node 22 slim, `npm ci`, build, `next start`); `.runtime` stays inside the container, so state resets with each new container. **Not built or run in this environment (Docker is not installed)** — untested.
- **Not done**: no additional demo scenarios beyond the five (they already cover every verdict path in the demo script); the print-friendly audit already exists at `/api/audit/[id]?format=print`.

## Local LLM via Ollama (post-M10)
- **`CLAIMCHECK_LLM=ollama` adds a local provider** next to Anthropic (`OLLAMA_URL`, `CLAIMCHECK_OLLAMA_MODEL`, default `nemotron-3.5-lightning:30b` since the bake-off below; originally `qwen3.5:35b-a3b`). Same Zod validation and `{ ok: false }` fallback; mock mode stays the default and the verifier stays deterministic. Anthropic remains selected by `ANTHROPIC_API_KEY` when `CLAIMCHECK_LLM` is unset.
- **Original model choice: `qwen3.5:35b-a3b`** (MoE, ~3B active params, 22 GB download) for the DGX Spark (GB10, ~121 GiB unified memory). Measured: ~20 GiB resident with a 16k context, ~77 tok/s generation, ~2.5k tok/s prompt processing; draft ≈ 7 s, extraction ≈ 20 s, voice ≈ 7 s. Larger candidates (gpt-oss:120b 65 GB, qwen3.5:122b-a10b 81 GB, qwen3-coder-next 52 GB) were rejected because unified memory is shared with the OS and the other services on the box.
- **`/api/generate`, not `/api/chat`**: with Ollama 0.30.11 + qwen3.5, `think: false` on `/api/chat` silently disables the JSON-schema `format` constraint (the model then emits fenced JSON). `/api/generate` with `think: false` enforces it. A fenced-JSON fallback parse is kept in case a model/server combination ignores `format`.
- **120 s timeout for local calls** (vs 25 s hosted): the first call after idle loads the weights (~17 s).
- **First LLM-mode evaluation, `qwen3.5:35b-a3b`** (`eval-results/latest-llm.json`, local model, 0 failed calls): Main 47/47 (unchanged), Holdout A 15/15 (unchanged), **Holdout B 12/12 caught (mock: 8/12), 9/12 exact (mock: 6/12), 47/53 correct claims extracted (mock: 43/53)**, false positives 5/53 (mock: 4/53; new: "one-fifth off" → CONTRADICTS). The extra pass also raises unlabeled non-PASS flags (Main 0 → 38, Holdout A 0 → 5), i.e. it adds review noise; reported as-is, not tuned.
- **Model bake-off (2026-10-27) → default switched to `nemotron-3.5-lightning:30b`** (23.9 GiB loaded, needs Ollama ≥ 0.40). Four models that fit the memory budget were run one at a time on Main + Holdout A extraction plus the five demo scenarios' drafts and voice scoring. Holdout B was deliberately left out of the selection. The rules alone already catch every planted error on those two sets, so the comparison is about noise, drafts, speed and reliability:
  - `nemotron-3.5-lightning:30b`: 0 failed calls, extraction ≈ 8 s, 28 unlabeled flags, 0 Holdout A false positives, 7/87 draft claims not PASS, 48/51 Holdout A claims extracted.
  - `qwen3.5:35b-a3b`: 0 failed calls, extraction ≈ 13 s, 37 unlabeled flags, 1 false positive, 9/97 draft claims not PASS, 50/51 extracted.
  - `gpt-oss:20b`: 25 of 38 extractions and all 5 drafts returned "output truncated" (its reasoning can't be switched off), ≈ 62 s per call. Rejected.
  - `muse-glimmer:30b`: every call returned output that didn't match the schema, ≈ 42 s per call. Rejected; this may be a format-compatibility issue rather than model quality.
- **LLM-mode evaluation with `nemotron-3.5-lightning:30b`** (`eval-results/latest-llm.json`, 0 failed calls), run after the switch: Main 47/47, 1/190 false positives, unlabeled flags 22 (qwen: 38). Holdout A 15/15, 0/51 false positives. **Holdout B 12/12 caught (qwen: 12/12), 8/12 exact (qwen: 9/12), 45/53 correct claims extracted (qwen: 47/53), false positives 4/53 (qwen: 5/53).** Holdout B comes out about even between the two; the switch rests on speed, lower noise and cleaner drafts. Differences of one or two items are within run-to-run variation for an LLM. Reported as-is, not tuned.
- **LLM restricted-language claims must contain restricted wording** (`restrictedLanguageCues` in `data/lexicon.ts`, checked in `lib/llm/client.ts`, plus a prompt line saying taglines aren't claims). Found while preparing the demo in LLM mode: the model labelled subject-line taglines ("…, turned all the way up", "…, simplified") as superlatives, so the clean scenario escalated and the December-rates flow could never reach all-PASS. LLM-mode eval after the change: unlabeled flags Main 22 → 6, Holdout A 6 → 2, Holdout B 7 → 3, with no change to false positives or exact verdicts. Holdout B caught 12/12 → 11/12: the miss is a "hot tub" perk the model didn't extract this run (run-to-run variation; the check only touches restricted phrases). Both superlatives were still caught. In the EU scenario the LLM pass now adds one legitimate escalation, the comparison "for less" in the subject line, so the e2e test accepts one or more escalations there. Playwright timeouts were raised so the e2e suite also passes in LLM mode (16/16 in both modes).

