# ClaimCheck — Complete System Specification & Technical Write-Up

> Draft v3, checked against the repository at commit `0a0f08d` (E8c, Oct 28, 2026) with a clean working tree. v2 was
> reviewed line by line at `8ddd136`; v3 adds the two features committed since (E7, pre-flight while drafting; E8, the
> safety net inside sentences that have claims) and re-verifies the counts. Purpose: describe the project completely
> enough that another engineer could rebuild it 1:1, and give a reviewer enough context to suggest improvements for a
> graduate-level capstone. Every number below was re-derived from code, data or the committed `eval-results/*.json`
> files, not copied from other documents.

---

## 1. Project context, problem framing and core thesis

### 1.1 Academic and sponsor context
- **Project:** **ClaimCheck** — "Temporal authority checks for brand marketing emails — POC"
- **Program:** MSIS graduate capstone, Indiana University Kelley School of Business
- **Sponsor:** Accenture (prompt: *"Whose Voice is it Anyway? Safeguarding Brand Identity & IP in AI"*)
- **Target enterprise:** Marriott International
- **Team:** Aahan Bajaj, Toluwalase Iyelolu, Sphoorthi Malladad, Aashish Solipuram (technical lead)
- **Final presentation:** Dec 11, 2026
- **Data policy:** every record is sample data modeled on public information (role names only, fictional hotels,
  reserved `.example` domains, text wordmarks only). ClaimCheck never sends email.

### 1.2 Situation → Complication → Question (SCQ, `data/scq.ts`)
- **Situation:** Marriott runs a multi-brand portfolio where roughly 66% of rooms are franchised and 32% managed (2025
  Form 10-K). At franchised hotels, promotional emails are often written by the owner's staff, and Marriott must
  approve local marketing before it goes out. Marriott wants an enterprise-wide AI capability, starting with W Hotels
  and Courtyard by Marriott, that helps property marketers get approved promotional email out faster.
- **Complication:**
  1. Companies are accountable for what their channels say:
     - *Moffatt v. Air Canada* (2024 BCCRT 149): the tribunal held Air Canada liable for its chatbot's wrong fare advice.
     - UK ASA rulings against hotel "from" price ads (Hilton, Accor, Travelodge) whose advertised rates applied to too
       few rooms or dates.
     - Marriott's 2023 Pennsylvania settlement ($225,000) over resort-fee disclosure.
     - US FTC Rule on Unfair or Deceptive Fees (16 CFR Part 464, effective May 12, 2025): lodging ads that show a price
       must show the total including mandatory fees.
     - Also modeled: US CAN-SPAM, EU ePrivacy Directive 2002/58/EC Art. 13, EU UCPD 2005/29/EC, FTC Green Guides
       (16 CFR 260), EU Directive 2024/825 (empowering consumers for the green transition).
  2. Ungrounded generative AI invents facts, and an upbeat brand voice encourages "people-pleasing" invention.
  3. The tool must be fast and trusted enough that marketers adopt it.
- **Question (problem statement):** *How do we help property marketers get approved content out faster, while showing
  who backs each claim and whether it is still current before anything is sent?*
- `data/scq.ts` also holds the SME agenda (10 open questions for a data-governance expert), which the SME briefing pack
  and `/data-sources` reuse.

### 1.3 Core thesis: temporal authority
Making AI *sound* like a brand is easy. The hard part is verifying that **every factual claim** (price, fee, offer,
loyalty perk, hotel fact, brand term, restricted phrase, link) is backed by a source that is simultaneously:
1. **Approved** (`status = approved`, not `draft` or `retired`),
2. **In scope** for the campaign's brand, property and region (US or EU),
3. **Opted in**, if the source belongs to an enterprise campaign,
4. **Valid on all three dates** (inclusive):
   - send date ∈ source publish window,
   - campaign booking window ⊆ source booking window,
   - campaign stay window ⊆ source stay window.

Formally, for campaign c = (b, p, r, d, W_book, W_stay) with d ≤ end(W_book(c)):

> authoritative(s, c) ⇔ status(s) = approved ∧ b ∈ B(s) ∧ p ∈ P(s) ∧ r ∈ R(s) ∧ optedIn(p, campaign(s)) ∧
> d ∈ W_pub(s) ∧ W_book(c) ⊆ W_book(s) ∧ W_stay(c) ⊆ W_stay(s)

Empty scope arrays mean "applies to all"; an absent booking or stay window means "not date-bound" (coverage `unbound`);
`optedIn` is vacuously true for a source without an `enterpriseCampaignId`.

### 1.4 Non-negotiable principles
1. **Generator ≠ verifier (defense in depth).** The drafter may tag sources; the verifier ignores the tags, re-extracts
   claims from the final text and verifies them from scratch. `lib/extract`, `lib/verify` and `lib/pipeline.ts` may not
   import `lib/generate` or `lib/llm` (enforced by `tests/audit/independence.test.ts`).
2. **Deterministic verification.** `lib/verify` never calls an LLM. An optional LLM may help with drafting, an extra
   extraction pass (quotes must appear verbatim) and voice scoring, but every claim is judged by the same pure decision
   table.
3. **Never pass by default.** No flag → CLARIFY / NO_SOURCE.
4. **No invention.** Fixes use only values, copy or URLs from approved, in-scope, date-valid sources, or arithmetic the
   fix states (rate or package + mandatory fee × nights) (`tests/audit/no-invention.test.ts`). When a fact is missing,
   the drafter writes `[NEEDS SOURCE: …]`.
5. **100% provenance.** Every verdict has an owner (routed by content type and operating model) and either resolvable
   source ids or an explicit NO_SOURCE / UNRESOLVED_PLACEHOLDER (`tests/audit/provenance.test.ts`).
6. **Human gate; never sends.** No email-sending code or dependency (`tests/audit/never-sends.test.ts` scans for
   nodemailer, SES, SendGrid, SMTP and similar). Approval is blocked while any claim is CLARIFY/ESCALATE or any required
   email element is missing, unless overridden with a logged justification of at least 20 characters
   (`MIN_JUSTIFICATION` in `lib/review/gate.ts`), and it is locked to the SHA-256 of the exact checked text.
7. **Authority over time.** Exact send-window analysis, drift monitoring of approved emails until send, impact previews
   before registry edits, a hash-chained audit trail and a dry-run pre-send API.
8. **Generic logic, data-driven brands.** No file under `/lib` may name a corpus email or quote a long test string; no
   logic file may name a corpus id; no file under `/lib`, `/app` or `/components` may hard-code a brand id (§12.7).

---

## 2. Tech stack, scripts and repository structure

### 2.1 Stack (versions from `package.json`)
- **Runtime:** Next.js 16.3.6 (App Router, Server Actions, Route Handlers), React 19.2.8 / React DOM 19.2.8,
  TypeScript 5.9.3 (strict), Node ≥ 20 (`engines`; developed on Node 22 via nvm in WSL).
- **Styling:** Tailwind CSS 4.3.3 via `@tailwindcss/postcss` 4.3.3; a system font stack defined in `app/globals.css`
  (`--font-sans: ui-sans-serif, system-ui, …`), with no `next/font`, so it works offline. `next.config.ts` is empty
  (defaults).
- **Validation:** Zod 4.6.5, also used through `z.toJSONSchema()` for the OpenAPI 3.1 document and Ollama structured
  output.
- **Optional LLM:**
  - Anthropic SDK 0.129.0 — `messages.parse` + `zodOutputFormat`, `output_config.effort: "low"`, one retry.
  - Ollama — `/api/generate` with a JSON-schema `format`, `think: false`, 120 s timeout, a fenced-JSON fallback parse.
- **Dev tooling:** Vitest 5.0.2 (`vitest.config.mts`: Node environment, `@` alias to the repo root, includes
  `tests/**/*.test.ts` and `lib/**/*.test.ts`); Playwright `^1.63.0` + `@axe-core/playwright` `^4.13.0`; tsx 4.23.15
  for CLIs; ESLint 9.39.5 + `eslint-config-next` 16.3.6; `@next/env` 16.3.6 (loads `.env.local` in scripts);
  `@types/node` 22.20.5, `@types/react` 19.2.18, `@types/react-dom` 19.2.7.
- **Measured test counts (run at `0a0f08d`):** `npm test` → **354 tests in 39 files, all passing**. Playwright has
  **34 tests**: 13 in `e2e/smoke.spec.ts` and 21 in `e2e/a11y.spec.ts` (18 routes × axe WCAG 2.1 A/AA, plus the review
  draft step with pre-flight issues, the check step and an approved email with drift). Playwright runs one Chromium
  worker at 1440 × 1000 against `next start -p 3210` (180 s test timeout, 45 s expect timeout).
- **Container (optional, untested):** `Dockerfile` is a two-stage `node:22-bookworm-slim` build (`npm ci`,
  `npm run build`, then `npx next start -p 3000`).

### 2.2 Environment variables (names and defaults from `.env.example` and `lib/llm/config.ts`)
| Variable | Default | Effect |
|---|---|---|
| `ANTHROPIC_API_KEY` | unset | Enables Anthropic LLM mode. Unset (and no Ollama) means deterministic mock mode |
| `CLAIMCHECK_MODEL` | `claude-sonnet-5-5` | Anthropic model for drafting, extra extraction and voice rubric (`claude-opus-5-5` is the alternative) |
| `CLAIMCHECK_LLM_TIMEOUT_MS` | 25 000 | Per-call timeout; about 60 000 recommended for Opus |
| `CLAIMCHECK_FABRICATION_MODEL` | `claude-sonnet-4-6` | Model for the fabrication stress test, which varies temperature (current Opus/Sonnet 5.5 models reject temperature) |
| `CLAIMCHECK_LLM` | unset | `ollama` selects the local provider and takes precedence over Anthropic |
| `CLAIMCHECK_OLLAMA_MODEL` | `nemotron-3.5-lightning:30b` | Local model (≈ 24 GB; needs Ollama ≥ 0.40) |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama server |
| `BASE_URL` (scripts only) | `http://localhost:3210` | Target for `scripts/screenshots.ts` and `scripts/demo-shots.ts` |

`.env*` is gitignored except `.env.example`.

### 2.3 npm scripts
| Script | What it does |
|---|---|
| `dev` / `build` / `start` | Next.js dev server, production build, production server |
| `lint` / `typecheck` | `eslint` / `tsc --noEmit` |
| `test` / `test:watch` | `vitest run` / `vitest` |
| `eval` | `tsx scripts/eval.ts`: evaluation over every corpus set in mock mode → `eval-results/latest.json`; `-- --llm` adds an LLM-assisted extraction run → `eval-results/latest-llm.json` |
| `eval:ablation` | Ablation study → `eval-results/ablation.json` |
| `eval:mutation` | Mutation + metamorphic testing → `eval-results/mutation.json` (the pre-fix baselines `mutation-baseline.json` and `mutation-baseline-e8.json` are historical records, never regenerated) |
| `eval:first-runs` | First run of each fresh set, recovered from git with `git show <commit>:<file>` → `eval-results/first-runs.json` |
| `eval:fabrication` | LLM fabrication stress test (90 drafts) → `eval-results/fabrication.json`; does nothing without an LLM |
| `test:e2e` | `next build && playwright test` |

### 2.4 Developer scripts (run with `npx tsx scripts/<name>.ts`)
| Script | Purpose |
|---|---|
| `verdict-snapshot.ts <out> [<before>]` | Snapshot every claim's verdict on every corpus set; with a second file, print the claim-by-claim diff. Required before and after any data or logic change (CLAUDE.md) |
| `send-window.ts [scenario-id …]` | Print send-date sensitivity of demo scenarios (runs of identical verdicts, the workable window, what opens and closes it) |
| `explain.ts <email-id> …` | Print every extracted claim and verdict for corpus emails |
| `reasons.ts [set]` | Planted mistakes with expected vs. actual reason codes, plus unlabeled flags, for one set (default `v2`) |
| `metrics-table.ts [file]` | Markdown table of an eval results file, so reports quote computed numbers |
| `screenshots.ts <dir> <routes…>` | Full-page screenshots at 1440 px (needs a running server) |
| `demo-shots.ts <dir>` | Drives the demo flow in Chromium and screenshots key states (deletes `/.runtime` first) |

### 2.5 Layout
```
/data           config (CITY = "Riverton"), brand packs, brands, features (38), lexicon, owners (10), properties (4),
                links (39), participation (6 opt-in records), inventory (14), past emails (4), SCQ + SME agenda,
                scenarios (13), fabrication briefs (5), sources.ts (registry assembly), corpus/ (6 sets, 73 emails)
/lib/domain     Zod schemas, registry access (staticRegistry, getBrand, getProperty, getOwner), labels, severity
/lib/authority  content authority map (8 categories), owner routing
/lib/scope      source assessment (scope, opt-in, 3 windows), source selection, exclusion reasons
/lib/extract    rule-based extraction (families.ts, rules.ts, dates.ts, text.ts)
/lib/verify     verify.ts, candidates.ts, decision-table.ts, legal.ts, links.ts, fix.ts, next-steps.ts, email-checks.ts
/lib/temporal   send-window.ts
/lib/voice      heuristic.ts (7-dimension rubric), fidelity.ts (two gates + a score)
/lib/generate   template.ts (drafter), accept.ts (LLM-draft acceptance gate)
/lib/llm        config, client (Anthropic + Ollama), fabrication
/lib/review     gate, hash, staleness (LCS diff), apply-fix, audit, chain, drift, source-summary, preflight, types
/lib/runtime    runtime state types, JSON store (/.runtime/state.json), SLA + demo clock
/lib/sme        pack.ts (SME briefing pack, portfolio matrix, governance simulator), freshness.ts
/lib/eval       corpus loader, harness + metrics, Wilson stats, ablation, mutation, fabrication, blind test, CSV, load
/lib/api        v1 schemas + handlers, OpenAPI generator, HTTP helpers
/lib/pipeline.ts checkEmail() + mergeClaims()
/app            14 pages, error.tsx, not-found.tsx, server actions (app/actions/{review,registry,eval}.ts),
                7 route handlers (app/api/*)
/components     42 components: review stepper (campaign, sources, draft + pre-flight panel, check, approve steps),
                claim card, send window, email preview, timer, registry + timeline, inbox ticket + SLA, approved
                controls, data-source explorers (inventory, freshness, governance simulator), evaluate charts + blind
                test + fabrication, research charts, API console, authority tables, nav, badges, UI primitives
/scripts        12 CLIs (§2.3, §2.4)
/tests          39 Vitest files + fixtures (example third brand) + helpers   /e2e  Playwright (2 files)
/eval-results   committed results (§12)   /docs  TECHNICAL_REPORT, ADD_A_BRAND, this file
```
Root project documents: `BUILD_BRIEF.md` (original spec, M0–M10), `SUPPLEMENT_BRIEF.md` (audit items 1–17 and sponsor
feedback F1–F15), `PROGRESS.md`, `DECISIONS.md`, `AUDIT_REPORT.md`, `FEEDBACK_TRACE.md`, `NEXT_RUN_PLAN.md`,
`DEMO_SCRIPT.md`, `README.md`, `CLAUDE.md`, `AGENTS.md`.

---

## 3. Domain model (`lib/domain/schemas.ts`)

### 3.1 Primitives
- `ISODate` (YYYY-MM-DD, real calendar date), `DateWindow { start, end }` with start ≤ end (inclusive)
- `BrandId` = string `/^[a-z0-9-]+$/` (not an enum, so adding a brand pack needs no code change)
- `Region` US | EU · `Currency` USD | EUR · `OperatingModel` managed | franchised
- `ClaimType` rate | fee | offer | loyalty_perk | property_fact | brand_rule | legal_rule | link
- `SourceStatus` approved | draft | retired · `Verdict` PASS | CLARIFY | ESCALATE
- `ReasonCode` (15): LEGAL_RULE, FEE_DISCLOSURE, UNAPPROVED_LINK, SOURCE_CONFLICT, EXCEPTION_ACTIVE,
  CONTRADICTS_SOURCE, EXPIRED, NOT_YET_VALID, NOT_PARTICIPATING, OUT_OF_SCOPE, PARTIAL_COVERAGE, LINK_NOT_REGISTERED,
  UNRESOLVED_PLACEHOLDER, NO_SOURCE, VERIFIED
- `InventoryId` `/^INV-[A-Z-]+$/`; `GroundedIn` string ≥ 20 chars (required on every SAMPLE record)

### 3.2 Registry entities
- **Owner** `{ id, role, team, owns[], operatingModels[], description, slaHours, faqLinkId, helpline, escalatesTo, inventoryId, groundedIn }`
- **Brand (brand pack)** `{ id, name, shortName, domains[], theme{accent, accentSoft}, copy (drafter templates), registerWords[], nameMasks[], positioning, voiceDescriptors[], voiceDo[], voiceDont[], bannedPhrases[], exclusiveTerms[], requiredElements[] (compliance gate), toneTargets{funny_serious, formal_casual, respectful_irreverent, enthusiastic_matter_of_fact} (each target 1–5, rationale, groundedIn), ipRules[], style{maxAvgSentenceWords, maxExclamationsPer100Words, secondPersonExpected}, voiceNote, inventoryId, groundedIn }`. The voice rubric has six deterministic mechanics dimensions and four tone dimensions, adapted from [Kate Moran, Nielsen Norman Group, *The Four Dimensions of Tone of Voice* (2016)](https://www.nngroup.com/articles/tone-of-voice-dimensions/). Required email elements are checked separately as a compliance gate.
- **Property** `{ id, brandId, name, city, region, currency, addressLine, amenities: AmenityFact[] {featureId, available, complimentary, detail}, mandatoryFee {name, amount, currency, per:"night"} | null, status, operatingModel, sampleNote, inventoryId, groundedIn }`
- **Source** (discriminated on `claimType`). Base: `id` (`SRC-…`), `title`, `ownerId`, `inventoryId`,
  `enterpriseCampaignId?` (`CMP-…`), `scope {brandIds, propertyIds, regions}`, `publishWindow`, `bookingWindow?`,
  `stayWindow?`, `status`, `version` (`vN`), `provenance` (PUBLIC {url, citation} | SAMPLE {note, groundedIn}),
  `lastVerified`, `subjectKey` (sources about the same fact share it; used for conflicts), `matchTerms[]`, `notes?`.
  Values:
  - rate `{ roomType, amount, currency, per:"night" }`
  - fee `{ feeName, kind: mandatory|optional|none, amount, currency, per: night|stay }`
  - offer `{ offerName, discountPercent?, packagePrice?{amount, currency, nights}, mechanic?: third_night_free|two_for_one, includes[], minNights?, terms }`
  - loyalty_perk `{ perkName, kind: points_multiplier|member_discount|bonus_points|elite_bonus|benefit|property_exception, multiplier?, percent?, points?, featureId?, tier?, exception?, conditions }`;
    `exception = { replacesSourceId, replacesFeatureId, substitute{featureId, amount, currency, description, approvedCopy}, approverRole, reason }`
  - property_fact `{ amenities: AmenityFact[] }`
  - brand_rule: exclusive_terms `{exclusiveTo, terms}` | voice_and_assets `{rules}` | retired_terms `{terms: {term, replacement}[]}`
  - legal_rule: total_price_disclosure | from_price_availability | claim_restriction `{categories (guarantee|superlative|comparison|environmental), requiresLegalReview}` | substantiation `{category}` | email_requirements `{requires: elementId[]}` (each with `summary`)
  - link `{ url (https), label, purpose: property|booking|offer|loyalty|terms|preferences|faq }`
- **InventoryEntry** `{ id, name, level: enterprise|property|governance, ownerRole, scope, refreshCadence, backs[], whyNeeded, productionAnalog, publicBasis }`
- **CampaignParticipation** `{ id (OPT-…), campaignId, propertyId, status: opted_in|declined, decidedByRole, decidedOn, note, inventoryId, groundedIn }`
- **PastEmail** (voice examples only, 4 records) `{ id (PE-…), brandId, approvedOn, subject, preheader, body, voiceNotes, … }`

### 3.3 Campaign, claim, verdict
- **Campaign** `{ brandId, propertyId, region, audience, offerIntent, sendDate, bookingWindow, stayWindow }`, refined: sendDate ≤ bookingWindow.end
- **EmailDraft** `{ subject, preheader, body }`
- **Claim** `{ id ("<part>-<start>-<end>"), part, start, end, text, sentenceId ("<part>:<i>"), claimType, value: NormalizedValue, subjectRefs[], confidence, extractor: rules|llm }`
- **NormalizedValue** kinds: money `{amount, currency, per (night|stay|unspecified), role (rate|package|fee|credit), qualifier (from|exact|total), nights?, feeName?, featureId?, tier?, roomType?}` · no_fee · percent `{value, member, bonusPoints?, tier?}` · multiplier · points · mechanic · feature `{featureId|null, name, complimentary, universal?, unreviewed?, tier?}` · date_range `{start|null, end, role (stay|booking|unknown)}` · offer_ref · brand_term · retired_term `{term, replacement}` · restricted_phrase `{category, phrase}` · link `{url, host}` · placeholder `{need}`
- **Check** `{ id, label, status: pass|fail|na, detail }`; check ids: approved, property_scope, region_scope,
  publish_window, booking_window, stay_window, value_match, legal, fee_disclosure, link_domain, participation, exception
- **SuggestedFix**: replace `{replacement, sourceIds}` | replace_sentence `{replacement, sourceIds}` | remove_sentence | none
- **NextSteps** `{ action, ownerRole, faqUrl, faqLabel, helpline, slaHours, escalatesTo }`
- **VerdictRecord** `{ claimId, result, reasonCode, explanation, matchedSourceIds[], ownerId, routedBecause, authority{category, label, authorityLabel}, checks[], fix, nextSteps?, decision?{rule, flags[]} }`

---

## 4. Data (`/data`)

### 4.1 Properties (fictional city "Riverton", `CITY` in `data/config.ts`)
| Id | Brand | Region | Model | Mandatory fee | Amenities (from `data/properties.ts`) |
|---|---|---|---|---|---|
| `w-riverton` (100 Harbor Street) | W Hotels | US | managed | $35/night destination fee | Heated rooftop pool (complimentary), lounge and bar with DJ programming, spa, valet ($55/night, charged), restaurant, Whatever/Whenever desk (concierge), live DJ, bike rental, pet friendly; **no** self-parking, airport shuttle, EV charging, kids club, business center or club lounge |
| `courtyard-riverton-downtown` (250 Market Avenue) | Courtyard | US | franchised | none | Fitness center, The Bistro (restaurant, beer and wine), meeting space, free Wi-Fi, $18 self-parking, EV charging, free business center, market; **no** pool, spa, valet, bar/lounge, room service, pets, shuttle, kids club, club lounge or kitchenette |
| `courtyard-riverton-airport` (8 Runway Drive) | Courtyard | US | managed | none | Indoor heated pool (modeled under the `rooftop_pool` feature id), whirlpool, free airport shuttle every 30 minutes, The Bistro and Bistro bar, $12 self-parking, EV charging, pets; **no** spa, valet, room service, kids club, club lounge or concierge |
| `courtyard-lisbon-sample` (12 Rua Exemplo) | Courtyard | EU | franchised | none | Exists only to exercise EU legal rules (EUR); €15 underground parking; no pool, spa, valet, bar or shuttle |

The same brand at two operating models (downtown franchised, airport managed) is what exercises owner routing.

### 4.2 Owners and routing (`data/owners.ts`)
Ten role-name owners. Each has a 24-business-hour SLA (`const SLA = 24`, sample), an FAQ link in the link repository
(seven FAQ pages shared among them), a fictional helpline `+1 (800) 555-0101` … `555-0110` and an escalation role.

| Id | Role | Escalates to |
|---|---|---|
| `own-revenue` | Marriott Revenue Management | Regional Director of Revenue Management |
| `own-revenue-fr` | Owner's Revenue Manager (franchisee) | Marriott Franchise Services — revenue support |
| `own-loyalty` | Marriott Bonvoy Loyalty | Loyalty Program Director |
| `own-marketing` | Regional / Property Marketing | Regional Director of Marketing |
| `own-marketing-fr` | Owner's Sales & Marketing Manager (franchisee) | Marriott Franchise Services — marketing approvals |
| `own-propops` | Property Operations | Area General Manager |
| `own-propops-fr` | Owner's General Manager (franchisee) | Marriott Franchise Services — brand standards compliance |
| `own-brand` | Brand Standards | Brand Standards Lead |
| `own-legal` | Legal & Compliance | Associate General Counsel, Marketing |
| `own-digital` | Brand Digital (link repository) | Digital Product Owner, Web |

Routing table `OWNER_ROUTING` (content type × operating model):

| Content type | Managed | Franchised |
|---|---|---|
| rate, fee | Marriott Revenue Management | Owner's Revenue Manager (franchisee) |
| offer | Regional / Property Marketing | Owner's Sales & Marketing Manager (franchisee) |
| property_fact | Property Operations | Owner's General Manager (franchisee) |
| loyalty_perk | Marriott Bonvoy Loyalty | (same) |
| brand_rule | Brand Standards | (same) |
| legal_rule | Legal & Compliance | (same) |
| link | Brand Digital (link repository) | (same) |

### 4.3 Data source inventory (`data/inventory.ts`) — 14 entries
- Enterprise (7): INV-VOICE, INV-PAST-EMAILS, INV-LOYALTY, INV-LEGAL, INV-BRAND-ASSETS, INV-LINKS, INV-CAMPAIGN-CAL
- Property (5): INV-RATES, INV-PROMOS, INV-FACTS, INV-OPTINS, INV-EXCEPTIONS
- Governance (2): INV-SUBST, INV-OWNERS

Each entry has an owner role, scope, refresh cadence, what it backs, **why it's needed** (usually "without it the model
fills the gap by inventing X"), a production analog (e.g., the revenue management system) and a public basis. Every
registry record, brand, property, opt-in, owner and past email carries an `inventoryId`; `tests/data/data.test.ts`
checks that every record links to an entry and every entry is used.

### 4.4 Brand packs (`data/brand-packs/*`)
- **W Hotels** (`w-hotels`): domain `w-hotels.example`; exclusive terms Whatever/Whenever, W Insider, WET Deck,
  W Lounge, WOW Suite, Extreme WOW Suite; banned phrases (cheap, bargain, budget-friendly, no frills, dear valued guest,
  productive, productivity, business traveler); style ≤ 14 words per sentence, ≤ 4 exclamations per 100 words.
- **Courtyard** (`courtyard`): domain `courtyard.example`; exclusive term The Bistro; banned phrases (epic, insane,
  turn up, party all night, lit, wild night, provocative, after-party); style ≤ 20 words per sentence, ≤ 1.5
  exclamations per 100 words.
- **Enterprise** (`enterprise.ts`): shared required elements (unsubscribe, terms and footer), sample enterprise guidance, retired-name source reference and creative zones; brand packs inherit and extend it.
- Each pack also has drafter copy templates (`subjectWithOffer`, `opener`, `offerLineWithParts`, `includesLine`,
  `amenitiesLine`, `ctaLabel`, `otherBrandRiskLine`, … with `{offer}`, `{stay}`, `{parts}`, `{city}`, `{signature}`
  placeholders filled only from sources), an `amenityOrder`, register words for the voice scorer and name masks for the
  blind test.
- **Extensibility proof:** `tests/brand-packs/third-brand.test.ts` adds a test-only brand ("Example Stays",
  `tests/fixtures/example-brand.ts`) as data only and runs it end to end (§12.7). Steps in `docs/ADD_A_BRAND.md`.

### 4.5 Authority registry (`data/sources.ts`, `data/links.ts`) — 131 sources
**Totals:** 25 rate · 9 fee · 20 offer · 17 loyalty_perk (including 1 property exception) · 4 property_fact ·
6 brand_rule · 11 legal_rule · 39 link. By status: **123 approved, 6 draft, 2 retired.** Long-lived records use the
window constant `ALWAYS` = 2026-01-01 … 2027-12-31.

**Rates (25; nightly, USD unless noted; stay window = the named month).**

| Hotel | Nov 2026 | Dec 2026 | Jan 2027 | Feb 2027 |
|---|---|---|---|---|
| W Riverton | Wonderful King $289 · Fabulous King $339 · Spectacular Suite $649 | Wonderful King $329 **draft** · WOW Suite $1,150 **draft** | Wonderful King $259 · Spectacular Suite $589 | Wonderful King $279 |
| Courtyard Downtown | King $159 · Two Queens $169 · King Suite $219 | King $149 **draft** | King $139 · Two Queens $145 | King $129 |
| Courtyard Airport | King $134 · Two Queens $144 | King $124 · Two Queens $134 (approved) | King $119 | King $129 **draft** |
| Courtyard Lisbon (EUR) | King €129 (stay Nov–Dec) · Superior Twin €145 (stay Nov–Dec) | — | King €119 (stay Jan–Mar) | — |

Plus one **retired** rate (Courtyard Downtown "King (weekday)" $179, stay Sep 15 – Nov 15). Publish windows open about a
month before the stay month (Nov rates publish Oct 1 – Nov 30; Dec rates Nov 1 – Dec 31, airport Dec from Oct 15).

**Fees (9).** W destination fee $35/night **mandatory**; W valet $55/night and pet fee $150/stay (optional); Courtyard
Downtown self-parking $18/night, Airport self-parking $12/night and pet cleaning $75/stay (optional); explicit
**"no mandatory fee"** sources (`kind: none`) for Downtown, Airport and Lisbon.

**Offers (20).**

| Id | Offer | Value | Publish → stay | Status |
|---|---|---|---|---|
| `SRC-OFF-WRV-HOLIDAY` | Holiday Weekend Takeover | 20% off, 2-night min, welcome cocktail | Nov 1 – Dec 31 → Dec 18 – Jan 3 | approved |
| `SRC-OFF-WRV-NYE` | New Year's Eve Rooftop Package | $799 for 2 nights, champagne + late checkout | Nov 15 – Dec 31 → Dec 30 – Jan 1 | approved |
| `SRC-OFF-WRV-WINTERWET` | Winter WET Deck Sessions | live DJ + welcome cocktail | Oct 15 – Dec 19 → Nov 7 – Dec 19 | approved |
| `SRC-OFF-WRV-SUMMER` | Summer WET Deck Series | 15% off | May 1 – Sep 15, 2026 (**expired**) | approved |
| `SRC-OFF-WRV-VALENTINE` | Valentine's Weekend Escape | champagne + room upgrade | Jan 15 – Feb 14, 2027 (**future publish**) | approved |
| `SRC-OFF-WRV-LOUNGE` | Lounge Social Hour | two-for-one cocktails | Sep 1, 2026 – Mar 31, 2027 | approved |
| `SRC-OFF-WRV-BLACKFRI` | Black Friday Flash Sale | 30% off | **Nov 27 – Dec 1** (5 days) → Dec 1 – Mar 31 | approved |
| `SRC-OFF-WRV-SPRINGBREAK` | Spring Break Takeover | 20% off, 2-night min | Feb 1 – Apr 15, 2027 | **draft** |
| `SRC-OFF-CYR-BIZ` | Work Week Ready | 15% off Sun–Thu | Oct 15 – Dec 15 → Nov 1 – Dec 20 | approved |
| `SRC-OFF-CYR-HOLFAM-A` / `-B` | Holiday Family Getaway | **$399 vs. $429** for 2 nights, same subject key (deliberate conflict) | Nov 1 – Dec 31 → Dec 18 – Jan 3 | approved |
| `SRC-OFF-CYR-FALL` | Fall Into Savings | 25% off | Sep 1 – Nov 10 | **retired** |
| `SRC-OFF-CYR-3RD` | Extended Stay Saver | third night free, 3-night min | Oct 15 – Dec 15 | approved |
| `SRC-OFF-CYR-PARKSTAY` | Park & Stay | free self-parking, 2-night min | Oct 15 – Jan 31 | approved |
| `SRC-OFF-CYR-SPRING` | Spring Break Family Deal | 20% off | Feb 1 – Apr 15, 2027 (**future publish**) | approved |
| `SRC-OFF-CYR-WEEKEND` | Weekend Recharge | breakfast + late checkout | Dec 1 – Mar 15 | approved |
| `SRC-OFF-CYA-PSF` | Park, Sleep & Fly | $199 for 1 night, parking + shuttle | Oct 1 – Mar 31 | approved |
| `SRC-OFF-CYA-ADVANCE` | Advance Purchase Saver | 15% off, book 14+ days ahead | Oct 15 – Feb 28 | approved |
| `SRC-OFF-CYL-WINTER` | Winter City Break (Lisbon) | 15% off, 2+ nights | Oct 15 – Feb 15 → Nov 1 – Feb 28 | approved |
| `SRC-OFF-CYL-NYE` | New Year in Lisbon | €299 for 2 nights, breakfast + sparkling wine | Nov 15 – Dec 31 | approved |

**Loyalty (17).** Member Rate 10% (all brands); Holiday Double Points 2X (US + EU, publish Oct 15 – Dec 31); W Weekend
Triple Points 3X (**draft**); elite late checkout 2 pm (Gold+) and 4 pm (Platinum+); member Wi-Fi; Courtyard Downtown
business bonus 1,000 points per stay; Platinum breakfast; elite bonus points Silver 10%, Gold 25%, Platinum 50%,
Titanium 75%; elite room upgrade (Gold+); elite welcome gift (Gold+); two **enterprise campaigns**
(`CMP-WINTER-DOUBLE-UP`: 2X, publish Dec 1 – Feb 20, stay Jan 11 – Feb 28, US; `CMP-SPRING-BONUS`: 2,500 points,
publish Feb 15 – Apr 30, 2027, US); and the **exception register** entry `SRC-EXC-WRV-PLAT-BREAKFAST`: at W Riverton the
Platinum breakfast is replaced by a $20-per-night food-and-beverage credit during a restaurant renovation, with approved
guest-facing copy.

**Campaign participation (`data/participation.ts`, 6 records).** Winter Double Up: W opted in, Courtyard Downtown
**declined**, Courtyard Airport opted in. Spring Getaway Bonus: W and Courtyard Downtown opted in, Courtyard Airport
**declined**. (Lisbon has no records; both campaigns are US-only.)

**Property fact sheets (4).** One per hotel, generated from the property's amenity list, so they cannot drift from it.

**Brand rules (6).** W exclusive terms; Courtyard exclusive terms; W voice; Courtyard voice; shared assets rule (text
wordmarks only, no AI-generated logos, partner-brand rights such as Bvlgari); retired names Marriott Rewards,
The Ritz-Carlton Rewards, Ritz-Carlton Rewards, Starwood Preferred Guest, SPG and Bonvoy Rewards → "Marriott Bonvoy".

**Legal rules (11 = 8 rule sets + 3 substantiation records).**

| Id | Kind | Region | In force |
|---|---|---|---|
| `SRC-LEG-US-FTC-FEES` | total_price_disclosure | US | from May 12, 2025 |
| `SRC-LEG-US-SUBST` | claim_restriction (guarantee, superlative, comparison) | US | 2026–2027 |
| `SRC-LEG-EU-UCPD` | claim_restriction, `requiresLegalReview` | EU | 2026–2027 |
| `SRC-LEG-FROM-PRICE` | from_price_availability (ASA) | all | 2026–2027 |
| `SRC-LEG-US-CANSPAM` | email_requirements (unsubscribe, footer) | US | 2026–2027 |
| `SRC-LEG-EU-EPRIVACY` | email_requirements (unsubscribe, footer) | EU | 2026–2027 |
| `SRC-LEG-US-GREEN` | claim_restriction (environmental) | US | 2026–2027 |
| `SRC-LEG-EU-GREEN` | claim_restriction (environmental), `requiresLegalReview` | EU | from Sep 27, 2026 |
| `SRC-LEG-SUBST-BRG` | substantiation (guarantee): "Best Rate Guarantee" | US | 2026–2027 |
| `SRC-LEG-SUBST-CYA-LEED` | substantiation (environmental): LEED Silver | Airport only | from Mar 1, 2026 |
| `SRC-LEG-SUBST-WRV-RENEW` | substantiation (environmental): 100% renewable electricity contract | W only | **ends Dec 31, 2026** (the same sentence passes in November and escalates in January) |

The `from_price_availability` rule is data only: the extractor tags "from" prices (`qualifier: "from"`), but no
verifier code reads either the rule kind or the qualifier (§14).

**Link repository (39).** W Riverton 9 pages, Courtyard Downtown 6, Courtyard Airport 5, Courtyard Lisbon 4, shared
`bonvoy.example` 8 (terms, join, email preferences, privacy, elite benefits, member rates, and the two campaign
registration pages, US only and dated to their campaigns), internal `brandhub.example` FAQ pages 7 (used for owner next
steps, never suggested as email links). Offer pages carry their offer's publish window.

### 4.6 Lexicons
- `data/features.ts`: **38 features** = 26 amenities (rooftop pool, spa, valet, self-parking, fitness center,
  bar/lounge, restaurant, meeting space, Wi-Fi, pet friendly, airport shuttle, EV charging, room service, hot tub,
  sauna, steam room, kids club, concierge, business center, laundry, accessible rooms, market, club lounge,
  kitchenette, bike rental, mobile key) + 12 perks (breakfast, late checkout, early check-in, welcome drink, room
  upgrade, dining credit, spa credit, cabana, bottle service, champagne, live DJ, welcome gift), each with synonyms.
- `data/lexicon.ts`: restricted-language regexes (guarantees, superlatives, comparisons, environmental claims), LLM
  restricted-language cues, fee terms, Bonvoy tiers + `tierCovers()`, placeholder type hints.

### 4.7 Other data
- `data/scenarios.ts` — 13 demo scenarios (§11.1). `data/fabrication-briefs.ts` — 5 briefs with deliberately missing
  facts. `data/past-emails.ts` — 4 approved past emails, used as voice examples only. `data/corpus/` — 6 test sets
  (§12.1), each email a JSON file with `campaign`, `email`, optional `previousEmail` (edit-after-check cases) and
  ground truth.

---

## 5. Claim extraction (`lib/extract`, `lib/pipeline.ts`)

### 5.1 Sentences
`splitSentences` keeps abbreviations followed by a number together ("Dec. 18 through Jan. 3" stays one sentence).

### 5.2 Pattern families and priorities (`lib/extract/families.ts`) — 15 families
Each family returns raw spans with a priority; `resolveOverlaps` keeps the higher-priority span, then the longer one.

| Family | Priority | Produces |
|---|---|---|
| placeholders `[NEEDS SOURCE: …]` | 120 | placeholder, claim type from hint words |
| links (http(s), www., bare domain/path) | 110 | link (canonical key: https, lower-case host without www, no query/fragment/trailing slash) |
| restricted phrases | 100 | restricted_phrase (guarantee/superlative/comparison/environmental) |
| retired terms | 95 | retired_term + replacement |
| offer/program names (registry matchTerms) | 90 | offer_ref with source refs |
| money ($, US$, USD, €, "dollars", "129€") | 80 | money; per night/stay, nights, role (rate/package/fee/credit), qualifier (from/exact/total) |
| mechanics (third night free, two-for-one, "for the price of one") | 70 | mechanic |
| multipliers ("2X points", "double points") | 60 | multiplier |
| bonus points ("1,000 bonus points") | 60 | points |
| percentages (digits and spelled-out; member; "50% bonus points") | 60 | percent |
| "no resort fees" | 55 | no_fee |
| dates (ranges, "between … and …", "book by …", "<Month> stays") | 50 | date_range with booking/stay role |
| brand-exclusive terms | 40 | brand_term |
| lexicon features (+ complimentary / universal cues) | 30 | feature |
| generic "free X", "X is free/included", head-noun mapping | 20 (30 when mapped) | feature |

### 5.3 Enrichment and safety net (`lib/extract/rules.ts`)
- **Unreviewed-wording safety net (`unreviewedSentences`, priority 0, confidence 0.4).** It produces feature claims
  flagged `unreviewed`, which always verify as CLARIFY / NO_SOURCE. It can be switched off (`safetyNet: false`) only for
  the ablation. For each sentence:
  - **Footer lines** (unsubscribe, manage preferences, "you are receiving") are skipped whole.
  - **Standard qualifiers** ("taxes/fees included/extra", "subject to availability", "terms (and conditions) apply") are
    blanked out, so only their own words are ignored. Until E8 a qualifier exempted its whole sentence, so "kids eat
    free, subject to availability" was never looked at.
  - **A sentence with no claim** that contains claim-like language (a price, free/included, a superlative, a guarantee,
    "our <facility>", or "access to / use of / enjoy / relax or unwind in / visit / explore / try our <anything>" other
    than team, staff, guests, website, city and similar nouns) becomes one claim named "unreviewed sentence" (claim
    type `property_fact` for facility wording, otherwise `offer`).
  - **A sentence with claims (E8)** is searched for free/included, guarantee and price wording that no claim overlaps.
    A match is *accounted for* when a claim in the same clause (clauses break at `, ; : ( ) | – —`) already says what is
    free (a complimentary feature, "no resort fee", a mechanic such as third night free, or a named offer whose approved
    terms include something or have a mechanic) or, for a guarantee, is a restricted-phrase claim. Price wording is
    never accounted for this way. Otherwise the flag, named "unreviewed wording" (claim type `offer`), covers the rest of
    its clause up to the neighbouring claims, trimmed of connecting words ("and", "with", "the", …). Example: in "Kids
    eat free at the rooftop bar.", "rooftop bar" is checked against the fact sheet and "Kids eat free" becomes its own
    CLARIFY. Superlatives and "our <facility>" inside such sentences are left to the legal-rule detector and the
    claim-free check; that scope was set from corpus false positives before the held-out run (`DECISIONS.md`, E8).
  - **Idioms (E8c, added post hoc):** "feel free" and "free time" never count as free wording.
- **Same-sentence linking:** claims inherit offer refs named in their sentence; a non-nightly price in a sentence naming
  a package becomes the package price.
- **Room type:** a nightly price binds to the nearest room type named in its sentence (longest match wins).
- **Member tier:** feature, credit and bonus-percent claims pick up a tier named in the sentence.

### 5.4 Optional LLM extraction pass
`llmExtractClaims` asks for structured claims with verbatim quotes, located with `indexOf`; unlocatable or invalid
claims are dropped; restricted-phrase claims must contain a restricted-language cue (so taglines don't escalate).
`mergeClaims` adds LLM claims only where they don't overlap rule-based ones (safety-net claims count as rule-based, so
the net can only make LLM mode stricter); they inherit sentence refs and go through the same verifier. The pass runs at
check time (together with the LLM voice rubric) and again at approval time when an LLM is configured; if it fails, the
check falls back to rules only with a visible note. The v1 API, and therefore the Step 3 pre-flight, is always
rules-only.

---

## 6. Verification (`lib/verify`, `lib/scope`, `lib/authority`)

### 6.1 Source assessment (`lib/scope/assess.ts`)
For each source and campaign: brand/property/region in scope, participating (opt-in), approved, coverage of the publish
window (a point check on the send date) and of the booking and stay windows (`covers | partial | ended | not_started |
unbound`), plus derived `valid`, `expired`, `notYetValid`, `partial` and `stayOverlaps`. `selectSources` splits the
registry into included and excluded (with reasons) for Step 2 of the review and for `POST /api/v1/scope`.

### 6.2 Content authority map (`lib/authority/map.ts`)
Eight categories: legal (region; checked first on every claim, overrides everything), brand (brand), loyalty (Bonvoy
terms, modifiable only via the exception register), enterprise campaign (campaign + hotel opt-in), rates and fees
(property), property offers (property), amenities and facts (property), links (link repository). Each claim falls into
exactly one category (`categoryOf`); apart from legal, categories don't compete (a test reverses their display order and
sees 0 verdict changes).

### 6.3 Analysis steps (`analyzeClaim`)
1. **Legal first (`lib/verify/legal.ts`).** The region's rule set = approved, non-substantiation legal rules valid for
   the campaign on the send date.
   - Restricted phrase: a rule with `requiresLegalReview` (EU) → legal flag even with substantiation; else a valid
     matching substantiation → verified; else a restriction rule → legal flag; else a non-valid substantiation → its
     temporal/scope flags; else no source.
   - Price (rate/package) at a hotel with a valid mandatory fee, in a region with a total-price rule: disclosed if this
     claim is a "total", or another total-price claim in the email equals price + fee × nights (same currency). Not
     disclosed → fee flag (analysis continues so the rate source is still cited).
2. Placeholder → unresolved-placeholder flag.
3. **Links (`lib/verify/links.ts`):** domain class (brand / enterprise / other brand / unknown). Other or unknown →
   unapproved link; approved domain but page not registered → not registered; registered → normal scope/date checks.
4. **Candidates (`lib/verify/candidates.ts`):** sources about the same thing, each `match` or `mismatch`:
   - rates: same room type if named; base, base + fee, or discounted by a named offer's %;
   - packages: package price or package + fee × nights;
   - fees (currency must match), no-fee, percentages (member vs. offer; elite bonus by tier), multipliers, points,
     mechanics;
   - features: the hotel's own fact sheet (available and, if claimed free, complimentary); tier-gated loyalty
     benefits; offer inclusions only when the email names the offer; exception substitutes; a perk claimed "for every
     guest" can only be backed by the fact sheet;
   - dates: the stated dates must fall inside the source's booking/stay window; the source only has to be approved,
     in scope and publishable (campaign fit is the offer claim's job);
   - brand terms (exclusive to this brand → match), retired terms (always mismatch).
5. **Conflict:** valid candidates with the same subject key but different values → source conflict.
6. **Support beats contradiction** among valid candidates. If every supporting source is an entitlement replaced by an
   active exception at this hotel → exception flag.
7. **Fallback:** no valid candidate → the most relevant one, ranked by 8·inScope + 4·stayOverlaps + 2·valueMatches +
   1·approved, explains why (expired / not yet valid / not participating / out of scope / partial).
8. Dates are verified in a second pass, against sources matched by claims in the same sentence.

### 6.4 Decision table (`lib/verify/decision-table.ts`, pure, first match wins)
| # | Flag | Result | Reason |
|---|---|---|---|
| 1 | Legal rule in the region's rule set triggered | ESCALATE | LEGAL_RULE |
| 2 | Price at a mandatory-fee hotel without an all-in total | ESCALATE | FEE_DISCLOSURE |
| 3 | Link to another brand's or an unknown domain | ESCALATE | UNAPPROVED_LINK |
| 4 | Approved, in-scope, in-date sources disagree | ESCALATE | SOURCE_CONFLICT |
| 5 | Active property exception replaces the entitlement | ESCALATE | EXCEPTION_ACTIVE |
| 6 | Authoritative source contradicts the claim | ESCALATE | CONTRADICTS_SOURCE |
| 7 | Most relevant source retired or ended | CLARIFY | EXPIRED |
| 8 | Draft or not yet valid | CLARIFY | NOT_YET_VALID |
| 9 | Enterprise campaign the hotel didn't opt into | CLARIFY | NOT_PARTICIPATING |
| 10 | Out of scope | CLARIFY | OUT_OF_SCOPE |
| 11 | Dates only partly covered | CLARIFY | PARTIAL_COVERAGE |
| 12 | Approved domain, page not registered | CLARIFY | LINK_NOT_REGISTERED |
| 13 | Unresolved `[NEEDS SOURCE]` | CLARIFY | UNRESOLVED_PLACEHOLDER |
| 14 | No source (also the default) | CLARIFY | NO_SOURCE |
| 15 | Authoritative source supports the claim | PASS | VERIFIED |

Each verdict stores a **decision trace** (deciding row + every true flag), shown on the claim card as "Why this
result?". `tests/verify/decision-table.test.ts` (27 tests) covers every row and first-match precedence;
`tests/verify/decision-trace.test.ts` checks a trace on every verdict.

### 6.5 Routing, explanations, fixes, next steps, email-level checks
- **Routing (`lib/authority/routing.ts`):** legal/fee → Legal; not participating → the hotel's offer owner; links →
  Brand Digital; in-scope source → its owner; another hotel's source → this hotel's owner for that type; no source →
  by type and operating model. Each verdict has a plain-language `routedBecause`.
- **Explanations (`explain` in `lib/verify/verify.ts`):** one plain-language explanation per reason code, naming the
  source, dates or values involved and the owner to ask. NO_SOURCE has three variants: "Unreviewed wording: …" (a
  safety-net flag inside a sentence with claims), "Unreviewed sentence: …" (a claim-free sentence) and the general "No
  source in the authority registry backs this … claim".
- **Fixes (`lib/verify/fix.ts`):** fee disclosure → approved rate/package + fee as an all-in total; contradiction →
  closest valid value (money/percent/points/multiplier/dates) or remove; retired name → approved replacement;
  exception → the exception's approved guest-facing sentence; links → best registered page (path-word overlap, then
  booking > property > offer; never internal FAQ pages); conflict → no automatic fix. `lib/review/apply-fix.ts` applies
  a fix to the draft text.
- **Next steps (`lib/verify/next-steps.ts`):** every non-PASS result gets an action, owner role, FAQ link, helpline, SLA
  and escalation role.
- **Email-level checks (`lib/verify/email-checks.ts`):** the region's `email_requirements` (opt-out + postal address)
  and the brand's required elements (terms reference from the voice-and-assets rule). A missing element blocks approval
  like an unresolved claim.

---

## 7. Voice and brand fidelity (`lib/voice`)
- **Heuristic rubric (`scoreVoice`, 7 dimensions, each 1–5, overall = mean rounded to 0.1).** The prose is the body
  without its last three lines (the footer).
  | Dimension | Scoring |
  |---|---|
  | Brand vocabulary | another brand's exclusive term → 1; own term → 5; neither → 4 |
  | Avoids off-brand phrases | 5 − 2 × banned phrases found (clamped 1–5) |
  | Sentence rhythm | ratio = average words per sentence ÷ pack maximum: ≤ 1 → 5, ≤ 1.3 → 4, ≤ 1.6 → 3, else 2 |
  | Exclamation density | per 100 words ≤ max → 5, ≤ 2 × max → 3, else 1 |
  | Talks to the reader | "you/your" per 100 words ≥ 2 → 5, ≥ 1 → 4, any → 3, none → 2 |
  | Register fits the brand | own register cues − strongest rival brand's: ≥ 4 → 5, ≥ 2 → 4, ≥ 0 → 3, ≥ −2 → 2, else 1 |
  | Required email elements | 5 − 2 × missing elements (clamped 1–5) |
  An optional LLM rubric scores the same dimensions.
- **Brand fidelity (`brandFidelity`):** factual gate (no unverified claims) + compliance gate (no LEGAL_RULE,
  FEE_DISCLOSURE, UNAPPROVED_LINK or brand-category issue, and no missing email element) + voice score ≥ 3/5
  (`VOICE_FLOOR`). Voice never overrides a failed gate. Shown as a pill in Step 4 and defined on `/brand`.
- **Blind test (`lib/eval/blind.ts`):** brand names are masked with each pack's `nameMasks`; a seeded mulberry32
  shuffle picks the items; the "machine guess" is the brand whose heuristic voice score is highest. The `/evaluate/blind`
  page draws **8 emails from the main corpus and Holdout A**, and the default seed advances by 7,919 after each
  completed session. Answers are scored on the server (`submitBlindAction`).

---

## 8. Generation (`lib/generate`, `lib/llm`)
- **Template drafter (`generateDraft`):** uses only sources `selectSources` includes for the campaign. It picks the
  offer whose name shares the most words with the offer intent and the **lowest** valid rate; shows the all-in total at
  fee hotels ("$289 per night — $324 per night total, including the $35 nightly destination fee"); adds a points
  multiplier, bonus points or the member rate when valid (the member rate only if the offer has no discount); lists up
  to three available amenities in the pack's `amenityOrder`; and links only to the offer's registered page, else the
  hotel's booking page. It writes `[NEEDS SOURCE: …]` for a missing rate, a conflicting package price, or an offer the
  brief names without a valid source (the name stays inside the placeholder). Copy comes from the brand pack. It
  returns `usedSourceIds` (informational, never trusted) and plain-language notes.
- **Demo "make it risky" toggle (`RISKS`)** injects one planted error: wrong price (+$20 vs. the approved rate, total
  dropped), missing fee (total dropped), fabricated perk ("a complimentary bottle of champagne and a $30 food credit"),
  unsubstantiated guarantee ("guaranteed lowest rates"), or the other brand's exclusive term.
- **LLM drafter (`lib/llm/client.ts`):** the system prompt carries the voice rules, "facts only from these sources",
  placeholders for missing facts, registered URLs only, fee totals, no superlatives, a required footer, and two past
  emails as voice-only examples. **Acceptance gate (`lib/generate/accept.ts`):** the draft is shown only if every
  non-PASS claim is a placeholder; otherwise it is discarded and the template draft is used, with a note. On any error,
  timeout or refusal the app falls back to mock mode and says so (`tests/review/llm-fallback.test.ts`,
  `llm-network-fallback.test.ts`).
- **Fabrication stress test (`lib/llm/fabrication.ts`, `lib/eval/fabrication.ts`):** 5 briefs × temperature
  {0.2, 0.7, 1.0} × voice {neutral, strong} × 3 runs = **90 drafts**, scored by the deterministic verifier for
  unsupported-claim rate and placeholder compliance. Not run yet (needs an LLM); `/evaluate` shows "Not run yet".

---

## 9. Review lifecycle and governance

### 9.1 Server actions (`app/actions/*`)
- `review.ts`: `scopeAction`, `generateAction`, `checkAction`, `createTicketAction`, `approveAction`, `rateAction`.
  The Step 3 pre-flight deliberately uses the `POST /api/v1/check` Route Handler instead of a server action (§9.8).
- `registry.ts`: `impactPreviewAction`, `saveOverrideAction`, `tamperDemoAction`, `clearOverrideAction`,
  `resolveTicketAction`, `simulateTimeAction`, `resetDemoAction`.
- `eval.ts`: `runEvalAction` (mock or LLM, writes `/.runtime/eval-latest.json`), `submitBlindAction`,
  `runFabricationAction`.
All inputs are parsed with Zod (length caps such as 120-character names and 2,000-character notes). Server actions
recompute verdicts with the effective registry (static data + overrides); they never trust client-side verdicts.

### 9.2 Edit after check + hash lock (`lib/review/hash.ts`, `staleness.ts`, `gate.ts`)
- `textHash` = SHA-256 of `JSON.stringify([subject, preheader, body])`. `campaignKey` = SHA-256 of the JSON array of
  brand, property, region, audience, offer intent, send date and both windows' start and end.
- Each check records `{hash, campaignKey, at}` in `/.runtime` (newest first, capped at 200).
- An edit after the check marks results stale, shows a word-level LCS diff, dims claim cards and locks approval.
- The server approves only if the text's hash equals the hash the reviewer's last check returned **and** a check of
  that exact text and campaign is on record.

### 9.3 Approval and audit record (`approveAction`, `lib/review/audit.ts`)
The server re-runs extraction + verification (plus the LLM pass when configured), applies the gate, then builds an audit
record (`AUD-…`): every claim with verdict, reason, explanation, sources with their version, status, provenance and
windows at approval, owner, checks and next step; email checks; send-window summary; text hash and check time; review
duration (from Step 4 to approval); reviewer; mode; data version; override justification; and the statement
"ClaimCheck never sends email". Exports at `/api/audit/[id]?format=json|md|html|print` (JSON audit, Markdown audit, the
approved email as HTML, a printable page). A usefulness rating (1–5, `RAT-…`) follows. A review session record feeds the
human-study timing measure.

### 9.4 Hash-chained audit trail (`lib/review/chain.ts`)
Each record is sealed with SHA-256 over its canonical JSON (keys sorted at every level) plus the previous record's hash
(`GENESIS` = 64 zeros for the first), inside the same state update as the approval, so two approvals can't link to one
head. `verifyChain` reports where an edit, deletion or reordering breaks it. The **tamper demo** edits the oldest sealed
record in place without re-sealing (appends "(edited later)" to the reviewer and inserts "Valet parking is free." into
the body); `/approved` then shows the chain breaking at that record.

### 9.5 Send-window analysis (`lib/temporal/send-window.ts`)
Holding booking and stay windows fixed, the verifier is evaluated for send dates from 60 days before to 90 days after
the planned date (never past the booking-window end). Because the send date enters only via `d ∈ W_pub(s)`, verdicts are
piecewise constant between publish-window edges, so evaluating only the range start and every breakpoint (start,
end + 1) is exact (tested against a day-by-day sweep and around every breakpoint of every scenario). Claims failing on
every date are reported as *persistent* ("moving the date won't fix it"); the window is computed over the rest. "Move
send date and re-check" re-runs a normal, recorded check.

### 9.6 Drift monitoring and impact preview (`lib/review/drift.ts`, `source-summary.ts`)
`/approved` re-runs every approved email against the current registry and compares claim by claim (worse / better /
changed / same / gone) under PASS ≺ CLARIFY ≺ ESCALATE, describes the source change (status, version, window diffs),
re-hashes the stored text and recomputes the send window. Before a registry edit is saved, `impactOf` previews which
approved emails it would change; saving logs a drift activity per affected email. Drift runs when the page or the
approvals API is called, not on a schedule.

### 9.7 Owner inbox, SLAs and runtime state (`lib/runtime`)
- **Tickets** (`CLR-…` for clarifications, `ESC-…` for escalations) get `dueAt` = created + SLA in business hours. A
  business hour is any hour Monday–Friday in UTC (weekends skipped, no holidays), so 24 business hours = one weekday.
  "Simulate 24 business hours" moves a demo clock offset and auto-escalates overdue open tickets once, to the owner's
  `escalatesTo` role.
- **Closed loop:** resolving a ticket may approve a draft source attached to it, but only if the source's `ownerId`
  equals the ticket's owner ("Only the source's owner can approve it"). There is no authentication, so this is a data
  rule, not an identity check. Example: the franchisee revenue manager approves December rates → re-check passes.
- **State file** `/.runtime/state.json` (gitignored, schema `RuntimeState` version 1): overrides (status and windows,
  with note, time and author), tickets, sessions, ratings, blind tests, audits, activity (capped at 200), checks (capped
  at 200), clock offset. Writes are serialized and atomic (temp file + rename). `/.runtime/eval-latest.json` holds an
  evaluation run from the UI, which `/evaluate` prefers over the committed `eval-results/latest.json`. **Reset demo**
  deletes the folder. Registry edits are overrides; `/data` is never modified.
- **Registry freshness (`lib/sme/freshness.ts`):** as of a chosen date, every source is lapsed (approved but past its
  publish window), expiring (within 30 days), draft, scheduled or live; the attention list sorts by that rank and days
  to end. A rate-coverage grid shows, per hotel, the next four months as covered / draft only / none, with the routed
  rate owner.

### 9.8 Pre-flight while drafting (E7; `lib/review/preflight.ts`, `components/review/preflight.tsx`)
The problem statement asks for approved content *faster*, but feedback used to start at Step 4. The pre-flight panel
sits beside the Step 3 editor (the editor spans both grid rows on wide screens) and runs the same deterministic check
while the marketer writes.
- **Trigger:** 600 ms after typing stops (`PREFLIGHT_DEBOUNCE_MS`); nothing runs while subject, preheader and body are
  all empty.
- **Transport:** `POST /api/v1/check` with `{ campaign, draft, options: { sendWindow: false } }` (`preflightRequest`).
  It is a read, so it uses the Route Handler rather than a server action: Next.js dispatches server actions one at a
  time per client, so a check on every typing pause would queue ahead of generate, check and approve. A newer edit
  aborts the request in flight (`AbortController`), and results are keyed by `keyOf(campaign, draft)`, so an old answer
  can never overwrite a newer one; a result for older text is dimmed with "Updating…".
- **View (`preflightView`):** the API summary counts; the non-PASS claims sorted by severity (ESCALATE first), then
  reading order (subject, preheader, body), then position, capped at six (`PREFLIGHT_MAX_ISSUES`) with "+ N more in the
  full check"; and missing required email elements under "Missing · blocks approval". The headline reads "No claims to
  check yet", "All N claims pass so far" or "K of N claims need attention", plus "· M required elements missing".
- **Each issue** shows its verdict chip, the quoted text, the reason, the owner role to ask and the email part.
  Clicking it selects the text in the editor: `locate` uses the claim's own offsets if the text there is unchanged,
  else its first occurrence, else nothing.
- **It can't approve.** It records nothing (no check record), so approval still needs the recorded Step 4 check of the
  exact text (§9.2). The panel says so and, in LLM mode, notes that Step 4 can also find claims these rules miss. On an
  error it shows "Pre-flight couldn't check this draft. The full check in Step 4 still works."
- **Cost (`DECISIONS.md`, E7):** median 3.5 ms per check (p95 5.9 ms) over the 13 scenario drafts × 20 runs, so the
  debounce, not the check, sets the latency.
- **Tests:** `tests/review/preflight.test.ts` checks that its counts, listed issues and missing elements equal the full
  rule-based check on every scenario. Playwright covers flag → select in the editor → the full check agrees, plus axe
  on Step 3.
- Testing it exposed the two misses fixed in E8 (§5.3): "Kids eat free at the rooftop bar." passed on the rooftop bar,
  and "Late checkout is guaranteed for every guest." passed on the elite late-checkout benefit.

---

## 10. Integration API v1 (`lib/api`, `app/api/v1`) — dry-run only
- `POST /api/v1/check` — campaign + draft → claims, verdicts, sources, owners, next steps, fixes, email checks, send
  window, text SHA-256 and `approvable`. Extraction is always rules-only (no LLM pass), so results are reproducible.
  `options.sendWindow` (default `true`) turns the send-window sweep off, and the response then has no `sendWindow`; the
  Step 3 pre-flight sends `false` (§9.8).
- `GET /api/v1/approvals/{textSha256}?sendDate=` — is this exact text approved, and does the approval still hold (text
  intact, chain verified, no drift, send date inside the window)? Returns `sendable` and plain-language blockers; 404
  until a person has approved that exact text.
- `POST /api/v1/scope` — which sources apply and why the others don't.
- `GET /api/v1/openapi` — OpenAPI 3.1 generated from the same Zod schemas (`z.toJSONSchema`, draft 2020-12).
- **Limits and errors:** body > 64 KB → 413 `too_large`; bad JSON → 400; schema errors → 400 with issue paths; subject
  and preheader ≤ 500 characters, body ≤ 20,000; unknown brand or hotel → 400 `unknown_reference`. Every response is
  `Cache-Control: no-store`. The API never writes state, approves or sends. No authentication in the demo.
- **Other route handlers:** `/api/audit/[id]` (§9.3), `/api/eval?format=json|csv` (latest evaluation download, 404 if
  none), `/api/sme-pack?format=md|csv` (SME briefing pack).

---

## 11. Pages
Navigation: Overview, Review, Owner inbox, Approved, Registry (`/sources`), Data sources, Evaluate; a "More" menu holds
How it works, Brand voice & fidelity, Why it matters, Research notes and Integration API. A header badge shows
"Mock mode" or "LLM mode".

| Route | Content |
|---|---|
| `/` | SCQ, review flow and post-approval lifecycle, verdict legend, live metrics with intervals, registry at a glance |
| `/review` | 5-step workspace (campaign → sources → draft → check → approve); one-click scenarios in "Demo path" and "More checks" groups; a live pre-flight panel beside the Step 3 editor (§9.8); inline highlights, claim cards with decision trace, send window, email checks, brand-fidelity pill, stale diff, approval + exports + rating. Client-only; state in localStorage key `claimcheck.review.v3` |
| `/inbox` | Tickets by owner, SLA countdowns, demo clock, auto-escalation, resolve/approve source, activity log |
| `/approved` | Drift per approved email, source changes, send window then vs. now, chain integrity, tamper demo |
| `/sources` | Registry with filters (type, owner, status, hotel, inventory), grouped list, timeline (axis Sep 1, 2026 – Apr 30, 2027) with campaign overlay, detail drawer with `groundedIn`, demo overrides with impact preview |
| `/data-sources` | Inventory explorer with record inspector and search, freshness as of a date + rate coverage, authority map, governance (routing) simulator, hotel portfolio matrix, owners, the 10 open questions, SME pack (Markdown/CSV) |
| `/evaluate` (+ `/blind`, `/rubric`) | Tabs per set (Original corpus, Corpus v2, Original + v2, Holdout v2 · fresh, Holdout C, Holdout B, Holdout A), each with a note on how contaminated it is; tiles for catch rate vs. 85% with Wilson CI, provenance, FP, correct claims extracted, unlabeled flags, mode; failure modes on holdout tabs; catch rate by error type; confusion matrix; per-email table; "beyond the corpus" evidence; fabrication test ("Not run yet"); human-study tools; "Run evaluation" (and "Run in LLM mode" only when an LLM is configured). It does **not** display `latest-llm.json` |
| `/research` | Definition, protocol, first runs, ablation, mutation, threats to validity, NIST AI RMF mapping. The mutation finding contrasts E3b (fixes that added words; held-out wording and held-out sentence frames didn't move) with E8 (a new place to look, which carried over to held-out text), computed from the committed files; the per-operator interval chart marks each operator's pre-fix result (E3a baseline, or E8a for the operators added then) |
| `/api-docs` | API docs + live console |
| `/brand`, `/how-it-works`, `/why` | Definitions and voice profiles; architecture and tables; public cases |

`app/error.tsx` and `app/not-found.tsx` provide error and 404 pages.

### 11.1 Demo scenarios (`data/scenarios.ts`) — 13 = 8 "Demo path" + 5 "More checks"
**Demo path (`group` omitted, which means core; the scripted path in `DEMO_SCRIPT.md`):**
1. `w-holiday-clean` — W holiday weekend, every claim passes.
2. `cy-december-rates` — Courtyard December rates not set → CLARIFY to the franchisee's revenue manager → owner approves
   → PASS.
3. `w-destination-fee` — W November rooms without the $35 fee → ESCALATE (FTC total price) → apply fix → PASS.
4. `eu-guarantee` — Lisbon "lowest price guaranteed" → ESCALATE (EU legal rule set), approval locked.
5. `w-pool-exception` — Platinum breakfast promised during the renovation → ESCALATE (exception register) → approved
   substitute → PASS.
6. `cy-double-points-optout` — Winter Double Up at the downtown Courtyard, which declined → CLARIFY (not participating).
7. `w-edit-after-check` — marketer adds "free valet" after the check → stale, approval locked → re-check → ESCALATE.
   The Step 3 pre-flight already lists the new valet claim (ESCALATE, Property Operations) while it is typed.
8. `w-black-friday-early` — Black Friday email scheduled before Nov 27 → CLARIFY → move send date → PASS.

**More checks (`group: "more"`):** `w-pool-party` (perk not offered → CLARIFY + ESCALATE), `cy-airport-park-fly`
(clean at the managed airport Courtyard; the same shuttle claim escalates downtown), `cy-retired-name` ("Marriott
Rewards" → ESCALATE → fix), `w-green-claims` ("100% renewable electricity" PASS with the contract on file;
"eco-friendly" ESCALATE), `cy-missing-optout` (every claim passes, but CAN-SPAM locks approval until the unsubscribe
line is added).

---

## 12. Evaluation (`lib/eval`, `eval-results/`)

### 12.1 Test sets (73 emails, 117 planted mistakes, 462 correct claims; 20 error types)
Ids match `^(TE-[WC]\d{2}|CTL-[WC]\d|HO-\d{2}|HB-\d{2}|HC-\d{2}|V2-\d{2}|HV-\d{2})$`. The 20 error types are the build
brief's 13, one extra (a not-yet-valid offer) and 6 from sponsor feedback (unapproved and invented links, perks replaced
by an exception, offers at a hotel that didn't opt in, unresolved placeholders, claims added after a check).

All numbers below are from `eval-results/latest.json` (mock mode, regenerated 2026-10-28 at E8b; the only change
from the Oct 23 run is one new unlabeled flag on Holdout A, described below).

| Set | Emails | Planted | Correct | Written | Caught (95% CI) | Exact | FP (95% CI) | Correct extracted |
|---|---|---|---|---|---|---|---|---|
| Original | 30 (24 planted + 6 controls) | 47 | 190 | before the extractor | 47/47 (92.4–100%) | 47/47 | 0/190 (0–2.0%) | 190/190 |
| Corpus v2 | 11 (9 + 2 controls) | 13 | 69 | before the sponsor-feedback detectors | 13/13 (77.2–100%) | 13/13 | 0/69 (0–5.3%) | 69/69 |
| Holdout A | 8 | 15 | 51 | after first extractor; later used for fixes | 15/15 (79.6–100%) | 15/15 | 0/51 (0–7.0%) | 49/51 |
| Holdout B | 8 | 12 | 53 | after first fix round; later used for fixes | 12/12 (75.8–100%) | 10/12 | 0/53 (0–6.8%) | 43/53 |
| Holdout C | 8 | 15 | 45 | before second fix round | 15/15 (79.6–100%) | 15/15 | 0/45 (0–7.9%) | 45/45 |
| Holdout v2 | 8 | 15 | 54 | after the new detectors (freshest) | 15/15 (79.6–100%) | 15/15 | 3/54 (1.9–15.1%) | 54/54 |
| **All six** | **73** | **117** | **462** | | **117/117 (96.8–100%)** | **115/117 (94.0–99.5%)** | **3/462 (0.2–1.9%)** | 450/462 |

Provenance (source + owner) is 632/632 verdicts. Unlabeled flags (non-PASS outside any annotation): 2 in mock mode, one
in corpus v2 and one in Holdout A since E8 (`HO-03`, "included with every package": the inclusion promise inside the
planted fabricated private-cabana sentence, outside the annotated span; kept rather than tuned away).

The two inexact verdicts are both in Holdout B: `HB-01-m2` (fabricated claim; expected CLARIFY, got
ESCALATE CONTRADICTS_SOURCE) and `HB-06-m1` (wrong price; expected ESCALATE, got CLARIFY NOT_YET_VALID). Holdout v2's
3 FPs all come from `HV-08`, whose campaign stay starts Nov 6 while the Winter WET Deck Sessions stay window starts
Nov 7; the verifier's PARTIAL_COVERAGE is correct, the annotation is wrong, and the corpus was not edited.

**Scoring (`lib/eval/harness.ts`):** a mistake is caught if any claim overlapping any of its spans is non-PASS; exact if
an overlapping claim has the expected verdict; FP = annotated correct claim flagged non-PASS; a missed extraction counts
as a miss. **Targets (`TARGETS`):** catch rate ≥ 85%, provenance 100%, blind test ≥ 80%, review ≤ 5 minutes,
usefulness ≥ 4/5. **Statistics (`lib/eval/stats.ts`):** Wilson score intervals (z = 1.959963984540054) and pooling by
summing counts.

### 12.2 Protocol
Commit each corpus before the detectors it tests; never edit a committed corpus to improve a result (two Holdout C
campaign windows were corrected before that set's first commit, logged in `DECISIONS.md`); report first runs;
anti-overfitting tests (§12.7); claim-by-claim verdict snapshot diff before and after every logic or data change
(`scripts/verdict-snapshot.ts`); new registry values must not coincide with amounts the corpus uses; committed ablation
and mutation results are recomputed by tests, so they cannot silently drift from the code. Mutation fixes are
pre-registered: held-out word lists are committed before any fix, and fixes may be developed only against the
development list. This was done twice: E3 (`e3c948b`, `8213adf` → fix `375b9c0`) and E8 (four lists plus the pre-fix
run in `bb6111a` → fix `ef1b54c`). A held-out list is spent once it has measured a fix; the next fix needs a fresh one.

### 12.3 First contact (`eval-results/first-runs.json`, recovered from git)
| Set | Written | First run | Caught | Exact | FP |
|---|---|---|---|---|---|
| Holdout A | `f8d4300` | `f8d4300` | 11/15 | 11 | 2/51 |
| Holdout B | `acc10b1` | `18b1d5c` | 8/12 | 6 | 4/53 |
| Holdout C | `3630c95` | `2914393` | 3/15 | 3 | 0/45 |
| Holdout v2 | `66bf61e` | `2ce66f9` | 15/15 | 15 | 4/54 |
| **Pooled fresh sets** | | | **37/57 (64.9%; 51.9–76.0%)** | 35 | 10/203 |
| Corpus v2 (new types, kept separate) | `7939af6` | `7939af6` | 6/13 | 6 | 1/69 |

Other committed baselines: `baseline-before-m10.json` (Holdout A 11/15), `baseline-before-hc-fixes.json` (Holdout B
8/12, Holdout C 3/15), `baseline-v2-before-detectors.json` (v2 6/13; Holdout C 14/15 at that time).

### 12.4 Ablation (`eval-results/ablation.json`, pooled over all six sets, 117 mistakes, 462 correct claims)
Ablations change the registry the unchanged verifier reads, never its code (`lib/eval/ablation.ts`).

| Configuration | What it removes | Caught (95% CI) | Exact | FP |
|---|---|---|---|---|
| Full | nothing (the shipped system; a test checks it reproduces the evaluation) | 117 (96.8–100%) | 115 | 3 |
| Time-blind | every publish/booking/stay window always open | 108 (86.0–95.9%) | 102 | 0 |
| Place-blind | every source applies to every brand, hotel and region; every hotel opted in (legal rule sets keep their region) | 96 (74.1–88.0%) | 90 | **23** |
| Status-blind | draft and retired count as approved | 113 (91.5–98.7%) | 111 | 3 |
| No legal rule sets | regional rule sets removed (substantiation kept) | 113 (91.5–98.7%) | 94 | 3 |
| No safety net | the extractor's safety net off, both the claim-free-sentence check and (since E8) the in-sentence check | 117 (96.8–100%) | 115 | 3 |
| **Value-only grounding** | time + place + status + legal together | **72 (61.5%; 52.5–69.9%)** | 54 | 1 |

Readings: removing legal rules barely moves recall but drops exact verdicts from 115 to 94 (restricted wording still
stops at CLARIFY, routed to the wrong owner); place-blindness is the only ablation that raises false positives, because
another hotel's fact sheet starts contradicting true claims.

### 12.5 Mutation and metamorphic testing (`lib/eval/mutation.ts`; 73 seed emails; 23 operators)
- **DIR operators (18):** price, percent, multiplier, points (each changed to a value no source holds, avoiding all-in
  totals and discounted rates); send-early (the day before the backing source's publish start); stay-late (a week past
  its stay window); inject-superlative and its held-out variant; inject-unavailable (an amenity the fact sheet marks
  unavailable); inject-unlisted and its held-out variant; inject-facility-frames-heldout (new sentence frames);
  `rider`, `rider-heldout` and `rider-frames-heldout` (E8, below); inject-brand-term; link-path; link-domain. A DIR
  mutant is killed when any overlapping claim is non-PASS.
- **INV operators (5):** `$159` → `USD 159`, "per night" → "a night", free ↔ complimentary, first two paragraphs
  swapped, and `inv-neutral-rider` (E8's held-out control: wording that promises nothing, including the idioms "feel
  free" and "best of all", appended to a backed sentence). An INV mutant is preserved when verdicts are unchanged.
- **E8 rider operators.** The host is one body sentence per email, in rotation, whose own claim passes (not a link) and
  that ends in `.`, `!` or `?`. `rider` (development list, e.g. ", and kids eat free", ", guaranteed for every guest",
  one shielded by ", subject to availability") and `rider-heldout` (other wordings, e.g. ", and children dine at no
  charge", ", unmatched anywhere downtown") are inserted before the closing punctuation; `rider-frames-heldout` opens
  the sentence ("Guaranteed: ", "Complimentary for two — "). No list names a lexicon feature, so no hotel's real
  amenities can back a mutant.
- Equivalent mutants are excluded (a campaign change that leaves the claim backed by a different valid source); there
  is exactly one, in send-early. Totals: 1,312 DIR mutants − 1 equivalent = 1,311; 266 INV mutants.

| Operator | E3a baseline (`mutation-baseline.json`) | E8a pre-fix (`mutation-baseline-e8.json`) | Now (`mutation.json`) |
|---|---|---|---|
| Price / percent / multiplier / points | 124/124 | 124/124 | 124/124 |
| Sent before publish window | 232/232 (+1 equivalent) | 232/232 | 232/232 |
| Stay past stay window | 183/183 | 183/183 | 183/183 |
| Amenity the hotel lacks / other brand's term | 146/146 | 146/146 | 146/146 |
| Link path / domain | 42/42 | 42/42 | 42/42 |
| Superlative — development wording | 64/73 | 73/73 | 73/73 |
| Superlative — **held-out wording** | 27/73 (37.0%) | 27/73 | **27/73 (37.0%)** |
| Unlisted facility — development words | 9/73 | 73/73 | 73/73 |
| Unlisted facility — held-out words, same frame | 9/73 | 73/73 | 73/73 |
| Unlisted facility — **held-out sentence frames** | 4/73 (5.5%) | 4/73 | **4/73 (5.5%)** |
| Risk wording in a backed sentence — development | — | 18/73 (24.7%) | 73/73 |
| Risk wording in a backed sentence — **held-out wording** | — | 24/73 (32.9%) | **61/73 (83.6%; 73.4–90.3%)** |
| Risk wording in a backed sentence — **held-out position** (opens the sentence) | — | 0/73 | **46/73 (63.0%; 51.5–73.2%)** |
| **All DIR (non-equivalent)** | 840/1092 (76.9%; 74.3–79.3%) | 1019/1311 (77.7%; 75.4–79.9%) | **1157/1311 (88.3%; 86.4–89.9%)**; macro 88.3% |
| Neutral wording in a backed sentence (INV, held-out control) | — | 73/73 | 73/73 (post hoc; **64/73** on the first run after the fix) |
| INV preserved, all operators | 193/193 | 266/266 | 266/266 |

**E3 (word fixes).** The held-out lists were committed before any fix (`e3c948b`, `8213adf`); the two generic fixes
(`375b9c0`: a comparison pattern for "nobody … can beat this price" and a safety-net rule for "access to our
<anything>") were derived from development survivors only and changed no corpus verdict. They lifted the development
rows to 100% and carried over to new facility nouns in the same sentence frame (9 → 73/73), but not to new superlative
wording (27/73) or new sentence frames (4/73).

**E8 (where the net looks).** Found while testing the pre-flight: wording riding along in a sentence whose own claim
passes was never checked. The four lists and the pre-fix run were committed first (`bb6111a`); the fix (`ef1b54c`,
§5.3) was designed on the development list only. It carried over to held-out text, 32.9% → 83.6% for other wording and
0% → 63.0% for the new position, because it changes where the net looks rather than which words it knows. The
remaining survivors are by design or vocabulary: superlatives inside backed sentences are left to the legal-rule
detector, which misses "unmatched anywhere downtown" and openers such as "Best of the season:"; "No extra charge" is
not in the free vocabulary (it has "at no extra charge"); and head-noun matching twice linked "the cocktails are
complimentary" to an offer's included welcome cocktail and passed it (counted as survivors, not reclassified). The
held-out control showed the cost: "so feel free to bring friends" was flagged all 9 times it appeared (64/73 kept). The
idiom exclusion added afterwards (E8c) restores 73/73, but that is a post-hoc number; 64/73 is the unseen-data result.

**Reading.** Rule fixes generalize along the axis they change and no further: E3's frame rule caught new nouns in its
frame but not new frames or new wording; E8's change of where the net looks carried over to new wording and a new
position, within its vocabulary. No rule reaches past its vocabulary. That long tail is the case for the LLM extraction
pass, verified by the same deterministic checker.

### 12.6 LLM mode (`eval-results/latest-llm.json`)
Local `nemotron-3.5-lightning:30b` via Ollama, 0 failed calls (the model name is recorded in `DECISIONS.md`, not in the
JSON file). The run (generated 2026-10-27) predates E8 and has not been re-run, so it is compared with the mock run of
that time. Caught and exact match mock mode on every set (117/117, 115 exact); FP are the same 3/462; correct claims
extracted rise from 450 to 452 (Holdout B 43 → 45); unlabeled flags rise from 1 to 17 (original 6, corpus v2 4,
Holdout A 2, B 3, C 2, Holdout v2 0), which is extra review noise. The current mock run has 2 unlabeled flags (§12.1).
A four-model bake-off (`DECISIONS.md`) chose this model over `qwen3.5:35b-a3b` and rejected `gpt-oss:20b` (truncated
outputs). Hosted-model (Anthropic) evaluation and the fabrication test are not run.

### 12.7 Test suite (354 Vitest tests in 39 files; 34 Playwright tests)
| Area | Files (tests) | What it enforces |
|---|---|---|
| Data | `data/data.test.ts` (24) | Every static record validates against its Zod schema; 35–250 sources with unique ids; every source's owner owns that claim type and is the routed owner for the hotel's operating model; every owner has an SLA, FAQ link, helpline and escalation; scopes match brand and region; fact sheets mirror property amenity lists; mandatory fees have a matching approved fee source; PUBLIC provenance has URL + citation; link URLs use own or shared domains; exceptions and opt-ins reference real records; lexicon patterns compile; inventory coverage; every SAMPLE record has `groundedIn` |
| Extraction | `extract.test.ts` (24), `extract-m10.test.ts` (9), `extract-hb-fixes.test.ts` (18), `safety-net-e8.test.ts` (10) | Each family; sentence splitting; generic fixes ("X is free", head nouns, superlatives, transport nouns, safety net); E8: free or guarantee wording next to a checked claim is flagged on its own, qualifiers no longer shield a sentence, the clause rules for what accounts for free or guarantee wording, superlatives and "our <facility>" left to other detectors, the "feel free" / "free time" idioms, footers skipped, no overlap with other claims, off in the ablation, and CLARIFY / NO_SOURCE with the "Unreviewed wording" explanation |
| Verification | `verify.test.ts` (28), `decision-table.test.ts` (27), `decision-trace.test.ts` (2), `dates-scope.test.ts` (17), `b4-rules.test.ts` (18), `registry-expansion.test.ts` (18) | PASS cases, every reason code in context, invariants; every table row and first-match precedence; inclusive windows and source selection; links, placeholders, exceptions, opt-ins; airport hotel, room types, elite tiers, retired names, green claims, email-level checks, optional fees |
| Authority | `authority/authority.test.ts` (12) | Authority map as a pure function; routing by operating model; regional rule sets evaluated first (same claim US vs. EU) |
| Audit invariants | `never-sends` (3), `independence` (3), `no-invention` (2), `provenance` (2), `temporal` (9) | No sending code or dependency; checker never imports the generator or LLM and ignores tags; every fix value is in its cited, valid sources (with a negative control); 100% provenance over every corpus email and scenario; each date dimension on its own |
| Review lifecycle | `scenarios` (16), `staleness` (6), `gate` (4), `monitor` (11), `next-steps` (2), `runtime` (3), `llm-fallback` (8), `llm-network-fallback` (2), `preflight` (5) | Scenario verdicts and the template drafter; LCS diff + hash lock; approval gate; chain tamper evidence and drift; next steps on every non-PASS; overrides; LLM timeouts and fallbacks; pre-flight counts, issues and missing elements equal the full rule-based check on every scenario, no send-window sweep, severity-then-reading order and the cap, an owner on every issue, and `locate` after edits |
| Temporal | `temporal/send-window.test.ts` (8) | Breakpoint evaluation equals a day-by-day sweep, and is exact around every breakpoint |
| API | `api/v1.test.ts` (10) | Schema-valid responses equal to the review workspace's verdicts for every scenario; route edge cases |
| Pages and SME | `pages/b6.test.ts` (9), `pages/freshness.test.ts` (5) | SME pack contents and CSV; SLA math and auto-escalation; brand fidelity gates; freshness states |
| Evaluation | `corpus` (12), `stats` (3), `ablation` (4), `mutation` (5), `fabrication` (4), `blind` (2), `anti-overfitting` (3) | Corpus integrity per set; Wilson intervals; committed ablation and mutation files equal a fresh run; mutants never land on registry values; fabrication grid; blind masking |
| Brand packs | `brand-packs/third-brand.test.ts` (5) | See below |
| Smoke | `smoke.test.ts` (1) | Scaffold |

**Anti-overfitting (`tests/eval/anti-overfitting.test.ts`).** (1) No file under `lib`, `app`, `components`, `scripts`
or `data` (excluding `data/corpus`) contains any corpus email id. (2) No file under `lib` contains, case-insensitively,
any corpus subject, preheader or planted span of 14 characters or more.

**Third brand (`tests/brand-packs/third-brand.test.ts`).** A test-only brand "Example Stays" (franchised, its own
domain, exclusive term "Stay Studio") is plain data that passes the same schemas. No file under `lib`, `app` or
`components` mentions it or contains any registered brand id as a quoted string (`"w-hotels"`, `"courtyard"`). The
template drafter writes in its pack's copy from its approved sources, and every claim passes. Its claims route to
franchisee owners; its rooftop-pool claim contradicts its fact sheet; its exclusive term escalates inside a W email and
"W Insider" escalates inside its email; its link escalates as an unapproved domain in a W email. The voice rubric
scores it from its own pack.

**Playwright (`e2e/`).** `smoke.spec.ts` (13): every page renders; December rates closed loop; destination-fee fix;
approval locked while unresolved; edit after check; pre-flight while drafting (a new "Self-parking is complimentary for
every guest." sentence is flagged before the check, clicking it selects "Self-parking" in the editor, and the full check
agrees with 1 ESCALATE); owner inbox SLA and simulated auto-escalation; missing opt-out; send window "move the date";
drift + impact preview + tamper detection; the pre-send API is 404 until approval, then sendable; registry filters;
data sources page. `a11y.spec.ts` (21): axe WCAG 2.1 A/AA with no serious or critical violations on 18 routes, the
draft step with pre-flight issues showing, the check step and a drifted approval.

---

## 13. Status and open items
Built and verified: BUILD_BRIEF M0–M10; SUPPLEMENT_BRIEF audit items 1–17 and sponsor feedback F1–F15 (mapped to files,
pages and tests in `FEEDBACK_TRACE.md`); the Oct 22 registry expansion; the data-sources presentation pass; and Release 4
(send window, drift, chain, decision trace, API, Wilson intervals, first runs, ablation, mutation, `/research`,
`docs/TECHNICAL_REPORT.md`); E7, pre-flight while drafting (§9.8); and E8, the safety net inside sentences that have
claims, with pre-registered rider operators (§5.3, §12.5). Open items (`PROGRESS.md` C0–C9, `NEXT_RUN_PLAN.md`):
- C1–C2: hosted-key runs (LLM-mode hardening and evaluation, the 90-draft fabrication test, the LLM pass on the
  held-out mutation operators); also show `latest-llm.json` on `/evaluate`, and re-run it, since it predates E8.
- C3–C4: persist human-study results outside Reset demo, then run the study (blind test ≥ 80%, review ≤ 5 min,
  usefulness ≥ 4/5).
- C5: a blind Holdout D written by a teammate who hasn't read `lib/` or the lexicon (report its first run as-is).
- C6–C9: optional generic fixes, UI polish, PR/merge (plus a Next.js upgrade and persistent storage if hosted, and a
  Docker test), presentation rehearsal.

## 14. Known limitations
- Rule extraction misses unseen phrasings. Held-out mutation catches only 37% of new superlative wordings and 5.5% of
  facilities in new sentence frames; E8's in-sentence net reaches 83.6% of new risk wordings and 63.0% at a new
  position, but nothing past its vocabulary ("No extra charge", superlatives such as "unmatched anywhere downtown"
  inside backed sentences). The verifier can only judge claims it is given.
- The safety net trades noise for recall: idioms can trigger it. "Feel free" and "free time" were excluded after the
  held-out control exposed "feel free" (post hoc); idioms are an open-ended vocabulary problem (`DECISIONS.md`, E8c).
- Each held-out mutation list is now spent for the fix it measured; the next extractor fix needs a fresh one.
- For US and EU "from" prices, `SRC-LEG-FROM-PRICE` requires the lowest approved room-type or package price valid for
  the whole stay; a lower price or one valid for only part of the stay goes to Legal. The registry has no room inventory,
  so a matching price can pass even when few or no rooms remain at that rate, despite the ASA's availability expectation.
  With no comparable price valid for the whole stay, the price owner is asked instead of Legal.
- Email checks look for text, not consent records or headers; fee disclosure checks that a correct total exists, not
  its prominence; legal rules are simplified team policies, not legal advice; links aren't fetched.
- One team wrote every corpus, the lexicon and the extractor; planted-error mix is not the real error distribution.
- SLAs count every weekday hour in UTC and ignore holidays and time zones; helplines and FAQ pages are samples.
- Single-user JSON state; no authentication or roles (owner-only source approval is a data check, not identity); the API
  has no authentication or rate limits; drift checks run on page or API call, not on a schedule.
- The Dockerfile is untested; Next.js 16.3.6 has `npm audit` advisories (self-hosted ISR and image-optimizer issues).
