# ClaimCheck audit report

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
