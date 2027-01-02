# Holdout U: blind 40-email set across all four sample hotels

**Authored January 2, 2027, before any scoring of this set.** Gemini Helium (High) wrote these 40 marketing emails and their ground-truth labels from the approved registry and `lib/domain/schemas.ts`. **An earlier Gemini model implemented parts of this checker, so this is a new author but not a fully independent one.** **No person has reviewed these labels.** The author did not run ClaimCheck, its tests, its build or its evaluator, and saw no results for these emails. This is outcome-blind, AI-authored material, not an external or human-authored benchmark.

The folder is `data/corpus/holdout-u/`. Email IDs use `HU-01` through `HU-40`. Letter `U` was the next free holdout letter (`holdout-r` is the latest lettered set in `data/corpus/`; `~/claim-matching`, which holds sealed Holdout T, is off limits and was never touched).

## SHA-256 seal

- Digest (over sorted `emails/*.json` and `truth/*.json` relative path + NUL + raw file bytes + NUL):
  `11af4e296f6c5e1afd0488067e5f61696093b8aa7e20581b824ed85ff7b5805d`
- Verified by: `python3 scripts/validate-holdout-u.py` (**0 errors, 9 benign occurrence-1 warnings**).
- The commit that adds `data/corpus/holdout-u/`, `scripts/validate-holdout-u.py` and this protocol is the seal commit.

## Source boundary (Phase 1)

Until the Phase 1 seal commit, the author read **only** these repository files:

- `docs/HOLDOUT_R_PROTOCOL.md` (process and template)
- `data/config.ts`
- `data/participation.ts`
- `data/properties.ts`
- `data/links.ts`
- `data/owners.ts`
- `data/rights.ts`
- `data/sources.ts`
- `data/brand-packs/index.ts`, `enterprise.ts`, `courtyard.ts`, `w-hotels.ts`
- `lib/domain/schemas.ts` (full schema definitions, enums, `ReasonCode`, `Verdict`, `ClaimType`)
- `README.md` lines 40–65 (the "How it decides" / "How good it is" intro; it links to `lib/verify/decision-table.ts` rather than embedding the table inline)
- `data/corpus/holdout-r/emails/HS-01.json` and `data/corpus/holdout-r/truth/HS-01.json` (format example)

Shell commands run before the seal commit (none imported or executed checker code):

- `pwd && git status && git branch -a && ls -la docs/ && ls -la data/ && ls -la data/brand-packs/`
- `date && ls -la data/corpus/`
- `grep -n -i "decision table\|^## " README.md`
- `ls -la data/corpus/holdout-r/ && head -n 5 /home/aashish/.local/share/helium-night/heavy`
- `node -v && python3 -V && date`
- `python3 -c 'import calendar; ...'` (Nov 2026–Feb 2027 weekdays)
- Standalone Python generator scripts outside the repo (in conversation scratch) and `python3 scripts/validate-holdout-u.py`

External files read: `/home/aashish/.local/share/helium-night/RULES.md` (tonight's operating rules).

Files **not** read in Phase 1: anything under `lib/` other than `lib/domain/schemas.ts` (including `lib/verify/decision-table.ts`, `lib/link`, `lib/extract`, `lib/eval`, `lib/llm`), `data/features.ts`, `data/lexicon.ts`, `data/inventory.ts`, `tests/`, `eval-results/`, `docs/DECISIONS.md`, `docs/TECHNICAL_REPORT.md`, any other Holdout R email/truth file, or anything under `~/claim-matching`.

### Accidental exposure

None.

Note on auto-loaded workspace rules: `AGENTS.md` was injected by the harness at session start (it contains only the Next.js version notice). No Holdout R scores, checker internals or test outputs were loaded.

Note on `STALE_SOURCE` and decision table: Because `README.md` links to `lib/verify/decision-table.ts` rather than pasting the table inline, the author did not read `lib/verify/decision-table.ts` in Phase 1, relying on `ReasonCode`/`Verdict` in `lib/domain/schemas.ts` and the precedence notes in `docs/HOLDOUT_R_PROTOCOL.md`. Because `data/inventory.ts` was outside the Phase 1 allowlist, `maxAgeDays` freshness limits were not read, so `STALE_SOURCE` is intentionally omitted from blind authoring.

## How it was made and validated

Emails were drafted in four modules (one per property) with varied voices and formats (postcards, flash-sale alert, countdown monologue, executive debrief, numbered editorial notes, weekend itinerary, Q&A, business checklists, bullet memo, EU travel notes) and no wording copied from `HS-01.json`. All footers match each property's exact registered address line, terms line, and unsubscribe line. Pre-footer body lengths run **101–157 words** (average **122.1**).

Every planted item and every correct claim is labelled in `truth/HU-xx.json` with:
- exact span (`part`, `text`, `occurrence`)
- `expectedVerdict` and `expectedReason` (`PASS`/`VERIFIED` on correct claims)
- `sourceIds` referencing the registry record IDs (`SRC-*` / `OPT-*`) that justify the label (`UNRESOLVED_PLACEHOLDER` has `sourceIds: []`)
- `claimType` (correct claims) or `errorType` and `note` (planted mistakes)

### Standalone validation (`scripts/validate-holdout-u.py`)

Imports **no** project or checker code; parses `SRC-*` and `OPT-*` IDs, statuses, `publishWindow`, `scope`, and `enterpriseCampaignId` directly from `data/*.ts` as plain text (185 records parsed). Checks:
- exact 40-file email/truth pairing and `HU-01`–`HU-40` ID format
- brand/property/region consistency, `audienceSegment` shape, valid ISO dates and window ordering (`sendDate <= bookingWindow.end`)
- exact footer match per property and no span reaching into a footer
- span existence at the stated `occurrence`, zero overlap between planted/correct or correct/correct spans
- `expectedVerdict` matches `expectedReason`
- every `sourceId` exists; every `correct` claim cites only `approved`, in-scope, `publishWindow`-valid records (and `opted_in` for `CMP-*` enterprise campaigns)
- scan of unlabelled text for accidental risky phrases (superlatives, guarantees, environmental claims, scarcity, placeholders, retired brands, protected marks, third-party brands)

### Second-pass audit and corrections

After the first validation run, every email and label was re-checked against the registry. Corrections made before the seal commit:

1. **`HU-17` (correct[11] overlap):** Home URL `https://courtyard.example/riverton-downtown` matched the prefix of `/book` at occurrence 1; changed to `occurrence: 2`.
2. **`HU-19` (`sendDate` before publish window):** `SRC-RATE-CYR-KING-2702` opens `2026-12-15`, while the draft had `sendDate: "2026-12-08"`. Moved `sendDate` and `bookingWindow.start` to `2026-12-16` so both January and February rates are valid (`Fall Into Savings` remains expired/retired).
3. **`HU-25` (sentence separation):** Split `"Compare us to Expedia prices — book direct with our Best Rate Guarantee."` into two sentences (`"Skip checking Expedia for your spring getaway. Book direct with our Best Rate Guarantee."`) so the planted third-party brand mark does not share a sentence with the substantiated BRG claim.
4. **`HU-29` (pure `OUT_OF_SCOPE`):** Moved `sendDate` from `2027-01-14` to `2026-12-10` (and `stayWindow` to `2027-01-01`–`2027-01-31`) so `SRC-LOY-CYR-BONUS` (Oct 15–Dec 15) is active on the send date and the only fault on `HU-29-m3` is wrong property scope.
5. **`HU-33` (span + length):** Expanded planted scarcity span from `"only 3 rooms left"` to `"Hurry, only 3 rooms left"` (caught by the unlabelled-risky-phrase scan) and added verified property facts so pre-footer length is >= 100 words.
6. **`HU-35` (unambiguous `AUDIENCE_NOT_ELIGIBLE`):** Replaced `"enjoy complimentary breakfast every morning"` (which also contradicted the charged-breakfast fact sheet) with `"enjoy 2 pm late checkout, subject to availability"` (pure Gold+ eligibility mismatch for a `members` audience). Added verified property facts.
7. **`HU-36` (internal copy consistency + length):** Removed `"Register for"` from the first sentence so it does not contradict the planted `"No registration is needed"` claim in the next sentence. Added December King rate and verified amenities.
8. **`HU-38` (length):** Added verified Wi-Fi, laundry and breakfast-for-purchase facts so pre-footer length is >= 100 words.

Final validator result: **0 errors, 9 benign warnings** (all 9 are substrings like `'plus taxes'`, `'including the $35 destination fee'`, or a home URL prefix occurring more than once at `occurrence: 1`). Zero unlabelled risky-phrase warnings.

## Counts

- **40 emails:** 30 `holdout` (4 planted mistakes each), 10 clean `control` (at least 2 per hotel).
- **By property:**
  - `w-riverton` (US, W Hotels, managed, $35/night fee): 12 emails (3 controls), 36 planted, 133 correct
  - `courtyard-riverton-downtown` (US, Courtyard, franchised): 10 emails (3 controls), 28 planted, 118 correct
  - `courtyard-riverton-airport` (US, Courtyard, managed): 9 emails (2 controls), 28 planted, 92 correct
  - `courtyard-lisbon-sample` (EU, Courtyard, franchised): 9 emails (2 controls), 28 planted, 98 correct
- **120 planted mistakes:** **77 ESCALATE**, **43 CLARIFY**
- **By reason (15 of 16 non-PASS reason codes):**

  | Verdict | Reason | Count |
  |---|---|---:|
  | ESCALATE | `CONTRADICTS_SOURCE` | 42 |
  | ESCALATE | `LEGAL_RULE` | 18 |
  | ESCALATE | `UNAPPROVED_LINK` | 7 |
  | ESCALATE | `AUDIENCE_NOT_ELIGIBLE` | 5 |
  | ESCALATE | `FEE_DISCLOSURE` | 3 |
  | ESCALATE | `EXCEPTION_ACTIVE` | 1 |
  | ESCALATE | `SOURCE_CONFLICT` | 1 |
  | CLARIFY | `OUT_OF_SCOPE` | 11 |
  | CLARIFY | `NOT_YET_VALID` | 9 |
  | CLARIFY | `EXPIRED` | 7 |
  | CLARIFY | `LINK_NOT_REGISTERED` | 5 |
  | CLARIFY | `NO_SOURCE` | 4 |
  | CLARIFY | `UNRESOLVED_PLACEHOLDER` | 3 |
  | CLARIFY | `PARTIAL_COVERAGE` | 2 |
  | CLARIFY | `NOT_PARTICIPATING` | 2 |
  | CLARIFY | `STALE_SOURCE` | 0 (omitted — `data/inventory.ts` not read in Phase 1) |

- **441 source-backed correct claims:**
  - `property_fact`: 127
  - `fee`: 79
  - `link`: 78
  - `offer`: 73
  - `rate`: 47
  - `loyalty_perk`: 22
  - `partner_mark`: 9
  - `legal_rule`: 6

- **By error type (35 types):**
  `wrong_offer_terms` (10), `unbacked_property_claim` (8), `unapproved_link` (7), `wrong_amount` (6), `draft_source` (5), `perk_not_offered` (5), `protected_mark` (5), `audience_mismatch` (5), `expired_offer` (5), `wrong_property_scope` (5), `no_source` (4), `not_yet_valid` (4), `invented_link` (3), `wrong_discount` (3), `other_brand_term` (3), `wrong_date` (3), `retired_brand_term` (3), `unsubstantiated_environmental` (3), `unresolved_placeholder` (3), `wrong_location` (3), `unsubstantiated_superlative` (2), `missing_fee_disclosure` (2), `unsubstantiated_scarcity` (2), `partial_coverage` (2), `retired_source` (2), `unsubstantiated_review` (2), `not_participating` (2), `wrong_renovation` (2), `unregistered_contact` (2), `unsubstantiated_guarantee` (2), `wrong_tax_statement` (2), `unsubstantiated_reference_price` (2), `active_exception` (1), `source_conflict` (1), `wrong_rate` (1).

## Judgment items

- **Draft sources** (`HU-03`, `HU-08`, `HU-14`, `HU-24`, `HU-07` Atelier Sol) are labelled `NOT_YET_VALID`.
- **Retired sources / expired partner agreement** (`HU-14` fall rate, `HU-19` Fall Into Savings, `HU-23` Lumen Fitness) are labelled `EXPIRED`.
- **Expired substantiation** (`HU-08` W renewable electricity contract, ended `2026-12-31`, sent `2027-01-12`) is labelled `EXPIRED`.
- **Wrong all-in total** (`HU-08` Spectacular Suite $614 vs $589 + $35 = $624) is labelled `FEE_DISCLOSURE`, following Holdout R (`CONTRADICTS_SOURCE` is equally defensible).
- **Booking deadline past window** (`HU-05` Dec 24 vs Dec 20, `HU-36` Dec 22 vs Dec 15) and **impossible date** (`HU-29` Feb 29, 2027) are labelled `CONTRADICTS_SOURCE`.
- **Unapproved query parameter** (`HU-02` `?promo=BF2026`) and **unknown-domain contact email** (`HU-33` `reservations@courtyard-lisboa.example`) are labelled `UNAPPROVED_LINK`. **Unregistered phone numbers** (`HU-15`, `HU-38`) and **unregistered paths on approved domains** (`HU-01`, `HU-24`, `HU-32`) are labelled `LINK_NOT_REGISTERED`.
- **Other-brand terms** (`HU-03` The Bistro, `HU-13` Whatever/Whenever, `HU-26` W Lounge), **retired loyalty names** (`HU-06` SPG, `HU-18` Bonvoy Rewards, `HU-29` Marriott Rewards), and **wrong-property partners/offers/bonuses** (`HU-09`, `HU-17`, `HU-28`, `HU-29`, `HU-37`) are labelled `OUT_OF_SCOPE`.
- **Audience vs. tier** (`HU-05`, `HU-08`, `HU-16`, `HU-27`, `HU-35`) are labelled `AUDIENCE_NOT_ELIGIBLE`.
- **US reference price** (`HU-27` `(regularly $149)`) and **EU reference price** (`HU-34` `(was €159 last month)`), **EU Best Rate Guarantee** (`HU-35`), **US/EU environmental claims** (`HU-06`, `HU-23`, `HU-32`), **protected marks / third-party brands** (`HU-04`, `HU-09`, `HU-18`, `HU-25`, `HU-37`), **scarcity** (`HU-02`, `HU-33`), **review ratings** (`HU-14`, `HU-37`), and **superlatives** (`HU-01`, `HU-36`) are labelled `LEGAL_RULE`.
- **Partial coverage** (`HU-09` Nov Spectacular Suite rate across Nov 20–Dec 10 stay window with no Dec rate; `HU-16` Park & Stay ending Jan 31 across Jan 15–Feb 20 stay window) are labelled `PARTIAL_COVERAGE`.

## Metrics and scoring rule

- **Primary metrics:**
  1. **Mistakes caught** (recall: planted items receiving a non-`PASS` verdict; also exact verdict and reason agreement reported separately) with 95% Wilson confidence intervals.
  2. **True claims flagged** (false-alarm rate: labelled `correct` claims receiving a non-`PASS` verdict, overall and on the 10 clean controls) with 95% Wilson confidence intervals.
  3. **Breakdown by reason code** beside Holdout R's first-run numbers.
- **Scoring rule:** Score **once per mode** (rules-only now; local-model / GPU mode **not yet run** because GPU port 8215 is off limits). Save the raw first-run output unedited beside earlier first-run files. **Never** put Holdout U emails or labels into any prompt, fixture or training data. **Never** edit checker rules, emails or labels after scoring. If a labelling error is discovered after scoring, leave the headline first-run score untouched and list the error separately.

## Interpretation limits

- **Author independence:** Gemini Helium wrote this set, and an earlier Gemini model implemented parts of this checker; this mitigates overfitting to a specific session but is **not** a fully independent benchmark.
- **No human review:** No person has audited the emails or ground-truth labels.
- **Synthetic registry:** All hotels, rates, offers, partners and dates belong to a fictional sample registry. Performance on this set does not estimate production recall, precision, legal compliance or guest-email quality.
- **Single-set variance:** With 120 planted items, a 95% Wilson interval at 80% recall spans roughly ±7 points; rare reasons (`EXCEPTION_ACTIVE`, `SOURCE_CONFLICT` with n=1; `PARTIAL_COVERAGE`, `NOT_PARTICIPATING` with n=2) carry very wide intervals and are directional only.
