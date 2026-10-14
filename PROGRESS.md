# Progress

Milestone checklist from `BUILD_BRIEF.md` §3. Each checked milestone has passed typecheck, tests and build, and is committed.

- [x] **M0 Scaffold** — Next.js + TS + Tailwind + Vitest, scripts, layout, nav, sample-data banner, README skeleton
- [x] **M1 Domain + data** — Zod schemas, owners, brands, properties, sources, legal rules, data validation tests
- [x] **M2 Scope + verifier** — source selection, decision table (pure function), tests for every row + date edge cases
- [x] **M3 Test corpus + ground truth** — 24 planted-error + 6 clean emails, committed before extractor finalization
- [x] **M4 Extractor + evaluation harness (CLI)** — `npm run eval` → metrics table + `eval-results/latest.json`
- [x] **M5 Review workspace UI** — 5-step `/review` flow, inline highlights, claim cards, scenarios, approval gate, exports, timer
- [x] **M6 Sources registry + Owner inbox** — runtime overrides, closed loop (clarify → owner approves → re-check passes)
- [x] **M7 Evaluate page + human study tools** — dashboard, blind brand test, survey, CSV/JSON export, holdout set
- [x] **M8 Overview, How it works, Why + optional LLM mode + Playwright smoke test**
- [x] **M9 Polish** — consistency, empty/error states, a11y, performance, README, DEMO_SCRIPT.md
- [x] **M10 If time remains** — generic extractor improvements (before/after logged), more scenarios, print audit, Dockerfile

## Notes
- M10: generic extractor iteration with before/after logged (M10a), fresh Holdout B written and reported as-is (M10b), Dockerfile. Print-friendly audit was already built in M5.
- Final verification: clean clone → `npm install`, `npm test`, `npm run typecheck`, `npm run build`, `npm run eval` all succeed; `npm run test:e2e` 16/16.
- Post-M10 (branch `improvements/holdout-b-fixes`): Holdout C (8 emails) written and committed before any change; generic fixes for the Holdout B failure modes plus an unreviewed-sentence safety net. Mock-mode results: main 47/47 (1 FP), Holdout A 15/15, Holdout B 12/12 (was 8/12, FP 4→0), Holdout C 14/15 (was 3/15, 0 FP). Verified: `vitest` 154/154, `tsc`, `next build`, eval, Playwright e2e 16/16. Docker build still untested (Docker Desktop's WSL integration is not enabled). LLM mode is not measured (no API key); `CLAIMCHECK_MODEL=claude-opus-5-5` is documented.
