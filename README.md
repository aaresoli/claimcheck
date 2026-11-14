# ClaimCheck

**Temporal authority checks for brand marketing emails — university prototype**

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

The current prototype also checks **audience eligibility** for limited loyalty perks when a campaign segment is set,
applies a legal **"from" price** floor to approved whole-stay rates, and checks **source freshness** at send or
pre-send time. Release 6 also checks **past and inverted deadlines**, **savings, former and per-person prices** (and every
fix must keep the claim's meaning), **offer conditions** (nights of the week, minimum stay, advance purchase, blackout dates,
refundability), **taxes**, **walking times and renovation dates**, **reviews, awards and competitor comparisons**, **urgency and
scarcity**, and **phone numbers and email addresses**; web links must be https without unapproved parameters. An AI-extracted
number must be written in its quote, and legal rules use rule-extracted claims only. Marketers can check the **HTML** that will
be sent, insert copy from the **approved claim library**, **apply all safe fixes** at once, see **which audience segments** the
email is safe for, and send every open item as one request per owner. Approvals carry a **valid-until date**, and **scheduled
monitoring** alerts owners to drift, expiry and stale sources. Overriding an escalation needs a **second reviewer**. Voice feedback separates six deterministic
mechanics from four tone dimensions; brand packs inherit SAMPLE enterprise guardrails and creative zones. The check screen
also says **how many sentences were not examined** (no claim was found in them) and highlights them, and each PASS card
says what its pass covers. In LLM mode an **AI sentence pass** marks sentences that state something checkable; one that
no claim covers goes to a person as CLARIFY. The model adds scrutiny, with one stated exception, **source linking**:
for a CLARIFY / NO_SOURCE claim it proposes which registry record the sentence relies on, and deterministic guards decide
(figures, times, days and dates in the record; the record approved, in scope and valid on the send, booking and stay
dates). A verdict decided this way is labelled "Source proposed by AI reading". It is on by default in LLM mode
(`CLAIMCHECK_LINK=off` disables it); rules-only mode and the v1 API are unchanged. Two value-based price rules apply in
every mode: a price that equals an approved room rate plus the mandatory fee is the all-in total, and a nightly amount
that matches no room rate but equals an optional charge is matched to that charge. Wording beside a passing claim
that its source does not state ("open 24 hours a day") is checked as an **unverified detail**. The source-connection diagram,
review roadmap and recall remediation matrix are proposals and sample policy.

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

Open http://localhost:3000. The sample-data mode works offline with deterministic extraction and verification.

**Sample-data clock.** The sample registry and scenarios are a snapshot with fixed 2026 dates, so the app runs on a
clock that starts on **Nov 10, 2026** (`SAMPLE_DATA_AS_OF` in `data/config.ts`) at 15:00 UTC (10 AM US Eastern) when
the app starts or the demo is reset, and then runs on in real time. Checks, approvals, tickets, the pre-send gate and
`/data-sources` all use it, so the demo behaves the same whatever today's date is. Set `CLAIMCHECK_DEMO_DATE=real` for
the real calendar, or `CLAIMCHECK_DEMO_DATE=YYYY-MM-DD` to start on another date. `/api/health` reports the clock mode
and date.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build && npm start` | Production build and server (fastest for a live demo) |
| `npm test` | Run the Vitest suite |
| `npm run typecheck` / `npm run lint` | TypeScript strict check / ESLint |
| `npm run eval` | Evaluation over every test set → prints metrics, writes `eval-results/latest.json` |
| `npm run eval:ablation` | Ablation: what each verification layer contributes → `eval-results/ablation.json` |
| `npm run eval:mutation` | Mutation + metamorphic robustness testing (incl. held-out wording) → `eval-results/mutation.json` |
| `npm run eval:voice-calibration` | Compare human and tool voice scores; the committed template has no human scores yet |
| `npm run eval:first-runs` | Each fresh test set's first run, recovered from git history → `eval-results/first-runs.json` |
| `npm run eval -- --llm` | Same as `eval`, plus an LLM-assisted run (extraction pass, sentence pass and source linking; `--no-link` leaves linking out; local Ollama or a key) → `eval-results/latest-llm.json` |
| `npx tsx scripts/eval-dev.ts <set> … [--llm]` | Development scoring of the named sets only, so a blind set is never scored by accident; writes nothing unless `--out` is given |
| `npx tsx scripts/link-debug.ts <set>` | For each statement source linking asked about, what the model proposed and what the rules decided (developer aid; never run it on a blind set) |
| `CLAIMCHECK_LLM=ollama npm run eval:fabrication` | Fabrication stress test on the local model: 180 drafts (pressure and temperature sweeps) → `eval-results/fabrication.json`; with a key instead, 45 pressure drafts on `CLAIMCHECK_MODEL` and a 90-draft temperature grid on `CLAIMCHECK_FABRICATION_MODEL` |
| `npm run export:drafter-prompt` | Render the data-built LLM prompt to `docs/DRAFTER_PROMPT.md` |
| `npm run voice:extract -- <brandId> <samples…>` | Propose a voice profile from samples (key required; writes proposals only) |
| `npm run mcp` | Start the read-only stdio MCP server; see [MCP setup](docs/MCP.md) |
| `npm run monitor` | One monitoring run over approved emails (drift, expiry, stale sources → owner alerts); for cron |
| `npm run test:e2e` | Builds, then runs the Playwright browser and axe accessibility tests (first time: `npx playwright install chromium`) |
| `DATE_SHIFT_MS=2678400000 NODE_OPTIONS="--require ./scripts/shift-clock.cjs" npx playwright test` | The same tests as if run 31 days later (after `npm run build`), to check the app doesn't depend on today's date |
| `docker build -t claimcheck . && docker run -p 3000:3000 claimcheck` | Containerized production build (runs as the non-root `node` user with a health check; verified Nov 5) |

### Optional LLM mode

The shipped LLM is a **local model**: set `CLAIMCHECK_LLM=ollama` (details under Pages below; default model
`nemotron-3.5-lightning:30b`). Every LLM result in `eval-results/` comes from it. A hosted model also works: copy
`.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` (optionally `CLAIMCHECK_MODEL`, default
`claude-sonnet-5-5`, or `claude-opus-5-5`; consider `CLAIMCHECK_LLM_TIMEOUT_MS=60000` for Opus), but no hosted model
has been evaluated. The LLM then helps with drafting (it must write `[NEEDS SOURCE: …]` for missing facts and use only
registered links), an extra extraction pass, the AI sentence pass, source linking (`CLAIMCHECK_LINK=off` turns it off) and rubric voice
scoring. For evaluation replays, `CLAIMCHECK_LLM_CACHE_DIR` caches model answers so guard changes can be re-scored without
calling the model again. Outputs are validated with
Zod; on any error, timeout or refusal the app falls back to mock mode and says so. **The verifier is always
deterministic**, and an LLM draft with any claim the verifier can't back (placeholders aside) is discarded. The saved
local-model evaluation (`eval-results/latest-llm.json`, Nov 14, with source linking) covers all seventeen populated sets
with 0 failed model calls and 1 failed link call in one email.
The fabrication stress test has run on the local model (180 drafts, `eval-results/fabrication.json`); the hosted grid
(pressure on `CLAIMCHECK_MODEL`, temperature on `CLAIMCHECK_FABRICATION_MODEL`, default `claude-sonnet-4-6`) needs a key
and has not been run.

### State folders

Demo state (`state.json`, the generated audit key, UI-triggered evaluation runs) lives in `.runtime/` and human-study sessions in
`.study/`, both in the working directory; `CLAIMCHECK_RUNTIME_DIR` and `CLAIMCHECK_STUDY_DIR` move them elsewhere. The
Vitest and Playwright suites always use temporary folders, so running the tests never touches demo state or study data.
A second instance from the same checkout (for example LLM mode beside rules-only) just needs its own runtime folder:
`CLAIMCHECK_RUNTIME_DIR=.runtime-llm CLAIMCHECK_LLM=ollama npx next start -p 3001`.

---

## Pages

| Page | What it shows |
|---|---|
| `/` Overview | Situation → Complication → Question, the review flow and what follows it, live headline metrics with intervals (blind Holdout P's frozen first run featured, its second run after source linking beside it) |
| `/login` | Access-code gate for hosted demos, only when `CLAIMCHECK_ACCESS_CODE` is set (issues a signed `cc_access` cookie) |
| `/review` | The 5-step review: campaign → in-scope sources → draft (generate, paste text, or **Paste HTML** with canonical conversion; insert from **approved claim library**; live **pre-flight**) → check every claim (**not-examined count** and highlight, PASS scope notes, **send window**, decision trace, **Apply all safe fixes**, **Who can receive this email?** audience check) → human approval (an escalation override goes to a second reviewer) |
| `/queue` | Persona-scoped franchise submissions, risk sorting, return comments, revision diffs and reviewer approval; **escalation overrides awaiting a second reviewer** (co-sign as `rev-lead`) |
| `/rollout` | Check one email across selected hotels and compare each hotel's claim and email-level results |
| `/inbox` | Owner tickets grouped by owner (one ticket may cover several items), SLA countdowns, "simulate 24 business hours" auto-escalation, closed loop, **monitoring alerts** by owner with Acknowledge |
| `/approved` | **Approved emails, re-checked until sent**: **valid-until** date and expiry, **Run monitoring now**, drift, source changes, send window, audit-chain integrity, recall severity and CSV export |
| `/sources` | The authority registry (filter by type, owner, status, hotel, data source), timeline, demo overrides with an **impact preview** on approved emails |
| `/data-sources` | Data source inventory, freshness at send, owner Re-verify, authority map, ownership index, **SME briefing pack** export |
| `/evaluate` | Sixteen populated sets plus combined view, intervals, fabrication results, local-model (or hosted) LLM results, human study tools (+ `/blind`, `/rubric`, `/study`) |
| `/research` | **Research notes**: a testable definition, protocol, first runs (incl. Holdouts M, N, O and P), ablation, mutation robustness, threats to validity, NIST AI RMF mapping |
| `/api-docs` | **Integration API**: the pre-send-gate pattern, endpoints, a live console (`/api/v1/check`, `/api/v1/approvals/{sha}`, `POST /api/v1/approvals/lookup`, `POST /api/v1/monitor/run`, `/api/v1/scope`, `/api/v1/openapi`) |
| `/brand` | Enterprise inheritance, creative zones, W and Courtyard tone targets, scorecards, proposal-only voice extraction |
| `/how-it-works` | Architecture diagram, proposed control matrix, review roadmap, decision table and routing |
| `/why` | The public cases behind the risk, kept modest |
| `/impact` | **Impact model**: review time and cost per email and per month under editable assumptions, fed by Holdout P's measured routing (rules only or with the local model); assumptions are labelled as such |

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

## Evaluation results (sample-data mode, `eval-results/latest.json`)

| Set | Emails | Planted caught | Exact verdict | False positives on correct claims | Source and owner recorded |
|---|---:|---:|---:|---:|---:|
| Original corpus | 30 | 47/47 | 47/47 | 0/190 | 320/320 |
| Corpus v2 | 11 | 13/13 | 13/13 | 0/69 | 102/102 |
| Original + v2 (derived, excluded from totals) | 41 | 60/60 | 60/60 | 0/259 | 422/422 |
| Holdout A | 8 | 15/15 | 15/15 | 0/51 | 82/82 |
| Holdout B | 8 | 12/12 | 11/12 | 0/53 | 75/75 |
| Holdout C | 8 | 15/15 | 15/15 | 0/45 | 85/85 |
| Holdout v2 | 8 | 15/15 | 15/15 | 3/54 | 86/86 |
| Holdout E (audience eligibility) | 8 | 12/12 | 12/12 | 0/38 | 68/68 |
| Holdout F (misleading “from” prices) | 4 | 5/5 | 5/5 | 0/17 | 40/40 |
| Holdout I (partner rights and IP) | 8 | 12/12 | 12/12 | 1/63 | 108/108 |
| Holdout J (fresh AI-authored copy) | 8 | 6/6 | 6/6 | 0/28 | 47/47 |
| Holdout K (red-team, written by the auditor) | 24 | 32/32 | 32/32 | 0/100 | 137/137 |
| Holdout L (blind, written by Codex GPT-6 Sol) | 10 | 20/20 | 20/20 | 1/54 | 98/98 |
| Holdout M (red-team paraphrase; development score) | 14 | 34/67 | 23/67 | 0/19 | 88/88 |
| Holdout N (blind, Claude Opus 5.5; development score) | 12 | 21/27 | 16/27 | 1/90 | 201/201 |
| Holdout O (blind, Claude Opus 5.5; development score since the fixes; frozen first run below) | 16 | 43/45 | 39/45 | 1/185 | 335/335 |
| **Holdout P (blind, Claude Opus 5.5, after the Holdout O fixes; second run after source linking, not a first run; frozen first run below)** | 18 | **40/50** | 34/50 | **37/297** | 422/422 |
| Holdout Q (development set, Claude Opus 5.5; written to develop source linking; never a blind result) | 18 | 39/50 | 33/50 | 27/295 | 469/469 |

Across the **twelve older populated test sets** (Holdout D is still empty): 135 emails; 204/204 planted mistakes caught; 203/204 with the expected verdict; 202/204 with the expected policy reason; 5/762 false positives on labeled correct claims; 1,248/1,248 verdicts with source and owner. These are **post-fix development scores**, mostly on material used during development. Holdouts M and N are development scores too: both were known while the sentence pass and the unverified-detail rule were built. Holdout O's row is a development score as well: after its frozen first runs (below), its failures were diagnosed and general rules added (`c955d28`), so 43/45 and 1/185 are scores on a set the fixes were written from, not generalization. Holdout P's row is the current checker, which is its second run after source linking (below), not a first run; its frozen first run (40/50, 38/297) stays its blind result. Holdout Q's row is a development score: the set was written to develop source linking and its failures were read. The five newest sets are not pooled with the older twelve. The derived combined row is excluded from the totals. The detailed generated table is available with `npx tsx scripts/metrics-table.ts`.

**First runs tell a different story.** Before later fixes, four fresh-phrasing sets caught 37/57 planted issues (64.9%). Four sets testing new error types caught 16/42 (38.1%) before their detectors or rule changes. These groups and their commit provenance are in `eval-results/first-runs.json`. Holdout J was written by Codex after the Release 5 checker and committed at `f1070a9` before scoring; its untouched first run was 6/6 caught, 5/6 with the expected policy reason, and 0/28 false positives (`eval-results/first-run-j.json`). Its included-breakfast promise was blocked under audience eligibility rather than its annotated property-fact contradiction. It is a small synthetic, outcome-blind check, not an independent human-written sample ([protocol](docs/HOLDOUT_J_PROTOCOL.md)).

Release 6 adds two frozen first runs. **Holdout K** is a red-team set the auditor wrote from the Nov 4 probe emails after reading the checker, committed at `0ccac8e` before any fix. Its first run caught 8/32 planted issues (5/32 expected verdict, 2/32 expected reason) with 7/100 false positives (`eval-results/first-run-k.json`). It shows the audit's gaps are closed, not how the checker generalizes ([protocol](docs/HOLDOUT_K_PROTOCOL.md)). **Holdout L** is the generalization check: Codex GPT-6 Sol wrote it from the registry data and the verification policy only, without reading the checker's code or running it, and it was committed at `70921f4` before scoring. Its first run caught **15/20** planted issues (75%, 95% CI 53–89%; 15/20 with the expected verdict and reason) with 5/54 false positives (`eval-results/first-run-l.json`). Its misses then drove generic fixes, so its 20/20 above is a development score ([protocol](docs/HOLDOUT_L_PROTOCOL.md)).

Nov 12–13 added four sets. **Holdout M** is a red-team paraphrase set the reviewing model wrote from probe emails after reading parts of the extractor (not blind); its frozen first run caught 27/67 with 0/19 false positives (`eval-results/first-run-m.json`, [protocol](docs/HOLDOUT_M_PROTOCOL.md)). **Holdout N** was written blind by Claude Opus 5.5 from the data and policy; its first run caught 18/27 (66.7%) with 6/90 false positives (`eval-results/first-run-n.json`, [protocol](docs/HOLDOUT_N_PROTOCOL.md)). The sentence pass and the detail rule were then built with both sets known. **Holdout O** was written blind by Claude Opus 5.5 after that work and scored once per mode with no checker change. Rules only: **35/45 caught (77.8%; 95% CI 63.7–87.5%)**, 27/45 expected verdict, **22/185 false positives (11.9%)** (`eval-results/first-run-o.json`). With the local model: **38/45 (84.4%; 71.2–92.3%)**, 29/45 expected verdict, **30/185 false positives (16.2%)** (`eval-results/first-run-o-llm.json`). Both catch rates are below the 85% target, and the false-alarm rate is much higher than on any earlier set ([protocol](docs/HOLDOUT_O_PROTOCOL.md)). Every failure was then diagnosed by mechanism and only rules that can be stated in one general sentence were added, tested on invented sentences; three were left unfixed on purpose ("The Market" outlet name, a fabricated facility beside a checked claim, "which night is free" wording; see `DECISIONS.md`). Holdout O now scores 43/45 with 1/185 false positives rules only and 44/45 with 6/185 with the local model, but those are development scores.

**Holdout P is the clean blind measurement of the checker.** Claude Opus 5.5 wrote it after the Holdout O fixes: 18 emails in varied copywriter voices, 50 planted mistakes, 297 correct claims with many hard negatives, from the registry and the decision table only, without running the checker or reading its code. It was committed at `9024a3d` before scoring and scored once per mode with no checker change ([protocol](docs/HOLDOUT_P_PROTOCOL.md)). Rules only: **40/50 caught (80.0%; 95% CI 67.0–88.8%)**, 34/50 expected verdict, **38/297 false positives (12.8%; 9.5–17.1%)**, 6 unlabeled flags (`eval-results/first-run-p.json`). With the local model: **43/50 (86.0%; 73.8–93.0%)**, 35/50 expected verdict, **66/297 false positives (22.2%; 17.9–27.3%)**, 17 unlabeled flags (`eval-results/first-run-p-llm.json`, 0 failed calls). The model's 86% is just above the 85% target, but its interval spans the target.

- **False alarms are the main unsolved problem.** About 13% of true claims are flagged by rules and about 22% with the model, against under 1% on the twelve older sets (5/762 rules, 7/762 with the model). The second run after source linking (below) flags 37/297 rules only and 49/297 with the model, still about 1 in 8 and 1 in 6. Rules only, the 38 are 16 CLARIFY `PARTIAL_COVERAGE` (11 of them on true room prices), 12 CLARIFY `NO_SOURCE`, 5 ESCALATE `FEE_DISCLOSURE` and 5 ESCALATE `CONTRADICTS_SOURCE`, so 10 true claims are escalated as blockers. With the model it is the same 38 plus 28 more, all CLARIFY `NO_SOURCE`. The result files do not record which extractor produced each claim; they show that 27 of those 28 are true claims the rules-only run did not extract at all (one was extracted in both modes and passed with rules only).
- **Fixing one set's wording does not generalize.** The 25 rules written from Holdout O's failures took Holdout O from 35/45 and 22/185 to 43/45 and 1/185, yet the next blind set scored about the same as Holdout O's first run: rules only, 77.8% → 80.0% caught and 11.9% → 12.8% false alarms. Per-set development scores overstate what a reviewer would see on new copy. Source matching that does not depend on wording patterns is now built (source linking, below), but its effect on unseen copy is not established. The date-coverage rule behind `PARTIAL_COVERAGE` was reviewed without reading Holdout P: one hypothesis changed no verdict on any set and was dropped, so the cause of the 16 `PARTIAL_COVERAGE` false alarms in P's first rules-only run is still unknown (finding it means reading Holdout P). Measurement on real reviewer-labelled copy is not done.
- **What this means for use.** On new copy ClaimCheck is a triage aid that routes most mistakes, and a noticeable share of true claims, to a person. It is not a gate that can approve copy on its own.
- No fix was made from Holdout P, but after its second run it is no longer untouched in the strict sense (below). Its frozen first runs remain its clean result; if a fix is ever made from it, its later scores become development scores.

**Source linking and Holdout P's second run (Nov 13).** Source linking was developed on **Holdout Q**, a development set (18 emails, 50 planted mistakes, 295 correct claims, ids `HR-`; [protocol](docs/HOLDOUT_Q_PROTOCOL.md)) that Claude Opus 5.5 wrote the same way as Holdout P, so that the redesign had fresh failures to learn from while Holdout P stayed unread. Its failures were read and the checker changed, so every Holdout Q score is a development score, never a blind result: rules only 39/50 caught and 27/295 false alarms; with the local model and linking 45/50 and 26/295. Measured during the work and recorded only in `DECISIONS.md`: rules-only false alarms were 33/295 before the two price rules, and the model without linking gave 45/50 and 45/295. Holdout P was then scored once per mode at `86d7b7d`, totals only, with no failure read (`eval-results/second-run-p.json`, `second-run-p-llm.json`; the first runs stay frozen):

| Holdout P | First run (old checker) | Second run (`86d7b7d`), not a first run |
|---|---|---|
| Rules: caught | 40/50 (80.0%; 67.0–88.8%) | 40/50 (80.0%; 67.0–88.8%) |
| Rules: false alarms | 38/297 (12.8%; 9.5–17.1%) | 37/297 (12.5%; 9.2–16.7%) |
| Local model: caught | 43/50 (86.0%; 73.8–93.0%) | 42/50 (84.0%; 71.5–91.7%), with linking |
| Local model: false alarms | 66/297 (22.2%; 17.9–27.3%) | 49/297 (16.5%; 12.7–21.1%), with linking |

Linking on Holdout P asked about 59 statements: 17 passed, 1 took the record's own status, 1 became a contradiction, 11 stayed a question naming the closest record, and 0 calls failed. Linking removed 17 of the model run's 66 false alarms, and one catch was lost (43 → 42; which one is not known, because the failures were not read). The intervals overlap, so neither the fall in false alarms nor the lost catch is established at this sample size. Rules-only mode is essentially unchanged: the price rules that removed 6 false alarms on Holdout Q removed 1 here. Neither run shows the 85% target is met: the first run's 86% has an interval that spans it, and the second run is 84%. This is **not a first run**, and Holdout P is no longer untouched in the strict sense, for three reasons recorded in `DECISIONS.md` ("Source linking"): the direction of the redesign came from Holdout P's aggregate first-run counts by reason code; while testing a date-coverage hypothesis the reviewer counted how many Holdout P verdicts it changed (none) without reading them; and a verdict comparison printed a few Holdout P lines showing the all-in price rule clearing fee flags in two of its emails. No change was made in response to any of these. A further blind set is needed for any later claim of generalization.

The saved local-model run in `eval-results/latest-llm.json` (Nov 14, after source linking; `nemotron-3.5-lightning:30b` via Ollama; extraction pass, sentence pass and source linking; 0 failed model calls, 1 failed link call in one email) covers all seventeen populated sets. On the twelve older sets it keeps 204/204 caught and 203/204 exact, with 7/762 false positives against 5/762 for rules alone. On Holdout M it catches 59/67 (rules 34/67) with 0/19 false positives, on Holdout N 24/27 (rules 21/27) with 1/90 (rules 1/90), on Holdout O 44/45 (rules 43/45) with 3/185 (rules 1/185), and on Holdout Q 45/50 (rules 39/50) with 26/295 (rules 27/295); all are development scores. On Holdout P it gives 42/50 with 49/297 (rules 40/50, 37/297), the same as P's second run. One regression, from the Holdout O fixes: Holdout M with the model fell from 60/67 to 59/67, because the sentence pass only reads sentences in which the rules found nothing; once a new rule partly covered the sentence holding `HM-07-m7` ("river views", no source), that statement was no longer sent to the model. On the check screen, the PASS card in that sentence says "Other claims in this sentence have their own cards; the remaining wording was not checked." This is a comparison on known sample corpora; Holdout P's frozen first runs above are the blind unseen-copy result, and its second run is not a first run.

**Fabrication stress test** (local model, 180 drafts, 0 failed calls, `eval-results/fabrication.json`): 618 of 3,407 extracted claims (18.1%) did not pass the verifier, an upper bound on invention that also counts verifier strictness; 155 of 180 drafts held at least one; the model used a `[NEEDS SOURCE]` placeholder for 9 of 360 missing facts. The local model almost never uses the placeholder, so the deterministic verifier gate, not the drafter, is what stops invented facts.

Not done: no hosted-model evaluation (no API key; the local model is the shipped LLM); no further blind set after Holdout P's second run, so no later claim of generalization can be made; the cause of Holdout P's `PARTIAL_COVERAGE` false alarms is unknown; the recorded demo backup is still to be made; the human reviewer study is on hold by the team's decision, so time saved, reviewer agreement and trust remain unmeasured; voice calibration has no human scores; teammate-written Holdout D is empty; real-registry integration is out of scope. Study records persist in `/.study/` outside Reset demo. See the [human-study protocol](docs/HUMAN_STUDY.md), [Holdout D guide](docs/HOLDOUT_D_GUIDE.md), [fabrication method](docs/FABRICATION_METHOD.md) and [MCP guide](docs/MCP.md).

### How strong is this evidence? (details on `/research` and in `docs/TECHNICAL_REPORT.md`)

| Measure | Result | What it says |
|---|---|---|
| All six sets, 95% Wilson interval | 117/117 caught (96.8–100%) · 3/462 false positives | 100% is the point estimate; with 12–15 mistakes per holdout, each set alone only supports ~76–80%+ |
| **First contact** (recorded from commits) | Fresh phrasing: 37/57 caught; new error types: 16/42 before their rules; Holdout J: 6/6 (0/28 FP); Holdout K (red-team): 8/32 caught, 7/100 FP | Current post-fix totals are optimistic; K was written after reading the checker; J is AI-authored and small |
| **First contact (Holdout L, blind)** | 15/20 caught (75.0%; 53.1–88.8%) · 15/20 expected verdict and reason · 5/54 false positives | Another model wrote 10 emails from the data and policy only, without the checker's code: the generalization estimate for Release 6, below the 85% target and small |
| First contact (Holdouts M and N) | M (red-team): 27/67 caught, 0/19 FP · N (blind): 18/27 (66.7%; 47.8–81.4%), 6/90 FP | Both were then used to build the sentence pass and detail rule, so their later scores are development scores |
| **First contact (Holdout O, blind, scored once per mode)** | Rules: 35/45 (77.8%; 63.7–87.5%) · 22/185 FP (11.9%; 8.0–17.3%) · with the local model: 38/45 (84.4%; 71.2–92.3%) · 30/185 FP (16.2%; 11.6–22.2%) | The clean measurement before the Holdout O fixes: below the 85% target, and the model's three extra catches cost eight extra false alarms |
| Holdout O after its fixes (development) | Rules: 43/45 (95.6%; 85.2–98.8%) · 1/185 FP (0.5%; 0.1–3.0%) · with the local model: 44/45 (97.8%; 88.4–99.6%) · 6/185 FP (3.2%; 1.5–6.9%) | Written from O's own failures, so not generalization; Holdout P (next row) is the clean number |
| **First contact (Holdout P, blind, after the O fixes, scored once per mode)** | Rules: 40/50 (80.0%; 67.0–88.8%) · 38/297 FP (12.8%; 9.5–17.1%) · with the local model: 43/50 (86.0%; 73.8–93.0%) · 66/297 FP (22.2%; 17.9–27.3%) | The clean measurement of the checker before source linking: about the same as O's first run, so the O fixes did not generalize; false alarms are the main unsolved problem; a triage aid, not an approval gate |
| Holdout P second run, after source linking (not a first run) | Rules: 40/50 (80.0%; 67.0–88.8%) · 37/297 FP (12.5%; 9.2–16.7%) · with the local model and linking: 42/50 (84.0%; 71.5–91.7%) · 49/297 FP (16.5%; 12.7–21.1%) | Scored once per mode, totals only; the intervals overlap the first run's, so neither the fall in false alarms nor the lost catch is established; P is no longer strictly untouched |
| Holdout Q (development set) | Rules: 39/50 (78.0%; 64.8–87.2%) · 27/295 FP (9.2%; 6.4–13.0%) · with the local model and linking: 45/50 (90.0%; 78.6–95.7%) · 26/295 FP (8.8%; 6.1–12.6%) | Written to develop source linking; its failures were read, so never a blind result |
| **Ablation** (one layer removed at a time, pooled) | value-only grounding 72/117 (61.5%) · time-blind 108 · place-blind 96 (FP 3 → 22) · status-blind 113 · no legal rules 113 · no safety net 116 | Each layer catches mistakes no other layer does; "does any source say this value?" misses 45 of 117 |
| **Mutation** (systematic variants, 73 seed emails) | 1,177/1,313 flagged (89.6%) · 266/266 rewordings and neutral additions kept | Robust to value, date, scope and link changes and to paraphrase |
| …on **held-out** text written before the fixes | E3b (new words): superlative wording 27/73 (37%) · facilities in new sentence frames 4/73 (5.5%). E8 (net inside backed sentences): other wording 24 → 61/73 · wording that opens the sentence 0 → 46/73. Release 6's new families later lifted the E3b pair to 36/73 and 13/73, a post-fix result because those lists were in the repository | A fix generalizes along the axis it changes: new words don't carry over, a new place to look does. The long tail is the case for the LLM extraction pass, verified by the same deterministic checker |

---

## Architecture

```
/data          enterprise + brand packs, 4 hotels, 179-source sample authority registry (rate grid, fees, offers, elite benefits, link
               repository, exception register, enterprise campaigns, US + EU legal rule sets, claim substantiation
               file), campaign participation, data source inventory, ownership index, past emails, lexicons,
               demo scenarios, test corpora
/lib/domain    Zod schemas + types, registry access, labels
/lib/authority content authority map + owner routing (pure functions)
/lib/scope     source selection: brand/hotel/region scope, opt-ins, send/booking/stay dates
/lib/extract   rule-based claim extraction: families.ts, dates.ts, rules.ts, html.ts (HTML email canonicalization),
               contacts.ts (phone numbers, email addresses), new-families.ts (taxes, distances, renovation, reviews,
               awards and rankings, competitor comparisons, urgency, scarcity), offer-conditions.ts (nights of the week,
               minimum stay, advance purchase, blackouts, refundability), merge-fields.ts (safe list vs. claims)
/lib/verify    legal rules first (region rule sets), candidates, links, exceptions, decision table, checks, next steps,
               fixes, email-level checks (opt-out, sender address, terms)
/lib/review    approval gate, SHA-256 hash lock, edit-after-check diff, audit record, apply-all.ts (apply all safe fixes),
               audiences.ts (audience eligibility sweep), monitor.ts (scheduled validity and drift monitoring),
               post-approval drift + impact analysis (drift.ts), hash-chained audit trail (chain.ts)
/lib/temporal  send-window analysis: exact publish-window and person-attested freshness breakpoints
/lib/api       integration API v1: request/response schemas, dry-run check, scope, pre-send approval status and HTML
               lookup, OpenAPI; API-key guard and rate limits (http.ts)
/lib/auth      demo personas and server-side permissions; optional access code and signed cookies (access.ts)
/lib/voice     six deterministic mechanics + four tone dimensions; brand fidelity gates
/lib/generate  template drafter (copy from brand packs; placeholders for missing facts); claim-library.ts; LLM drafting in /lib/llm
/lib/llm       optional model calls (Anthropic or Ollama, Zod-validated, optional answer cache): drafting, extraction,
               sentence pass (triage.ts), source-linking proposals (link.ts), voice profiles
/lib/link      source linking in LLM mode: registry catalog (catalog.ts), deterministic guards (guards.ts), decision
               (decide.ts) and replay into verdicts (apply.ts)
/lib/impact    impact model behind /impact (review time and cost under labelled assumptions)
/lib/eval      corpus loader, harness + metrics, CSV, blind test, fabrication stress test, Wilson intervals,
               ablation, mutation + metamorphic testing
/lib/sme       SME briefing pack (Markdown + CSV)
/lib/runtime   JSON runtime state in /.runtime (overrides, tickets + SLAs, submissions, checks, approvals, sessions, ratings)
proxy.ts       Next 16 proxy (formerly middleware): optional access-code gate, signed demo session cookie
instrumentation.ts optional in-process monitoring timer (CLAIMCHECK_MONITOR_INTERVAL_MIN)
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
  before the Release 4 fixes, rules caught 37% of new superlative wordings and 5.5% of fabricated facilities in new
  sentence frames. Release 6's new claim families lift those to 49% and 18%, but that is a post-fix measurement
  (`/research`). The verifier can only judge the claims it is given; the check screen counts the sentences it was given
  nothing from. On blind Holdout P's frozen first runs (the clean blind measurement of the checker), rules missed 10 of 50
  planted mistakes and the local model 7 of 50, and 38 and 66 of 297 correct claims were flagged. Its second run after source linking (not a first run) flagged 37 and 49. Holdout O's failures
  were fixed by 25 general rules, but the next blind set scored about the same as Holdout O's first run: wording rules
  fixed from one set do not generalize.
- The AI sentence pass reads only sentences in which the rules found nothing. Once a rule claim partly covers a
  sentence, another unsupported statement in it is not sent to the model (Holdout M's `HM-07-m7`, lost after the Holdout
  O fixes); the PASS card says the rest of the sentence was not checked ("Other wording in this sentence was not checked", or, when the sentence has other claim cards as in HM-07, "the remaining wording was not checked").
- Email-level checks find an opt-out line and a postal address in the text; consent records and sender headers live in
  the CRM and email platform, outside this prototype.
- Most corpora were written by the development team. Holdout J was AI-authored after the checker and scored before
  feedback, but is small and synthetic. Holdout K is an adversarial red-team set written after reading the checker.
  Holdout L is a fresh blind set written by Codex GPT-6 Sol without seeing checker code. Holdout M is a red-team set and
  Holdout N a blind set later used for development. Holdout O was blind and its first runs are frozen, but it has since been used for development, and it is AI-authored and small (45 planted
  mistakes), by the same model that implemented much of the checker. Holdout P (50 planted mistakes) has the same author
  and the same caveats; no fix was made from it, but after its second run it is no longer untouched in the strict
  sense. Holdout Q, by the same author, is a development set. A teammate-written blind Holdout D and verdicts on
  real marketing copy remain untested.
- Fee disclosure checks that a correct all-in total is stated, not how prominently it is displayed.
- The "from" price rule checks the lowest approved comparable rate for the whole stay, but the registry has no
  live room inventory to prove that enough rooms are actually bookable at that price.
- Legacy corpus campaigns lack `audienceSegment`, so their eligibility check is `na`. Freshness thresholds and
  person/system maintenance modes are SAMPLE policy; with current sample timestamps, rates and links need owner
  Re-verify before the pre-send gate clears.
- Legal rules are simplified team policies for the prototype, not legal advice.
- Link and contact checks match registered pages and records offline; they do not fetch pages or ping external servers.
- Text inside images cannot be checked; HTML canonicalization flags images without alt text for human review.
- SLAs, helplines and FAQ pages are sample values; business hours ignore holidays and time zones (UTC weekdays).
- LLM mode has been evaluated with the local model only (Ollama; `eval-results/latest-llm.json`, all seventeen sets),
  which is the shipped LLM; no hosted model has been evaluated. The fabrication test has run on the local model only.
  Voice calibration has zero human scores and the manual/tool study is on hold with no participants. Holdout D awaits
  a teammate.
- Source connections, review-phase gates and the recall remediation matrix are proposals or SAMPLE policy, not live
  Marriott integrations or approved compensation.
- Local demo state is a JSON file (with corrupt-state recovery). The access code (`CLAIMCHECK_ACCESS_CODE`) is a shared
  secret for hosted demos, not enterprise SSO. Personas enforce server-side hotel, reviewer and record-owner permissions,
  but anyone can switch persona in local demos. With `CLAIMCHECK_API_KEY` set, API calls need that key or a signed
  browser cookie; without an access code, every page visitor gets that cookie, a local-demo convenience. Rate limits
  key on the API key or a signed cookie, and on the client IP only behind a trusted proxy (`CLAIMCHECK_TRUST_PROXY=1`).
  Monitoring runs on page view, from `npm run monitor` (cron), `POST /api/v1/monitor/run` or an optional in-process
  timer (`CLAIMCHECK_MONITOR_INTERVAL_MIN`); production would use an external scheduler.
- The Docker image runs as the non-root `node` user with a `/api/health` health check (302 MB of content; built, run
  and probed on every page on Nov 5). It is a demo container, not a hardened production image.
- The dependency upgrade to Next 16.4.4 and Zod 4.6.7 resolved the previously reported production audit advisories;
  CI reruns the audit. This does not replace deployment security review.

## What production would need

Connectors to the systems of record named in the data source inventory (revenue management, loyalty promotions, the
campaign calendar and opt-ins, property information, the web CMS / link manager, the exception tracker); SSO with roles
and owner-only approvals backed by trusted identities; a transactional database; the ownership index in the ticketing
system with real SLAs; integration with the local-marketing approval workflow and email platform (export and pre-send
checks, never sending — `/api-docs` is the prototype); scheduled drift checks with owner alerts and write-once audit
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
