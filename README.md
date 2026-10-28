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
| `npm test` | 339 unit tests (Vitest): data, decision table + decision trace, verifier, send window (incl. brute-force equivalence), monitoring + audit chain, API, extractor, scenarios, corpus, statistics, ablation, mutation, audit checks, brand packs |
| `npm run typecheck` / `npm run lint` | TypeScript strict check / ESLint |
| `npm run eval` | Evaluation over every test set → prints metrics, writes `eval-results/latest.json` |
| `npm run eval:ablation` | Ablation: what each verification layer contributes → `eval-results/ablation.json` |
| `npm run eval:mutation` | Mutation + metamorphic robustness testing (incl. held-out wording) → `eval-results/mutation.json` |
| `npm run eval:first-runs` | Each fresh test set's first run, recovered from git history → `eval-results/first-runs.json` |
| `npm run eval -- --llm` | Same as `eval`, plus an LLM-assisted extraction run (needs a key or local Ollama) → `eval-results/latest-llm.json` |
| `npm run eval:fabrication` | Fabrication stress test (needs a key or local Ollama) → `eval-results/fabrication.json` |
| `npm run test:e2e` | Builds, then runs 32 Playwright smoke + axe accessibility tests (first time: `npx playwright install chromium`) |
| `docker build -t claimcheck . && docker run -p 3000:3000 claimcheck` | Containerized production build (optional, untested here) |

### Optional LLM mode

Copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` (optionally `CLAIMCHECK_MODEL`, default
`claude-sonnet-5-5`, or `claude-opus-5-5`; consider `CLAIMCHECK_LLM_TIMEOUT_MS=60000` for Opus). The LLM then helps
with drafting (it must write `[NEEDS SOURCE: …]` for missing facts and use only registered links), an extra extraction
pass and rubric voice scoring. Outputs are validated with Zod; on any error, timeout or refusal the app falls back to
mock mode and says so. **The verifier is always deterministic**, and an LLM draft with any claim the verifier can't
back (placeholders aside) is discarded. The fabrication stress test varies temperature, which current Opus and Sonnet
models reject, so it uses `CLAIMCHECK_FABRICATION_MODEL` (default `claude-sonnet-4-6`).

---

## Pages

| Page | What it shows |
|---|---|
| `/` Overview | Situation → Complication → Question, the review flow and what follows it, live headline metrics with intervals |
| `/review` | The 5-step review: campaign → in-scope sources → draft (generate or paste, with a live **pre-flight** that flags what won't pass while you type) → check every claim (with the **send window** and a decision trace per claim) → human approval |
| `/inbox` | Owner tickets grouped by owner, SLA countdowns, "simulate 24 business hours" auto-escalation, closed loop |
| `/approved` | **Approved emails, re-checked until sent**: drift against the current registry with the source change behind it, send window now vs. at approval, audit-chain integrity (+ a tamper demo) |
| `/sources` | The authority registry (filter by type, owner, status, hotel, data source), timeline, demo overrides with an **impact preview** on approved emails |
| `/data-sources` | Data source inventory (why each source is needed), authority map, ownership index, **SME briefing pack** export |
| `/evaluate` | Original / v2 / combined / holdout results with 95% intervals, failure modes, beyond-the-corpus evidence, fabrication stress test, human study (+ `/blind`, `/rubric`) |
| `/research` | **Research notes**: a testable definition, protocol, first runs, ablation, mutation robustness, threats to validity, NIST AI RMF mapping |
| `/api-docs` | **Integration API**: the pre-send-gate pattern, endpoints, a live console (`/api/v1/check`, `/api/v1/approvals/{sha}`, `/api/v1/scope`, `/api/v1/openapi`) |
| `/brand` | Definitions (claim, brand voice, brand fidelity), W and Courtyard voice profiles, how voice shaped the design |
| `/how-it-works` | Architecture, decision table, authority map, regional rule sets, owner routing, limitations |
| `/why` | The public cases behind the risk, kept modest |

**Local LLM (no API key):** set `CLAIMCHECK_LLM=ollama` in `.env.local` to use an [Ollama](https://ollama.com) server
instead (`OLLAMA_URL`, default `http://127.0.0.1:11434`; `CLAIMCHECK_OLLAMA_MODEL`, default `nemotron-3.5-lightning:30b`, a
~24 GB model that runs on a DGX Spark; needs Ollama 0.40 or newer). Calls use Ollama's JSON-schema structured output, get a
120 s timeout (the first call loads the model) and the same Zod validation and fallback. Before pulling a larger model on
a unified-memory machine, keep weights + KV cache well under total RAM and cap `OLLAMA_CONTEXT_LENGTH`.

---

## Demo

See **[DEMO_SCRIPT.md](DEMO_SCRIPT.md)** (about 9 minutes). One-click scenarios on **Review**:

1. **W holiday weekend — clean** → every claim passes.
2. **Courtyard business promo — December rates not set** → CLARIFY, routed to the franchisee's revenue manager →
   Owner inbox approves → re-check → PASS.
3. **W November rooms — destination fee missing** → ESCALATE (FTC total-price rule) → *Apply suggested fix* → PASS.
4. **W pool party — perk not offered** → CLARIFY + ESCALATE.
5. **EU price guarantee** → ESCALATE (EU legal rule set), approval locked.
6. **W pool party: perk replaced by exception** → ESCALATE (exception register) → approved substitute → PASS.
7. **Courtyard double points: hotel didn't opt in** → CLARIFY (not participating) → remove → PASS.
8. **Edit after check: marketer adds 'free valet'** → PASS → edit → *Stale: re-check needed*, approval locked →
   re-check → ESCALATE.
9. **W Black Friday flash sale — scheduled too early** → CLARIFY (the offer may only be advertised Nov 27 – Dec 1) →
   *Move send date to Nov 27 and re-check* → PASS.

After approving the December email (scenario 2), set its December rate back to *draft* in the Registry: the impact
preview names the approved email first, **Approved** then flags the drift, and the pre-send API reports
`sendable: false`.

More checks (same page, second row):

10. **Courtyard Airport: Park, Sleep & Fly — clean** → all PASS at the *managed* Courtyard (pool, free shuttle, approved
    December rates); the same shuttle claim escalates at the franchised downtown Courtyard.
11. **Old template: 'Marriott Rewards'** → ESCALATE (retired program name) → fix to "Marriott Bonvoy" → PASS.
12. **W: green claims** → "100% renewable electricity" PASS (dated contract on file) + "eco-friendly" ESCALATE (FTC
    Green Guides rule).
13. **Franchise template without an opt-out** → every claim passes, but the CAN-SPAM email-level check locks approval
    until the unsubscribe line is added.

Use **Reset demo** (Owner inbox, Registry or Approved) between runs.

---

## Evaluation results (mock mode, committed in `eval-results/latest.json`)

| Set | Emails | Planted caught (target ≥ 85%) | Exact verdict | False positives | Source + owner (target 100%) |
|---|---|---|---|---|---|
| Original corpus (24 planted + 6 controls) | 30 | 47 / 47 (100%) | 47 / 47 | 0 / 190 (was 1) | 276 / 276 |
| Corpus v2 (sponsor-feedback error types) | 11 | 13 / 13 (100%) — was 6 / 13 before its detectors | 13 / 13 | 0 / 69 | 88 / 88 |
| **Original + v2 combined** | 41 | **60 / 60 (100%)** | 60 / 60 | 0 / 259 (was 1) | 364 / 364 |
| Holdout A | 8 | 15 / 15 (100%) | 15 / 15 | 0 / 51 | 68 / 68 |
| Holdout B | 8 | 12 / 12 (100%) | 10 / 12 | 0 / 53 | 58 / 58 |
| Holdout C | 8 | 15 / 15 (100%) — was 14 / 15 | 15 / 15 | 0 / 45 | 66 / 66 |
| **Holdout v2 (fresh; first run 15/15, 4/54 FP)** | 8 | **15 / 15 (100%)** | 15 / 15 | **3 / 54 (5.6%)** | 75 / 75 |

**Read these honestly.** The same team wrote every corpus and the extractor, so all numbers are optimistic. Holdout A
(first run 73.3%) and Holdout B (first run 66.7%) were later used for tuning; Holdout C was written before the latest
fixes but its phrasings were visible. Corpus v2 was written before the new detectors (6/13) and then used to verify
them. **Holdout v2** was written after the new detectors and committed before its first run, so it is the freshest
number: 15/15, with 4 false positives on its first run that all come from one email whose campaign starts a day before
the promoted offer's stay window (the verifier's CLARIFY is correct; the annotation is wrong; the corpus was not
edited). The Oct 22 registry expansion and two generic logic fixes moved three numbers, all logged claim by claim in
`DECISIONS.md`: the main-set false positive ("book by …" dates are now judged on their own window), Holdout C's last
miss (concierge joined the fact-sheet vocabulary) and one Holdout v2 false positive (the W fact sheet now lists its DJ
programming). Holdout C is therefore no longer unseen for that item. Full before/after: `AUDIT_REPORT.md` §3.

Not run yet: the **fabrication stress test** (needs an API key), and the **human-study** measures — reviewers telling
W from Courtyard (≥ 80%), time per review (≤ 5 min) and usefulness (≥ 4/5). They are built and fill in as people use
the app.

### How strong is this evidence? (Release 4, details on `/research` and in `docs/TECHNICAL_REPORT.md`)

| Measure | Result | What it says |
|---|---|---|
| All six sets, 95% Wilson interval | 117/117 caught (96.8–100%) · 3/462 false positives | 100% is the point estimate; with 12–15 mistakes per holdout, each set alone only supports ~76–80%+ |
| **First contact** (each fresh set's first run, from git) | 37/57 (64.9%; 51.9–76.0%) — A 11/15, B 8/12, C 3/15, v2 15/15 | The honest generalization estimate: every set is at 100% today because its misses became fixes |
| **Ablation** (one layer removed at a time, pooled) | value-only grounding 72/117 (61.5%) · time-blind 108 · place-blind 96 (FP 3 → 23) · status-blind 113 · no legal rules 113 · no safety net 117 | Each layer catches mistakes no other layer does; "does any source say this value?" misses 45 of 117 |
| **Mutation** (systematic variants, 73 seed emails) | 1157/1311 flagged (88.3%) · 266/266 rewordings and neutral additions kept | Robust to value, date, scope and link changes and to paraphrase |
| …on **held-out** text written before the fixes | E3b (new words): superlative wording 27/73 (37%) · facilities in new sentence frames 4/73 (5.5%). E8 (net inside backed sentences): other wording 24 → 61/73 · wording that opens the sentence 0 → 46/73 | A fix generalizes along the axis it changes: new words don't carry over, a new place to look does. The long tail is the case for the LLM extraction pass, verified by the same deterministic checker |

---

## Architecture

```
/data          brand packs, 4 hotels, 131-source authority registry (rate grid, fees, offers, elite benefits, link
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
/lib/temporal  send-window analysis: the verifier across send dates, evaluated exactly at publish-window breakpoints
/lib/api       integration API v1: request/response schemas, dry-run check, scope, pre-send approval status, OpenAPI
/lib/voice     heuristic brand-voice rubric; brand fidelity (factual gate + voice score + compliance gate)
/lib/generate  template drafter (copy from brand packs; placeholders for missing facts); LLM drafting in /lib/llm
/lib/eval      corpus loader, harness + metrics, CSV, blind test, fabrication stress test, Wilson intervals,
               ablation, mutation + metamorphic testing
/lib/sme       SME briefing pack (Markdown + CSV)
/lib/runtime   JSON runtime state in /.runtime (overrides, tickets + SLAs, checks, approvals, sessions, ratings)
/app           pages listed above; /app/api/v1 the integration API
```

**Defense in depth:** the drafter (template or LLM) may tag which sources it used, but the verifier ignores those tags.
It re-extracts claims from the final text and verifies each one from scratch; server actions recompute verdicts at
check and approval time, and approval requires the SHA-256 of the exact checked text.

**Decision table** (first match wins, a pure function, every row unit-tested): 1 legal rule → ESCALATE · 2 missing
total price with mandatory fee → ESCALATE · 3 link to another brand's or an unknown domain → ESCALATE · 4 approved
sources conflict → ESCALATE · 5 replaced by an active property exception → ESCALATE · 6 contradicts an approved source
→ ESCALATE · 7 expired/retired → CLARIFY · 8 draft/not yet valid → CLARIFY · 9 hotel did not opt in → CLARIFY · 10 out
of scope → CLARIFY · 11 partial date coverage → CLARIFY · 12 link not in the repository → CLARIFY · 13 unresolved
`[NEEDS SOURCE]` → CLARIFY · 14 no source → CLARIFY · 15 verified → PASS. Separately, **email-level checks** apply the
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
- Legal rules are simplified team policies for the POC, not legal advice.
- Link checks match registered pages; they don't fetch pages or check that a live page still exists.
- SLAs, helplines and FAQ pages are sample values; business hours ignore holidays and time zones (UTC weekdays).
- LLM mode has been evaluated with a local model only (Ollama; `eval-results/latest-llm.json`). The hosted-model
  evaluation and the fabrication stress test have not been run (no API key in this build).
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
