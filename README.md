# ClaimCheck

**Temporal authority checks for brand marketing emails — POC**

MSIS Capstone (Indiana University, Kelley) · Sponsor: Accenture · Target: Marriott International
Team: Aahan Bajaj, Toluwalase Iyelolu, Sphoorthi Malladad, Aashish Solipuram (technical lead)

> **Sample data for a university capstone — not Marriott data or systems.** ClaimCheck never sends email.

**The question:** *How do we help property marketers get approved content out faster, while showing who backs each
claim and whether it is still current before anything is sent?*

Making AI *sound* like a brand is the easy part. The hard part is making sure **every factual claim** in a marketing
email — price, fee, offer, loyalty perk, hotel fact or link — is backed by an approved source that applies to **this
hotel and region** and is **valid on the send, booking and stay dates**. The team calls this *temporal authority*.

ClaimCheck extracts every claim from a promo email and checks it against an **authority registry**. Each claim gets
exactly one result, always with its source and owner, and every non-PASS result says what to do next:

The current POC also checks **audience eligibility** for limited loyalty perks when a campaign segment is set,
applies a legal **"from" price** floor to approved whole-stay rates, and checks **source freshness** at send or
pre-send time. Voice feedback separates six deterministic mechanics from four tone dimensions; brand packs inherit
SAMPLE enterprise guardrails and creative zones. The source-connection diagram, review roadmap and recall
remediation matrix are proposals and sample policy.

| Result | Meaning | Example |
|---|---|---|
| **PASS** | Current, approved, in-scope source and the value matches | A confirmed Courtyard November rate |
| **CLARIFY** | Missing, expired, draft, out-of-scope or unconfirmed information → routed to that content's owner | December rates not set yet; a hotel that didn't opt into a campaign; a `[NEEDS SOURCE]` placeholder |
| **ESCALATE** | A legal rule, conflicting sources, a contradiction → a person decides | "Lowest price guaranteed" in the EU; a link to another brand's site |

A human always makes the final send decision; the app only exports an approved draft plus an audit record, and it
refuses to approve text that changed after its last check. Temporal authority doesn't stop at approval: ClaimCheck shows
**on which send dates** an email stays valid, keeps re-checking approved emails **until they are sent** (flagging drift
when the registry changes), seals approvals into a **tamper-evident audit trail**, and offers email platforms a
**pre-send check** through a dry-run API.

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
| `npm test` | 458 Vitest tests in 55 files at `ad59f16` |
| `npm run typecheck` / `npm run lint` | TypeScript strict check / ESLint |
| `npm run eval` | Evaluation over every test set → prints metrics, writes `eval-results/latest.json` |
| `npm run eval:ablation` | Ablation: what each verification layer contributes → `eval-results/ablation.json` |
| `npm run eval:mutation` | Mutation + metamorphic robustness testing (incl. held-out wording) → `eval-results/mutation.json` |
| `npm run eval:voice-calibration` | Compare human and tool voice scores; the committed template has no human scores yet |
| `npm run eval:first-runs` | Each fresh test set's first run, recovered from git history → `eval-results/first-runs.json` |
| `npm run eval -- --llm` | Same as `eval`, plus an LLM-assisted extraction run (needs a key or local Ollama) → `eval-results/latest-llm.json` |
| `npm run eval:fabrication` | 45-draft pressure test on `CLAIMCHECK_MODEL`; separate 90-draft temperature grid on `CLAIMCHECK_FABRICATION_MODEL` (needs a key) |
| `npm run export:drafter-prompt` | Render the data-built LLM prompt to `docs/DRAFTER_PROMPT.md` |
| `npm run voice:extract -- <brandId> <samples…>` | Propose a voice profile from samples (key required; writes proposals only) |
| `npm run mcp` | Start the read-only stdio MCP server; see [MCP setup](docs/MCP.md) |
| `npm run test:e2e` | Builds, then runs 44 Playwright smoke + axe accessibility tests (first time: `npx playwright install chromium`) |
| `docker build -t claimcheck . && docker run -p 3000:3000 claimcheck` | Containerized production build (optional, untested here) |

### Optional LLM mode

Copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` (optionally `CLAIMCHECK_MODEL`, default
`claude-sonnet-5-5`, or `claude-opus-5-5`; consider `CLAIMCHECK_LLM_TIMEOUT_MS=60000` for Opus). The LLM then helps
with drafting (it must write `[NEEDS SOURCE: …]` for missing facts and use only registered links), an extra extraction
pass and rubric voice scoring. Outputs are validated with Zod; on any error, timeout or refusal the app falls back to
mock mode and says so. **The verifier is always deterministic**, and an LLM draft with any claim the verifier can't
back (placeholders aside) is discarded. Fabrication testing uses a pressure axis on the shipped
`CLAIMCHECK_MODEL` and a separate temperature grid on `CLAIMCHECK_FABRICATION_MODEL`
(default `claude-sonnet-4-6`); results require a key-backed run.

---

## Pages

| Page | What it shows |
|---|---|
| `/` Overview | Situation → Complication → Question, the review flow and what follows it, live headline metrics with intervals |
| `/review` | The 5-step review: campaign → in-scope sources → draft (generate or paste, with a live **pre-flight** that flags what won't pass while you type) → check every claim (with the **send window** and a decision trace per claim) → human approval |
| `/inbox` | Owner tickets grouped by owner, SLA countdowns, "simulate 24 business hours" auto-escalation, closed loop |
| `/approved` | **Approved emails, re-checked until sent**: drift, source changes, send window, audit-chain integrity, recall severity and CSV export |
| `/sources` | The authority registry (filter by type, owner, status, hotel, data source), timeline, demo overrides with an **impact preview** on approved emails |
| `/data-sources` | Data source inventory, freshness at send, owner Re-verify, authority map, ownership index, **SME briefing pack** export |
| `/evaluate` | Eight distinct sets plus combined view, intervals, fabrication plan, hosted tab when available, human study (+ `/blind`, `/rubric`, `/study`) |
| `/research` | **Research notes**: a testable definition, protocol, first runs, ablation, mutation robustness, threats to validity, NIST AI RMF mapping |
| `/api-docs` | **Integration API**: the pre-send-gate pattern, endpoints, a live console (`/api/v1/check`, `/api/v1/approvals/{sha}`, `/api/v1/scope`, `/api/v1/openapi`) |
| `/brand` | Enterprise inheritance, creative zones, W and Courtyard tone targets, scorecards, proposal-only voice extraction |
| `/how-it-works` | Architecture diagram, proposed control matrix, review roadmap, decision table and routing |
| `/why` | The public cases behind the risk, kept modest |

**Local LLM (no API key):** set `CLAIMCHECK_LLM=ollama` in `.env.local` to use an [Ollama](https://ollama.com) server
instead (`OLLAMA_URL`, default `http://127.0.0.1:11434`; `CLAIMCHECK_OLLAMA_MODEL`, default `nemotron-3.5-lightning:30b`, a
~24 GB model that runs on a DGX Spark; needs Ollama 0.40 or newer). Calls use Ollama's JSON-schema structured output, get a
120 s timeout (the first call loads the model) and the same Zod validation and fallback. Before pulling a larger model on
a unified-memory machine, keep weights + KV cache well under total RAM and cap `OLLAMA_CONTEXT_LENGTH`.

---

## Demo

See **[DEMO_SCRIPT.md](DEMO_SCRIPT.md)** for the six-minute path. The **Demo path** on Review has exactly four scenes:

1. **W elite perks: same email, two audiences** → audience mismatch escalates; Gold Elite eligibility resolves it.
2. **W November rooms — destination fee missing** → missing total price escalates; the sourced fix passes.
3. **Courtyard business promo — December rates not set** → draft rate clarifies; the owner approves it.
4. **Edit after check: marketer adds 'free valet'** → pre-flight is clear, then an edit makes the check stale and re-check escalates.

Other scenarios remain under **More checks** and **Edge cases**. With today's sample data, every rate and link is stale;
the pre-send gate blocks an approved email until its record owner uses **Re-verify** on Data sources. Use **Reset demo**
(Owner inbox, Registry or Approved) between runs.

---

## Evaluation results (mock mode, committed in `eval-results/latest.json`)

| Set | Emails | Planted caught (target ≥ 85%) | Exact verdict | False positives | Source + owner (target 100%) |
|---|---|---|---|---|---|
| Original corpus (24 planted + 6 controls) | 30 | 47 / 47 (100%) | 47 / 47 | 0 / 190 (was 1) | 276 / 276 |
| Corpus v2 (sponsor-feedback error types) | 11 | 13 / 13 (100%) — was 6 / 13 before its detectors | 13 / 13 | 0 / 69 | 88 / 88 |
| **Original + v2 combined** | 41 | **60 / 60 (100%)** | 60 / 60 | 0 / 259 (was 1) | 364 / 364 |
| Holdout A | 8 | 15 / 15 (100%) | 15 / 15 | 0 / 51 | 69 / 69 |
| Holdout B | 8 | 12 / 12 (100%) | 10 / 12 | 0 / 53 | 58 / 58 |
| Holdout C | 8 | 15 / 15 (100%) — was 14 / 15 | 15 / 15 | 0 / 45 | 66 / 66 |
| **Holdout v2 (fresh; first run 15/15, 4/54 FP)** | 8 | **15 / 15 (100%)** | 15 / 15 | **3 / 54 (5.6%)** | 75 / 75 |
| Holdout E (audience; first run 5/12) | 8 | 12 / 12 | 12 / 12 | 1 / 38 | 54 / 54 |
| Holdout F ("from" price; first run 5/5, wrong reason) | 4 | 5 / 5 | 5 / 5 | 0 / 17 | 35 / 35 |

Across the **eight distinct sets** (excluding the derived combined row): 85 emails, **134/134** planted mistakes
caught, **132/134** exact verdicts (129/134 when only the most severe overlapping verdict counts), **4/517** false
positives and **721/721** verdicts with source and owner.

**Read these honestly.** The same team wrote every corpus and the extractor, so all numbers are optimistic. Holdout A
(first run 73.3%) and Holdout B (first run 66.7%) were later used for tuning; Holdout C was written before the latest
fixes but its phrasings were visible. Corpus v2 was written before the new detectors (6/13) and then used to verify
them. **Holdout v2** was written after the earlier detectors and committed before its first run: 15/15, with 4 false
positives on its first run that all come from one email whose campaign starts a day before
the promoted offer's stay window (the verifier's CLARIFY is correct; the annotation is wrong; the corpus was not
edited). The Oct 22 registry expansion and two generic logic fixes moved three numbers, all logged claim by claim in
`DECISIONS.md`: the main-set false positive ("book by …" dates are now judged on their own window), Holdout C's last
miss (concierge joined the fact-sheet vocabulary) and one Holdout v2 false positive (the W fact sheet now lists its DJ
programming). Holdout C is therefore no longer unseen for that item. New Holdouts E and F were committed before the
eligibility and "from" price rules; their first runs and current results are separate in `eval-results/first-runs.json`
and `eval-results/latest.json`. Full earlier before/after: `AUDIT_REPORT.md` §3.

Not run yet: hosted-model eval, fabrication tests and voice-profile extraction (need a key); voice calibration and
the manual-versus-tool study (need human scores/participants); teammate-written Holdout D. Study records persist in
`/.study/` outside Reset demo. See the [human-study protocol](docs/HUMAN_STUDY.md),
[Holdout D guide](docs/HOLDOUT_D_GUIDE.md), [fabrication method](docs/FABRICATION_METHOD.md),
[rendered drafter prompt](docs/DRAFTER_PROMPT.md) and [MCP guide](docs/MCP.md).

### How strong is this evidence? (Release 4, details on `/research` and in `docs/TECHNICAL_REPORT.md`)

| Measure | Result | What it says |
|---|---|---|
| All six sets, 95% Wilson interval | 117/117 caught (96.8–100%) · 3/462 false positives | 100% is the point estimate; with 12–15 mistakes per holdout, each set alone only supports ~76–80%+ |
| **First contact** (six held-out first runs, from git) | 47/74 caught (63.5%), 12/258 FP — A 11/15, B 8/12, C 3/15, v2 15/15, E 5/12, F 5/5 | E's detector followed its first run; F was caught under the wrong reason and owner before the legal rule |
| **Ablation** (one layer removed at a time, pooled) | value-only grounding 72/117 (61.5%) · time-blind 108 · place-blind 96 (FP 3 → 23) · status-blind 113 · no legal rules 113 · no safety net 117 | Each layer catches mistakes no other layer does; "does any source say this value?" misses 45 of 117 |
| **Mutation** (systematic variants, 73 seed emails) | 1157/1311 flagged (88.3%) · 266/266 rewordings and neutral additions kept | Robust to value, date, scope and link changes and to paraphrase |
| …on **held-out** text written before the fixes | E3b (new words): superlative wording 27/73 (37%) · facilities in new sentence frames 4/73 (5.5%). E8 (net inside backed sentences): other wording 24 → 61/73 · wording that opens the sentence 0 → 46/73 | A fix generalizes along the axis it changes: new words don't carry over, a new place to look does. The long tail is the case for the LLM extraction pass, verified by the same deterministic checker |

---

## Architecture

```
/data          enterprise + brand packs, 4 hotels, 132-source authority registry (rate grid, fees, offers, elite benefits, link
               repository, exception register, enterprise campaigns, US + EU legal rule sets, claim substantiation
               file), campaign participation, data source inventory, ownership index, past emails, lexicons,
               demo scenarios, test corpora
/lib/domain    Zod schemas + types, registry access, labels
/lib/authority content authority map + owner routing (pure functions)
/lib/scope     source selection: brand/hotel/region scope, opt-ins, send/booking/stay dates
/lib/extract   rule-based claim extraction (pattern families incl. links and [NEEDS SOURCE] placeholders)
/lib/verify    legal rules first (region rule sets), candidates, links, exceptions, decision table, checks, next steps,
               fixes, email-level checks (opt-out, sender address, terms)
/lib/review    approval gate, SHA-256 hash lock, edit-after-check diff, audit record, apply fix, post-approval drift +
               impact analysis (drift.ts), hash-chained audit trail (chain.ts)
/lib/temporal  send-window analysis: exact publish-window and person-attested freshness breakpoints
/lib/api       integration API v1: request/response schemas, dry-run check, scope, pre-send approval status, OpenAPI
/lib/voice     six deterministic mechanics + four tone dimensions; brand fidelity gates
/lib/generate  template drafter (copy from brand packs; placeholders for missing facts); LLM drafting in /lib/llm
/lib/eval      corpus loader, harness + metrics, CSV, blind test, fabrication stress test, Wilson intervals,
               ablation, mutation + metamorphic testing
/lib/sme       SME briefing pack (Markdown + CSV)
/lib/runtime   JSON runtime state in /.runtime (overrides, tickets + SLAs, checks, approvals, sessions, ratings)
/mcp           read-only stdio tools wrapping v1 API handlers
/app           pages listed above; /app/api/v1 the integration API
```

**Defense in depth:** the drafter (template or LLM) may tag which sources it used, but the verifier ignores those tags.
It re-extracts claims from the final text and verifies each one from scratch; server actions recompute verdicts at
check and approval time, and approval requires the SHA-256 of the exact checked text.

**Decision table** (first match wins, a pure function, every row unit-tested): 1 legal rule → ESCALATE · 2 missing
total price with mandatory fee → ESCALATE · 3 link to another brand's or an unknown domain → ESCALATE · 4 approved
sources conflict → ESCALATE · 5 active property exception → ESCALATE · 6 ineligible audience → ESCALATE ·
7 contradiction → ESCALATE · 8–12 expired, draft, participation, scope or partial coverage → CLARIFY ·
13 stale source → CLARIFY · 14–16 unregistered link, unresolved placeholder or no source → CLARIFY ·
17 verified → PASS. Separately, **email-level checks** apply the
region's rules to the message as a whole (US CAN-SPAM / EU ePrivacy: an opt-out and the sender's address; plus the
brand's required terms reference); a missing element blocks approval like an unresolved claim.

**Authority, not a single ranking:** legal → the campaign's region (evaluated first, overrides everything); brand
voice, naming and IP → the brand; loyalty entitlements → Bonvoy terms, changed only through the property exception
register; enterprise campaign offers → the campaign plus the hotel's opt-in; rates, fees, offers and facts → the
property; links → the approved link repository. Owners are routed by content type and the hotel's operating model
(Marriott-managed vs. franchised).

**Brands are config:** each brand is a pack in `data/brand-packs/`; adding one needs no code change
(`docs/ADD_A_BRAND.md`, proven by a test-only third brand).

**Data policy:** every source is **SAMPLE** (with a `groundedIn` note saying what it is modeled on) or **PUBLIC** (URL
+ citation, verified). Hotels are fictional ("Riverton": a managed W, a franchised and a managed Courtyard; one EU
sample property exists only for EU rules). Links use
reserved `.example` domains. Brand voice is the team's interpretation of public positioning. Text wordmarks only.

---

## Limitations

- Rule-based extraction misses phrasings outside its patterns. Mutation tests quantify it: on held-out text written
  before the fixes, rules caught 37% of new superlative wordings and 5.5% of fabricated facilities in new sentence
  frames (`/research`). The verifier can only judge the claims it is given; the optional LLM extraction pass is the
  remedy, verified by the same deterministic checker.
- Email-level checks find an opt-out line and a postal address in the text; consent records and sender headers live in
  the CRM and email platform, outside this POC.
- Every corpus was written by the team that wrote the extractor; a holdout written blind by someone else is the next
  honest check.
- Fee disclosure checks that a correct all-in total is stated, not how prominently it is displayed.
- The "from" price rule checks the lowest approved comparable rate for the whole stay, but the registry has no
  live room inventory to prove that enough rooms are actually bookable at that price.
- Legacy corpus campaigns lack `audienceSegment`, so their eligibility check is `na`. Freshness thresholds and
  person/system maintenance modes are SAMPLE policy; with current sample timestamps, rates and links need owner
  Re-verify before the pre-send gate clears.
- Legal rules are simplified team policies for the POC, not legal advice.
- Link checks match registered pages; they don't fetch pages or check that a live page still exists.
- SLAs, helplines and FAQ pages are sample values; business hours ignore holidays and time zones (UTC weekdays).
- LLM mode has been evaluated with a local model only (Ollama; `eval-results/latest-llm.json`). The hosted-model
  evaluation and fabrication tests have not been run (no API key in this build). Voice calibration has zero human
  scores and the manual/tool study has no participants yet. Holdout D awaits a teammate.
- Source connections, review-phase gates and the recall remediation matrix are proposals or SAMPLE policy, not live
  Marriott integrations or approved compensation.
- Single-user local demo: runtime state is a JSON file, no authentication or roles; the integration API has no
  authentication either. Drift monitoring runs when the Approved page or the pre-send API is called, not on a schedule.
  The Dockerfile is untested.
- `npm audit` reports advisories for Next.js 16.3.6 (self-hosted ISR/image-optimizer issues); upgrade before hosting.

## What production would need

Connectors to the systems of record named in the data source inventory (revenue management, loyalty promotions, the
campaign calendar and opt-ins, property information, the web CMS / link manager, the exception tracker); SSO with roles
and owner-only approvals; the ownership index in the ticketing system with real SLAs; integration with the
local-marketing approval workflow and email platform (export and pre-send checks, never sending — `/api-docs` is the
prototype, which needs authentication and rate limits); scheduled drift checks with owner alerts and write-once audit
storage; monitoring of catch rate on a growing labeled set; a legal-reviewed rule library per market. The SME briefing
pack lists the open questions; `docs/TECHNICAL_REPORT.md` §10 sketches a pilot.

## Project documents

- `BUILD_BRIEF.md` — original specification · `SUPPLEMENT_BRIEF.md` — audit + sponsor-feedback brief
- `AUDIT_REPORT.md` — audit of items 1–17 with evidence and fixes, before/after metrics
- `FEEDBACK_TRACE.md` — each sponsor-feedback item (and each Release 4 addition) mapped to files, pages and tests
- `PROGRESS.md` — checklists · `DECISIONS.md` — every design decision with its rationale
- `DEMO_SCRIPT.md` — presentation script · `docs/ADD_A_BRAND.md` — adding a brand pack
- `docs/TECHNICAL_REPORT.md` — the write-up: formal definition, design, evaluation protocol, results with intervals,
  first contact, ablation, mutation testing, threats to validity, NIST AI RMF mapping, risk register, path to production
