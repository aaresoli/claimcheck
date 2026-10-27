# ClaimCheck

**Temporal authority checks for brand marketing emails — POC**

MSIS Capstone (Indiana University, Kelley) · Sponsor: Accenture · Target: Marriott International
Team: Aahan Bajaj, Toluwalase Iyelolu, Sphoorthi Malladad, Aashish Solipuram (technical lead)

> **Sample data for a university capstone — not Marriott data or systems.** ClaimCheck never sends email.

Making AI *sound* like a brand is the easy part. The hard part is making sure **every factual claim** in a marketing
email (price, fee, offer, loyalty perk, hotel fact) is backed by an approved source that applies to **this hotel and
region** and is **valid on the send, booking and stay dates** — what the team calls *temporal authority*.

ClaimCheck extracts every claim from a promo email and checks it against an **authority registry**. Each claim gets
exactly one result, always with its source and owner:

| Result | Meaning | Example |
|---|---|---|
| **PASS** | Current, approved, in-scope source and the value matches | A confirmed Courtyard November rate |
| **CLARIFY** | Missing, expired or not-yet-valid information → routed to that claim type's owner | December rates not set yet |
| **ESCALATE** | Conflicting sources, a contradiction, or a legal rule → a person decides | "Lowest price guaranteed" in the EU |

A human always makes the final send decision; the app only exports an approved draft plus an audit record.

---

## Quick start

Requirements: Node.js ≥ 20 (developed on Node 22) and npm. No API key, database or network access is needed.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Everything works offline in deterministic **mock mode**.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build && npm start` | Production build and server (fastest for a live demo) |
| `npm test` | 137 unit tests (Vitest): data, decision table, verifier, extractor, scenarios, corpus, anti-overfitting |
| `npm run typecheck` | TypeScript strict check |
| `npm run lint` | ESLint |
| `npm run eval` | Evaluation harness over the test corpus → prints metrics, writes `eval-results/latest.json` |
| `npm run eval -- --llm` | Same, plus an LLM-assisted run (needs a key or local Ollama) → `eval-results/latest-llm.json` |
| `npm run test:e2e` | Builds, then runs 16 Playwright smoke + axe accessibility tests (first time: `npx playwright install chromium`) |
| `docker build -t claimcheck . && docker run -p 3000:3000 claimcheck` | Containerized production build (optional) |

### Optional LLM mode

Copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` (optionally `CLAIMCHECK_MODEL`, default
`claude-sonnet-5-5`). The LLM then helps with drafting, an extra extraction pass and rubric voice scoring. Outputs are
validated with Zod; on any error, timeout or refusal the app falls back to mock mode and says so. **The verifier is
always deterministic**, and LLM drafts that contain any claim the verifier can't back are discarded.

**Local LLM (no API key):** set `CLAIMCHECK_LLM=ollama` in `.env.local` to use an [Ollama](https://ollama.com) server
instead (`OLLAMA_URL`, default `http://127.0.0.1:11434`; `CLAIMCHECK_OLLAMA_MODEL`, default `nemotron-3.5-lightning:30b`, a
~24 GB model that runs on a DGX Spark; needs Ollama 0.40 or newer). Calls use Ollama's JSON-schema structured output, get a
120 s timeout (the first call loads the model) and the same Zod validation and fallback. Before pulling a larger model on
a unified-memory machine, keep weights + KV cache well under total RAM and cap `OLLAMA_CONTEXT_LENGTH`.

---

## Demo

See **[DEMO_SCRIPT.md](DEMO_SCRIPT.md)** for a 5-minute, click-by-click script. In short, on **Review**, use the
one-click scenarios:

1. **W holiday weekend — clean** → every claim passes.
2. **Courtyard business promo — December rates not set** → CLARIFY → request clarification → Owner inbox approves the
   draft rate → re-check → PASS → approve and export.
3. **W November rooms — destination fee missing** → ESCALATE (FTC total-price rule) → *Apply suggested fix* → PASS.
4. **EU price guarantee** → ESCALATE (legal rule), approval locked.
5. **Evaluate** → catch rate, provenance coverage, holdout results and failure modes.

Use **Reset demo** (Owner inbox or Sources page) to clear tickets, overrides, approvals and ratings between runs.

---

## Evaluation results (mock mode, committed in `eval-results/latest.json`)

| Measure | Target | Main corpus (30 emails) | Holdout A, first run (8) | **Holdout B — fresh (8)** |
|---|---|---|---|---|
| Planted mistakes caught (primary) | ≥ 85% | 47 / 47 (100%) | 11 / 15 (73.3%) | **8 / 12 (66.7%) — below target** |
| …caught with the expected verdict | — | 47 / 47 | 11 / 15 | 6 / 12 |
| Results showing source and owner | 100% | 275 / 275 (100%) | 54 / 54 (100%) | 53 / 53 (100%) |
| False positives on correct claims | — | 1 / 190 (0.5%) | 2 / 51 (3.9%) | 4 / 53 (7.5%) |
| Correct claims extracted | — | 190 / 190 | 38 / 51 | 43 / 53 |

**Read these honestly.** The main corpus was committed before the extractor, but the same author wrote both, so its
numbers are optimistic. **Holdout A** was written after the extractor was finished (first run 73.3%); its misses then
guided one round of generic extractor improvements (M10a), after which it scores 15/15 — so Holdout A is no longer
unseen data (`eval-results/baseline-before-m10.json` keeps the first run). **Holdout B** was written and committed after
that change and never used for tuning: **66.7% is the most honest estimate of performance on new copy**, and it is below
the 85% target.

Holdout B failure modes (also on `/evaluate?set=holdout-b` and in `DECISIONS.md`): superlatives/comparisons phrased
outside the lexicon ("lowest-priced … package in town", "our rates beat every online travel agency"); amenities missing
from the lexicon ("hot tub", "car service"); abbreviated months ("Dec. 18") splitting sentences; "all-in at $869" not
read as a total; generic "complimentary X" for unlisted phrasings ("high-speed internet", "drink on arrival") flagged
NO_SOURCE. The optional LLM extraction pass is designed to close exactly this gap, but was not measured here (no API key).

Human-study measures (reviewer brand blind test ≥ 80%, time per review ≤ 5 min, usefulness ≥ 4/5) are collected in
the app (`/evaluate`, `/evaluate/blind`, the survey after each approval) and are empty until people use it.

---

## Architecture

```
/data          brands, properties, 48-source authority registry, owners, lexicons, demo scenarios, test corpus
/lib/domain    Zod schemas + types, registry access, labels
/lib/scope     source selection: which sources apply to (brand, property, region, send/booking/stay dates)
/lib/extract   rule-based claim extraction (12 pattern families); optional LLM pass merged in /lib/pipeline.ts
/lib/verify    candidate matching, decision table (pure function), checks, explanations, approved-only fixes
/lib/voice     heuristic brand-voice rubric (secondary)
/lib/generate  template draft generator (mock); optional LLM drafting lives in /lib/llm
/lib/eval      corpus loader, harness + metrics, CSV export, blind test
/lib/runtime   JSON runtime state in /.runtime (overrides, tickets, approvals, sessions, ratings)
/app           pages: /, /review, /sources, /inbox, /evaluate (+ /blind, /rubric), /how-it-works, /why
```

**Defense in depth:** the generator (template or LLM) may tag which sources it used, but the verifier ignores those tags.
It re-extracts claims from the final rendered text and verifies each one from scratch. Server actions recompute verdicts
on the server at check and approval time; the client never supplies a verdict.

**Decision table** (first match wins): 1 legal rule → ESCALATE · 2 missing total price with mandatory fee → ESCALATE ·
3 approved sources conflict → ESCALATE · 4 contradicts an approved source → ESCALATE · 5 expired/retired → CLARIFY ·
6 draft/not yet valid → CLARIFY · 7 out of scope → CLARIFY · 8 partial date coverage → CLARIFY · 9 no source → CLARIFY ·
10 verified → PASS. See `/how-it-works` and `lib/verify/decision-table.ts`.

**Data policy:** every source is labeled **SAMPLE** or **PUBLIC** (with URL and citation). Properties are fictional
(city "Riverton"; one EU sample property exists only to exercise EU rules). Brand voice notes are the team's
interpretation of public positioning. Text wordmarks only — no logos.

**State:** static data is versioned in `/data`. Demo edits (e.g., an owner approving December rates) are runtime
overrides in `/.runtime/state.json` (gitignored); `/data` is never modified by the app.

---

## Limitations

- Rule-based extraction misses phrasings outside its patterns; see the holdout failure modes above.
- Fee disclosure checks that a correct all-in total is stated, not how prominently it is displayed.
- Campaign dates are authoritative; dates written in the copy are checked as separate claims.
- Legal rules are simplified team policies for the POC, not legal advice.
- Single-user local demo: runtime state is a JSON file, no authentication or roles.
- `npm audit` reports advisories for Next.js 16.3.6 (self-hosted ISR/image-optimizer issues) that are fixed in a release
  newer than this project's two-week version-age policy; acceptable for a localhost demo, upgrade before hosting.

## What production would need

Connectors to the systems of record (rates/fees, loyalty promotions, offer calendars, property fact sheets); SSO with
roles and owner-only approvals; integration with the local-marketing approval workflow and email platform (export, not
send); monitoring of catch rate on a growing labeled set; a legal-reviewed rule library per market.

## Project documents

- `BUILD_BRIEF.md` — the full specification
- `PROGRESS.md` — milestone checklist
- `DECISIONS.md` — every design decision and edge case, with rationale (including honest evaluation notes)
- `DEMO_SCRIPT.md` — 5-minute presentation script
