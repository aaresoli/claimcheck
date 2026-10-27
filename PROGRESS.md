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
- Post-M10: optional local LLM provider (Ollama, `CLAIMCHECK_LLM=ollama`). A four-model bake-off switched the default from `qwen3.5:35b-a3b` to `nemotron-3.5-lightning:30b`; LLM-mode eval in `eval-results/latest-llm.json` (Holdout B 12/12 vs 8/12 mock). See DECISIONS.md.
