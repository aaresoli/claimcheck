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
