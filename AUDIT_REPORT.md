# ClaimCheck audit report

Sections 0–5 preserve dated baseline and earlier-release evidence. Section 6 is the current Release 5 audit.

Audit of the existing POC against `SUPPLEMENT_BRIEF.md` §2 (Phase A), followed by before/after metrics once the
sponsor-feedback features (Phase B) were added. Every number here was produced by the commands listed, from committed
data; nothing is hand-entered.

## 0. Baseline (A0, before any supplement change)

Environment: WSL Ubuntu, Node 22.20.0, npm 11.7.0, branch `improvements/holdout-b-fixes` at `3369986`. No
`ANTHROPIC_API_KEY` is configured, so everything below ran in deterministic mock mode.

| Check | Command | Result |
|---|---|---|
| Unit tests | `npm test` | 155 / 155 passed (14 files) |
| Typecheck | `npm run typecheck` | 0 errors |
| Lint | `npm run lint` | 0 problems |
| Production build | `npm run build` | succeeded (one Turbopack tracing warning about `fs` reads in `lib/eval/load.ts`) |
| Evaluation | `npm run eval` | ran; numbers below |
| Routes | `next dev` + `curl` | 200 on `/`, `/review`, `/sources`, `/inbox`, `/evaluate` (all four sets), `/evaluate/blind`, `/evaluate/rubric`, `/how-it-works`, `/why`, `/api/eval?format=json|csv`; 404 on an unknown audit id and an unknown page (expected) |

### Baseline evaluation (mock mode)

| Set | Emails | Planted caught (primary, target ≥ 85%) | Exact verdict | False positives on correct claims | Provenance coverage (target 100%) |
|---|---|---|---|---|---|
| Main (24 planted + 6 controls) | 30 | 47 / 47 (100.0%) | 47 / 47 | 1 / 190 (0.5%) | 276 / 276 (100%) |
| Holdout A (used for tuning in M10a) | 8 | 15 / 15 (100.0%) | 15 / 15 | 0 / 51 (0.0%) | 68 / 68 (100%) |
| Holdout B (used for tuning in the holdout-B fixes) | 8 | 12 / 12 (100.0%) | 10 / 12 | 0 / 53 (0.0%) | 57 / 57 (100%) |
| Holdout C (written before the holdout-B fixes) | 8 | 14 / 15 (93.3%) | 14 / 15 | 0 / 45 (0.0%) | 65 / 65 (100%) |

Known baseline issues carried in from earlier work: the main-set false positive is TE-W09 "book by December 15"
(PARTIAL_COVERAGE, documented in `DECISIONS.md`); the Holdout C miss is HC-07 "dedicated concierge" (no trigger words,
so no claim is extracted). Human-study measures (blind test, review time, usefulness) have no data yet.

## 1. Phase A audit — items 1–17

Status legend: **Pass** = met as found · **Partial** = behavior largely right but a requirement (often its test or a
piece of content) was missing · **Fail** = not met. Every Partial was fixed in A1; the "Changed" column says how.

| # | Item | Status as found | Evidence | Changed in A1 |
|---|---|---|---|---|
| 1 | Three results with documented rules in a pure function, one test per rule | **Pass** | `lib/verify/decision-table.ts` (`decide(flags)`, first match wins); `tests/verify/decision-table.test.ts` (every row + pairwise precedence + purity); table rendered on `/how-it-works`, summarized in README | — (Phase B adds rows; see §2) |
| 2 | All three dates checked (publish↔send, booking↔booking, stay↔stay), inclusive, partial overlaps tested | **Pass** | `lib/scope/assess.ts` (`pointCoverage` for send date, `coverage` for booking/stay); `lib/dates.ts`; `tests/verify/dates-scope.test.ts` | Added `tests/audit/temporal.test.ts`: each dimension failing on its own (one day before/after each boundary), booking-window partial overlap at both ends, unbound windows, and the per-dimension check lines on the verdict |
| 3 | US mandatory-fee rule: price at a fee hotel without a total → ESCALATE | **Pass** | Rule 2 in `lib/verify/verify.ts` (`statesTotal`); `tests/verify/verify.test.ts` "FEE_DISCLOSURE"; scenario `w-destination-fee` in `tests/review/scenarios.test.ts`; eval: missing-fee mistakes 3/3 main | — |
| 4 | Region rules: EU guarantee/superlative → ESCALATE | **Pass** | `SRC-LEG-EU-UCPD` (`requiresLegalReview`); `tests/verify/verify.test.ts` "even a substantiated guarantee escalates in the EU"; scenario `eu-guarantee` | — (F11 makes region rule sets explicit) |
| 5 | Independence: checker re-extracts from the final text, never trusts drafter tags | **Pass** | `lib/pipeline.ts` `checkEmail(draft, campaign)` has no tag input; server actions re-check at check and approval time | Added `tests/audit/independence.test.ts`: extractor/verifier/pipeline import neither the generator nor the LLM client; a generated draft edited afterwards is caught although its tags still claim approved sources |
| 6 | No invention: fixes only use values from approved sources; test that fails on an absent value | **Partial** — behavior correct (`lib/verify/fix.ts`), and an existing test checked that cited sources are valid, but no test checked the *values* in a fix | `lib/verify/fix.ts`; `tests/verify/verify.test.ts` "replacement fixes only use approved…" | Added `tests/audit/no-invention.test.ts`: every replacement across all corpus sets, demo scenarios and injected errors must cite valid sources, and every amount, number, date part and link in it must come from those sources (or rate/package + mandatory fee); a negative control proves an invented `$149` or link is caught |
| 7 | Provenance: every result shows a source (or "no source found") and an owner; 100% test across the corpus | **Partial** — the harness reported 100% but no test asserted it | `lib/eval/harness.ts` `hasProvenance`; claim card shows "No source found" (`components/review/claim-card.tsx`); audit Markdown does too | Added `tests/audit/provenance.test.ts`: 100% across every corpus set and every demo scenario; sourceless verdicts are always NO_SOURCE and still name a known owner |
| 8 | Never sends: no email-sending code path; approval only exports | **Pass** | `approveAction` builds an audit record and HTML export only; footer + approval screen + audit statement say "ClaimCheck never sends email" | Added `tests/audit/never-sends.test.ts` (no mail API in app/lib/components/scripts/data, no mail package dependency) |
| 9 | Approval gate: blocked while any CLARIFY/ESCALATE is unresolved unless a logged written justification | **Pass** | Server-side check in `app/actions/review.ts`; UI disables the button (`components/review/approve-step.tsx`); override stored in the audit record and activity log; e2e "approval is locked" | Moved the rule into a pure `lib/review/gate.ts` (`approvalGate`, `MIN_JUSTIFICATION = 20`) used by both server and UI; `tests/review/gate.test.ts` |
| 10 | Sample data labeled in UI and data; text wordmarks only; PUBLIC citations real | **Partial** — the FTC fee-rule URL returned **HTTP 404** | Banner in `app/layout.tsx`; SAMPLE/PUBLIC badges; `data/config.ts` disclaimer; `public/` is empty (no logos), wordmark is text | Replaced the dead FTC URL with the FTC's official FAQ page for the same rule (verified live). Verified live: FTC substantiation policy statement, ASA homepage. EUR-Lex returns an empty page to automated fetchers (not a 404); the URL is the EU's official ELI identifier for Directive 2005/29/EC, so it stays PUBLIC |
| 11 | "Why" evidence accurate and modest, incl. ~66% franchised / ~32% managed | **Partial** — the ownership split was missing (page said only "most hotels are franchised"); ASA wording was vaguer than the rulings | `app/why/page.tsx` | Added "roughly 66% franchised and 32% managed (Marriott 2025 Form 10-K, approximate)"; ASA card now says the starting prices applied to too few rooms or dates. Air Canada, Pennsylvania $225,000 (2023) and FTC (May 2025) cards were already accurate |
| 12 | 24 planted-mistake emails with ground truth (spans, error type, expected result) | **Pass** | `data/corpus/main/{emails,truth}`; `tests/eval/corpus.test.ts` (24 planted, 12 per brand, spans resolve) | — |
| 13 | ≥ 6 clean control emails | **Pass** | `CTL-W1..3`, `CTL-C1..3`; corpus test | — |
| 14 | No overfitting: no logic references corpus IDs or exact strings; grep test | **Pass** | `tests/eval/anti-overfitting.test.ts` (IDs + long strings under `/lib`) | Broadened: the ID check now covers `lib`, `app`, `components`, `scripts` and `data` (outside the corpus), and every corpus set is picked up automatically (`tests/helpers.ts` `allCorpusItems`) |
| 15 | Evaluation from CLI and UI; numbers computed, not hard-coded | **Partial** — metrics were computed, but some counts on pages were hard-coded ("in 30 emails", "48 versioned sources", "38 emails", "24 … + 6 …") | `npm run eval` (`scripts/eval.ts`); "Run evaluation" on `/evaluate` (`app/actions/eval.ts`) | Counts now come from the data (`app/page.tsx`, `app/how-it-works/page.tsx`, `app/evaluate/page.tsx`). Baseline metrics recorded in §0 |
| 16 | Works offline with no key; LLM mode falls back on errors/timeouts | **Pass** | `lib/llm/client.ts` (`structured()` maps refusals, truncation, auth, rate limits, timeouts to `{ok:false}`); `tests/review/llm-fallback.test.ts` (no key) | Added `tests/review/llm-network-fallback.test.ts`: a local server that never answers → the client reports "timed out" and drafting falls back to the template generator with a visible note |
| 17 | Tests, typecheck and build pass; every route renders | **Pass** | §0 table | Re-verified after the fixes: 180/180 tests, typecheck, lint, build, all routes 200 |

**Phase A result:** 0 Fail, 5 Partial (6, 7, 10, 11, 15) fixed, 12 Pass (several with strengthened tests). Tests went
from 155 to 180. Evaluation numbers are unchanged by Phase A (no extractor or verifier logic changed).

## 2. Phase B — sponsor feedback implemented

Each item is mapped to files, pages and tests in `FEEDBACK_TRACE.md`. The audit items that Phase B touched still hold:
the decision table grew from 10 to 15 rows (every row unit-tested; legal rows still first); the no-invention test now
also covers sentence-level fixes and repository links; provenance stays 100% on every set (placeholders count as an
explicit "no source found"); and approval is hash-locked to the exact checked text.

## 3. Before / after (B9, mock mode)

Produced by `npm run eval` and printed with `npx tsx scripts/metrics-table.ts` (committed `eval-results/latest.json`).
"Before" is the A0 baseline (§0) or, for corpus v2, the run recorded before its detectors existed
(`eval-results/baseline-v2-before-detectors.json`). Holdout v2 is new: it has one run, reported as-is.

| Set | Emails | Planted caught — before | Planted caught — after (target ≥ 85%) | Exact verdict — after | False positives — before → after | Provenance — after (target 100%) | Correct claims extracted — after |
|---|---|---|---|---|---|---|---|
| Original corpus | 30 | 47 / 47 (100%) | 47 / 47 (100%) | 47 / 47 | 1 / 190 → 1 / 190 (0.5%) | 276 / 276 | 190 / 190 |
| Corpus v2 | 11 | 6 / 13 (46.2%) | **13 / 13 (100%)** | 13 / 13 | 1 / 69 → 0 / 69 | 88 / 88 | 69 / 69 |
| Original + v2 combined | 41 | — | 60 / 60 (100%) | 60 / 60 | — → 1 / 259 (0.4%) | 364 / 364 | 259 / 259 |
| Holdout A | 8 | 15 / 15 | 15 / 15 (100%) | 15 / 15 | 0 / 51 → 0 / 51 | 68 / 68 | 49 / 51 |
| Holdout B | 8 | 12 / 12 | 12 / 12 (100%) | 10 / 12 | 0 / 53 → 0 / 53 | 57 / 57 | 43 / 53 |
| Holdout C | 8 | 14 / 15 | 14 / 15 (93.3%) | 14 / 15 | 0 / 45 → 0 / 45 | 65 / 65 | 45 / 45 |
| **Holdout v2 (fresh, first run)** | 8 | — | **15 / 15 (100%)** | 15 / 15 | — → **4 / 54 (7.4%)** | 75 / 75 | 54 / 54 |

How to read these honestly:

- **The original and older holdout sets did not move.** The supplement's verifier changes added no regressions and no
  improvements on them. The one main-set false positive (a "book by December 15" date inheriting a promotion's partial
  coverage) and the Holdout C miss ("dedicated concierge", no trigger words) remain, as documented before.
- **Corpus v2 went from 6/13 to 13/13** with every catch on the exact expected reason code. It was written before the
  detectors and then used to verify them, so 100% is an optimistic number, not a generalization estimate.
- **Holdout v2 is the freshest estimate**: written after the detectors, phrased differently, committed before its first
  run, never tuned. It caught 15/15 with exact reasons. Its 4 false positives (plus 1 unlabeled flag) all come from one
  email whose campaign stays begin one day before the promoted offer's stay window. On inspection the verifier's
  CLARIFY / PARTIAL_COVERAGE is correct under the temporal-authority rules and the annotation is wrong; the committed
  holdout was not edited and the number stands as reported.
- **All sets are optimistic in one shared way**: the same team wrote every corpus and the extractor. A holdout written
  blind by a teammate is still the next honest check.

| Target (committed test plan) | Result |
|---|---|
| Planted mistakes caught ≥ 85% | Met on every set (lowest: Holdout C 93.3%) |
| Results showing source and owner 100% | Met on every set |
| Reviewers tell W from Courtyard ≥ 80% | **Not run yet** — the blind test is built (`/evaluate/blind`); no human sessions recorded |
| Review time ≤ 5 min | **Not run yet** — timer and storage built; no timed human reviews recorded |
| Usefulness ≥ 4 / 5 | **Not run yet** — survey after each approval is built; no ratings recorded |
| Fabrication stress test (F6c) | **Not run yet: requires an API key** — harness, CLI (`npm run eval:fabrication`) and page are built; no numbers exist |

Test suite: 155 unit tests at baseline → 259; Playwright 16 → 22 (new: edit-after-check, owner SLA auto-escalation,
`/brand`, `/data-sources`, the new evaluation tabs). Typecheck, lint and build pass.

## 4. Final refinement (Oct 22, 2026, mock mode)

Scope: a Marriott-scale authority registry (72 → 131 sources, 3 → 4 hotels, 7 → 11 legal rules, a claim
substantiation file), seven generic logic changes, email-level compliance checks and a UI pass. Details and
rationale in `DECISIONS.md` ("Final refinement"). Every change was diffed claim by claim against all corpus sets with
`scripts/verdict-snapshot.ts`; no corpus file was edited.

| Set | Caught (before → after) | Exact verdict | False positives (before → after) | Source + owner |
|---|---|---|---|---|
| Original corpus | 47/47 → 47/47 | 47/47 | 1/190 → **0/190** | 276/276 |
| Corpus v2 | 13/13 → 13/13 | 13/13 | 0/69 → 0/69 | 88/88 |
| Original + v2 | 60/60 → 60/60 | 60/60 | 1/259 → **0/259** | 364/364 |
| Holdout A | 15/15 → 15/15 | 15/15 | 0/51 → 0/51 | 68/68 |
| Holdout B | 12/12 → 12/12 | 10/12 | 0/53 → 0/53 | 58/58 |
| Holdout C | 14/15 → **15/15** | 14/15 → 15/15 | 0/45 → 0/45 | 66/66 |
| Holdout v2 | 15/15 → 15/15 | 15/15 | 4/54 → **3/54** | 75/75 |

The six claim-level differences, all explained in `DECISIONS.md`: TE-W09 "by December 15" PASS (date claims judged on
their own window) and "January stays" ESCALATE instead of CLARIFY (still the caught planted mistake); HC-07 "concierge"
CLARIFY / NO_SOURCE (the previously missed fabricated service, now in the fact-sheet vocabulary — so Holdout C is not
unseen for that item); HB-02 "concierge" PASS (unlabeled; the W has a concierge-style desk); HV-08 two "live DJ" claims
PASS (the W fact sheet now lists its DJ programming).

Test suite: 259 → 283 unit tests; Playwright 22 → 24 (new: missing opt-out locks approval until fixed; grouped
registry). Typecheck, lint, build, `npm run eval` and every route pass. The human-study targets and the fabrication
stress test are still **not run** (they need people and an API key).

## 5. Release 4 (Oct 28, 2026, mock mode) — temporal authority over time, evidence quality

Scope: send-window analysis, approved-email drift monitoring with impact previews, a hash-chained audit trail, a
decision trace on every verdict, a dry-run integration API, and an evaluation upgrade (Wilson intervals, first runs from
git, ablation, mutation/metamorphic testing). Details in `DECISIONS.md` ("Release 4"); write-up in
`docs/TECHNICAL_REPORT.md`.

**Corpus verdicts: unchanged.** Every logic change was diffed claim by claim (`scripts/verdict-snapshot.ts`) against the
pre-release snapshot: 0 claim-level differences, so every number in §4 still holds. The two generic extractor fixes
(a comparison pattern; a safety-net rule for "access to our <facility>") changed no corpus verdict.

**The same numbers, with their uncertainty (Wilson 95%):**

| Set | Caught | 95% CI | False positives | 95% CI |
|---|---|---|---|---|
| Original corpus | 47/47 | 92.4–100% | 0/190 | 0–2.0% |
| Corpus v2 | 13/13 | 77.2–100% | 0/69 | 0–5.3% |
| Holdout A | 15/15 | 79.6–100% | 0/51 | 0–7.0% |
| Holdout B | 12/12 | 75.8–100% | 0/53 | 0–6.8% |
| Holdout C | 15/15 | 79.6–100% | 0/45 | 0–7.9% |
| Holdout v2 | 15/15 | 79.6–100% | 3/54 | 1.9–15.1% |
| **All six** | **117/117** | **96.8–100%** | **3/462** | 0.2–1.9% |

**New evidence:**

| Measure | Result |
|---|---|
| First contact (each fresh set's first run, from git) | 37/57 (64.9%; 51.9–76.0%) — A 11/15, B 8/12, C 3/15, v2 15/15 |
| Ablation, pooled | full 117 · time-blind 108 · place-blind 96 (FP 3 → 23) · status-blind 113 · no legal rule sets 113 (exact 115 → 94) · no safety net 117 · value-only grounding 72 (61.5%) |
| Mutation (DIR, non-equivalent) | baseline 840/1092 (76.9%) → after two generic fixes 977/1092 (89.5%; 87.5–91.2%) |
| Held-out mutation text (written before the fixes) | superlative wording 27/73 → 27/73; facility words, same frame 9/73 → 73/73; new sentence frames 4/73 → 4/73 |
| Metamorphic invariance (INV) | 193/193 rewordings keep their verdicts |
| E8: risk wording inside a backed sentence (pre-registered, `bb6111a` → `ef1b54c`) | development 18/73 → 73/73; held-out wording 24/73 → 61/73 (83.6%); held-out position 0/73 → 46/73 (63.0%); neutral control 73 → 64/73 kept on the first run ("feel free"; 73/73 after a post-hoc idiom exclusion) |
| Mutation after E8 (DIR, non-equivalent) | 1157/1311 (88.3%; 86.4–89.9%) · INV 266/266 |

Reading: the verifier is precise and each verification layer is necessary; extraction is the weak link on unseen
phrasing. Rule fixes that add words generalize only along the axis they were designed on; the E8 fix, which changed
where the safety net looks, carried over to held-out text within its vocabulary.

E8 corpus effect: one new unlabeled flag on Holdout A (the inclusion promise inside the planted fabricated cabana
sentence); every catch rate and false-positive count unchanged. Pre-flight while drafting (E7) adds no verifier logic.

Test suite: 295 → 339 unit tests (37 files), including brute-force equivalence of the send-window sweep, decision-trace
consistency on 600+ verdicts, and tests that fail if the committed ablation or mutation results stop reproducing.
Playwright 25 → 32 (new: send window, approved-email drift and tamper, integration API, axe on `/approved`,
`/research`, `/api-docs` and a drifted approval). Typecheck, lint and build pass.

## 6. Release 5 audit (November 4, 2026)

**Implemented controls.** The checker now covers audience-limited benefits, regional "from" prices, mandatory-fee
totals, offer periods, postal addresses, partner rights and protected marks. The review flow has server-enforced demo
persona scopes, a franchise submission and revision queue, record-owner re-verification, cross-hotel rollout checks,
exact-text approval, a pre-send API, drift monitoring and a printable audit. The audit chain uses HMAC when
`CLAIMCHECK_AUDIT_KEY` is configured or its local runtime key is present. Security headers, optional API credentials,
request limits, rate limits and CI checks are in place. See `PROGRESS.md` and `DECISIONS.md` for implementation and
boundary details.

| Current evidence | Rules-only sample mode | Local Ollama LLM extraction |
|---|---:|---:|
| Distinct corpus emails | 101 | 101 (0 failed calls) |
| Planted mistakes caught | 152/152 | 152/152 |
| Expected severity / expected policy reason | 150/152 · 149/152 | 150/152 · 149/152 |
| Annotated correct claims extracted | 593/608 | 597/608 |
| False positives on annotated correct claims | 5/608 | 6/608 |
| Verdicts with source or explicit no-source and owner | 853/853 | 889/889 |
| Unlabeled non-PASS flags | 7 | 35 |

The LLM file records provider `ollama` and model `nemotron-3.5-lightning:30b`. The 101-email LLM comparison is on
mostly development-used sample corpora. It found four additional annotated correct claims, with one more false
positive and 28 more unlabeled flags, and did not improve planted-mistake recall. No production recall or precision
claim follows from these figures.

**First-run evidence.** Earlier fresh-phrasing holdouts caught 37/57 planted issues before later tuning; sets testing
new error types caught 16/42 before their detectors or rule changes. Holdout J was authored by Codex after the current
checker, committed at `f1070a9` before its first evaluation and scored without tuning: 6/6 planted mistakes caught,
6/6 with expected severity, 5/6 with expected policy reason, 0/28 false positives. The breakfast claim was blocked by
audience eligibility rather than the annotated property-fact contradiction. This is eight synthetic emails, not an
independent human blind set. The result is preserved in `eval-results/first-run-j.json` and its protocol in
`docs/HOLDOUT_J_PROTOCOL.md`.

**Deployment boundary.** This is a university prototype using fictional hotels, sample authority records, an openly
switchable persona cookie and local JSON state. A live pilot requires trusted SSO, a transactional database and
durable audit key storage, real source and email-platform connectors, and an external security and privacy review.
The system does not send emails. The proposed Phase 2/3 review gates are unmet because earlier held-out first-run
catch rates are below their targets and no human agreement is measured. A teammate-written blind Holdout D, real
drafts, hosted-model and fabrication tests, voice calibration and timed reviewer study remain open. Do not interpret
the post-fix 152/152 result as proof of enterprise readiness.
