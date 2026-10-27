# ClaimCheck — demo script (for Accenture)

About 9 minutes. Lines in quotes are suggested talking points; times are cumulative.

**Setup (before the meeting):** `npm run build && npm start`, open http://localhost:3000 in a 1440px-wide window.
Open **Owner inbox** and click **Reset demo → Yes, reset** so tickets, overrides and the demo clock are reset. Close
other tabs. Everything runs offline in mock mode; no API key is needed.

---

## 0:00 — The question (45 s)

1. Start on **Overview** (`/`) and scroll to **Situation → Complication → Question**.
   - Situation: "Marriott wants one AI tool, starting with W and Courtyard, that helps marketers at franchised and
     managed hotels get approved promos out faster."
   - Complication: "Companies answer for what their channels say (Air Canada's chatbot, the UK ASA's hotel 'from'
     prices, Marriott's 2023 resort-fee settlement, the FTC fee rule). Ungrounded AI invents facts, and an upbeat
     brand voice makes it *people-please*. And if it's slow or untrusted, nobody uses it."
   - Question: read it out.
2. Point at the three results — **Pass**, **Clarify** (ask the owner), **Escalate** (a person decides) — and click
   **Start a review**.

## 0:45 — A clean W email passes (45 s)

3. Scenario **W holiday weekend — clean**. Step 2 shows only the sources that apply to this hotel, region and dates;
   open **Excluded sources** ("the summer offer expired, the December rate is still a draft").
4. **Draft the email →** → **Check every claim →**: all **PASS**. Click **20% off**: source, version, SAMPLE label,
   owner, *Authority: Property*, and a ✓ for approved / hotel / region / publish / booking / stay / value.
   - "Every result shows its source and owner — 100% across every test set."

## 1:30 — Courtyard December rates → clarify → owner approves → pass (1 min 30 s)

5. **Start over** → **Courtyard business promo — December rates not set** → **Draft the email →** → **Check every claim →**.
   Summary: **2 CLARIFY**.
6. Open **$149 per night**: "The December rate exists but is still a draft. ClaimCheck won't guess." Point at **What to
   do next**: "This Courtyard is *franchised*, so the question goes to the owner's revenue manager, not Marriott
   Revenue Management — with an FAQ link, a helpline and a 24-business-hour SLA."
7. **Request clarification** → **Send to owner inbox**. Open **Owner inbox**: the ticket shows *Due in …*.
   - Optional (10 s): **Simulate 24 business hours passing** → the unanswered ticket is auto-escalated.
8. Click **Approve draft source & resolve** → **Back to the review to re-check →** → **Re-check**: all **PASS**.

## 3:00 — W missing fee → escalate → fix; then an edit after the check (2 min)

9. **Start over** → **W November rooms — destination fee missing** → **Draft the email →** → **Check every claim →**.
   Summary: **2 ESCALATE**. Open **$289 per night**: "W Riverton has a mandatory $35 destination fee. Under the FTC fee
   rule the price must show the total."
10. **Apply suggested fix** → "$324 per night total, including the $35 nightly destination fee" → re-checked, all **PASS**.
    "Fixes only use approved values: the approved rate plus the approved fee."
11. Now the marketer edits after the check: click **← Edit draft** and add *Valet parking is free all weekend.* to
    the second paragraph. Click **Check every claim →**.
    - The results are marked **Stale: re-check needed** and the new sentence is highlighted. Click **Approval →**:
      **Approve for send** is locked. "Approval is tied to the SHA-256 hash of the exact text that was checked —
      the server refuses anything else."
    - Back to the check → **Re-check now** → **1 ESCALATE**: "W's valet is charged, $55 a night."
    - Backup if typing is awkward: scenario **Edit after check: marketer adds 'free valet'** → check →
      **Simulate the edit**.

## 5:00 — Courtyard offer the hotel didn't opt into (45 s)

12. **Start over** → **Courtyard double points: hotel didn't opt in** → draft → check. **CLARIFY — Hotel did not opt
    into this campaign**.
    - "Winter Double Up is an enterprise campaign. The W opted in; this franchised Courtyard declined. The authority
      map says an enterprise offer needs both the campaign *and* the hotel's opt-in." Point at the participation check
      (who declined, when, why).
    - **Remove sentence** → all **PASS**.

## 5:45 — EU guarantee → escalate (30 s)

13. **Start over** → **EU price guarantee** → draft → check: **lowest price guaranteed** → **ESCALATE — Legal rule**.
    "The region tag selects the legal rule set, and legal rules run first. The same 'Best Rate Guarantee' passes in the
    US with an approved substantiation; in the EU, Legal reviews every guarantee." **Approval →**: locked; an override
    needs a written, logged justification.

## 6:15 — Data sources and the SME pack (1 min)

14. Open **Data sources**. "This is what ClaimCheck needs to be trusted: 13 data sources at enterprise, property and
    governance level. Each says *why it's needed* — usually, without it the model fills the gap by inventing something —
    and what it would be in production."
    - Scroll to the **content authority map** (legal first; loyalty changes only through the exception register;
      enterprise offers need an opt-in) and the **ownership index** (managed vs. franchised).
    - Click **Export SME briefing pack (Markdown)**: "This is the pack we'd hand a data-governance expert: the framing,
      the inventory with reasons, the authority map, owners, and ten open questions."
15. Optional (20 s): **Brand** — brand fidelity = factual gate + voice score + compliance gate; W and Courtyard voice
    profiles side by side.

## 7:15 — Evaluation and fabrication results (1 min 15 s)

16. Open **Evaluate**.
    - **Original + v2** tab: "60 of 60 planted mistakes caught, 100% source and owner, no false positives in 259 correct
      claims — but we wrote these and the extractor, so they're optimistic."
    - **Holdout v2 · fresh** tab: "Written after the new detectors and committed before the first run: 15 of 15 caught.
      Its first run had 4 false positives, all in one email whose campaign starts a day before the offer — the verifier
      is right and our annotation is wrong, and we report it unchanged (3 today, after the W fact sheet gained its DJ
      programming)." Point at the provenance notes on each tab.
    - Scroll to **Fabrication stress test**: "Five briefs ask for facts that don't exist, across temperature and voice
      intensity. It measures how often the drafter invents versus writes a [NEEDS SOURCE] placeholder. It needs a live
      model, so without a key it says *Not run yet* — we never show numbers we didn't measure."
    - Human study: blind test (W vs. Courtyard), review timer (≤ 5 min), usefulness survey — "these fill in as
      reviewers use it."

## 8:30 — Close (15 s)

- "ClaimCheck doesn't make AI sound like the brand — it makes sure what the email *says* is backed, current, owned and
  in scope, routes every gap to the right person, and leaves the send decision with a human."

---

### Extra scenario (if asked about loyalty exceptions)

- **W pool party: perk replaced by exception** → **ESCALATE — Replaced by an approved property exception**: "During
  the restaurant renovation, W Riverton's Platinum breakfast is replaced by a $20 food-and-beverage credit." **Apply
  suggested fix** swaps in the guest-facing wording approved with the exception → all **PASS**.

### Extra scenarios (Review → "More checks"), 30 s each if there is time or a question

- **Courtyard Airport: Park, Sleep & Fly — clean** → all **PASS**: "Same brand, different hotel. This Courtyard is
  managed by Marriott, really has a pool and a free airport shuttle, and its December rates are already approved — so
  the claim that escalates downtown passes here, and its rate questions route to Marriott, not the franchisee."
- **Old template: 'Marriott Rewards'** → **ESCALATE (brand rule)** → *Apply suggested fix* swaps in "Marriott Bonvoy"
  from the naming rule → **PASS**.
- **W: green claims** → "100% renewable electricity" **PASS** (a dated contract is on file — send it in January and it
  escalates) and "eco-friendly" **ESCALATE** (FTC Green Guides; in the EU every green claim goes to Legal).
- **Franchise template without an opt-out** → every claim passes, but the **Email-level checks** panel shows the
  missing unsubscribe line (US CAN-SPAM), so **Approval** stays locked. *Simulate the edit* adds the line → *Re-check
  now* → approve.

### Showing the AI (LLM mode)

With `CLAIMCHECK_LLM=ollama` in `.env.local` (local model on the DGX Spark), the same script works; each check takes
about 5–10 s, and the first check after the model has been idle also loads it (~20 s). Run one check before the meeting to warm it up.

- The check step shows **LLM + rules (N LLM-found)**; claims the model found carry an **LLM-found** badge and go through
  the same deterministic verifier. "The AI finds claims; it never decides whether they're true."
- Every scenario gives the same verdicts as in mock mode except **Courtyard Airport: Park, Sleep & Fly**, where the AI
  also asks the owner to confirm "Sleep near the runway" (1 CLARIFY), a location claim the rules don't extract.
- **Generate draft** (draft step, no planted error): the model writes the email using only in-scope approved sources. If the
  draft contains any claim the verifier can't back, it is discarded and the template is used, with a note saying so.
- LLM-mode evaluation results are in `eval-results/latest-llm.json` (see DECISIONS.md for the numbers).
- Viewing from a laptop while the app runs on the Spark: `ssh -N -L 3000:localhost:3000 <user>@<spark>` and open
  http://localhost:3000. Running the app on the laptop with the model still on the Spark: forward port 11434 the same way
  and set `CLAIMCHECK_LLM=ollama` in the laptop's `.env.local`.

### If something goes wrong

- A page looks stale → reload. Demo state is local; **Reset demo** (Owner inbox or Sources) clears it.
- A scenario lands on the wrong step → click the step in the stepper (completed steps are clickable).
- Port in use → `npx next start -p 3001`.
