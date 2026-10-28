# ClaimCheck — demo script (for Accenture)

About 11 minutes. Segments marked **⏩ optional** can be skipped to fit 8–9 minutes. Lines in quotes are suggested
talking points; times are cumulative.

**Setup (before the meeting):** `npm run build && npm start`, open http://localhost:3000 in a 1440px-wide window.
Open **Owner inbox** and click **Reset demo → Yes, reset** so tickets, approvals, overrides and the demo clock are reset.
Close other tabs. Everything runs offline in mock mode; no API key is needed.

**The story in one line:** *ClaimCheck checks every claim against an approved, owned, in-scope, in-date source — and
keeps checking after approval, until the email is actually sent.*

---

## 0:00 — The question (45 s)

1. Start on **Overview** (`/`) and scroll to **Situation → Complication → Question**.
   - Situation: "Marriott wants one AI tool, starting with W and Courtyard, that helps marketers at franchised and
     managed hotels get approved promos out faster."
   - Complication: "Companies answer for what their channels say (Air Canada's chatbot, the UK ASA's hotel 'from'
     prices, Marriott's 2023 resort-fee settlement, the FTC fee rule). Ungrounded AI invents facts, and an upbeat
     brand voice makes it *people-please*. And if it's slow or untrusted, nobody uses it."
   - Question: read it out.
2. Point at **The review flow**: "The four steps are the flow we designed. The row underneath is what we learned it
   needs: approval is a point in time, so authority is checked until the email goes out." Click **Start a review**.

## 0:45 — A clean W email passes, and *when* it can go out (1 min)

3. Scenario **W holiday weekend — clean**. Step 2 shows only the sources that apply to this hotel, region and dates;
   open **Excluded sources** ("the December rate is still a draft, a fall offer expired").
4. **Draft the email →** → **Check every claim →**: all **PASS**. Click **20% off**: source, version, SAMPLE label,
   owner, *Authority: Property*, and a ✓ for approved / hotel / region / publish / booking / stay / value.
   - "Every result shows its source and owner — 100% across every test set."
5. Scroll to **Send window**: "Sendable Nov 1 – Dec 15. Before Nov 1 the Holiday Weekend Takeover may not be
   published; after Dec 15 the booking window has closed. ClaimCheck re-ran the same verifier for every send date — it
   only has to evaluate the days a publish window opens or closes, so it's exact, not sampled."

## 1:45 — ⏩ optional: scheduled too early → move the send date (45 s)

6. **Start over** → **W Black Friday flash sale — scheduled too early** → draft → check: **8 CLARIFY**.
   - Send window: "Not sendable on Nov 24. The flash sale may only be advertised Nov 27 – Dec 1."
   - Click **Move send date to Nov 27 and re-check** → all **PASS**. "Same words, right date."

## 2:30 — Courtyard December rates → clarify → owner approves → approve (1 min 45 s)

7. **Start over** → **Courtyard business promo — December rates not set** → **Draft the email →** → **Check every
   claim →**. Summary: **2 CLARIFY**.
8. Open **$149 per night**: "The December rate exists but is still a draft. ClaimCheck won't guess." Point at **What to
   do next**: "This Courtyard is *franchised*, so the question goes to the owner's revenue manager, not Marriott
   Revenue Management — with an FAQ link, a helpline and a 24-business-hour SLA."
9. **Request clarification** → **Send to owner inbox**. Open **Owner inbox**: the ticket shows *Due in …*.
   - Optional (10 s): **Simulate 24 business hours passing** → the unanswered ticket is auto-escalated.
10. **Approve draft source & resolve** → **Back to the review to re-check →** → **Re-check**: all **PASS**.
11. **Approval →** → **Approve for send**. "The approval is locked to the SHA-256 of this exact text, records the send
    window (Nov 1 – Dec 10), and is sealed into a hash-chained audit trail. ClaimCheck never sends email."

## 4:15 — Approval is a point in time: the registry changes before the send (1 min 30 s)

12. "A week later, Revenue Management pulls the December rate back for revision." Open **Registry** → search *King,
    December* → open **Courtyard Riverton Downtown — King, December 2026** → the panel lists **Relied on by approved
    emails**.
13. Set **Status** to *Draft* → **Preview impact**: "Saving would change 1 approved email — 2 claims would stop
    passing." "Before anyone saves an edit, they see which approved emails it breaks." → **Save override**.
14. Open **Approved**: **Drifted · re-check before sending** — "$149 per night ×2: PASS → CLARIFY", and *what changed
    in the registry*. "Hash locking stops the *text* changing after approval; monitoring catches the *world*
    changing."
15. ⏩ optional (30 s): **More → Integration API** → pick *Courtyard business promo* → **Send POST /api/v1/check** →
    **Pre-send check for this text**: `"approved": true, "sendable": false` with the blocker in plain language. "This is
    the call an email platform makes right before sending. The platform sends; ClaimCheck tells it whether the
    approval still holds."
    - Optional: on **Approved**, **Simulate tampering (demo)** → the audit chain breaks at that record.

## 5:45 — W missing fee → escalate → fix; then an edit after the check (2 min)

16. **Review** → **Start over** → **W November rooms — destination fee missing** → draft → check. Summary: **2
    ESCALATE**. Open **$289 per night**: "W Riverton has a mandatory $35 destination fee. Under the FTC fee rule the
    price must show the total."
    - Open **Why this result?**: "Two rows were true — the price *matches* the approved rate, but the all-in total is
      missing — and the legal row outranks the match. The decision table is a pure function; every row is tested."
17. **Apply suggested fix** → "$324 per night total, including the $35 nightly destination fee" → re-checked, all
    **PASS**. "Fixes only use approved values: the approved rate plus the approved fee."
18. Now the marketer edits after the check: click **← Edit draft** and add *Valet parking is free all weekend.* to the
    second paragraph. Click **Check every claim →**.
    - While you type, the **Pre-flight** panel beside the editor already lists *Valet parking* (ESCALATE · Property
      Operations): "Same rules, a moment after you stop typing. It records nothing, so the check below still counts."
    - The results are marked **Stale: re-check needed** and the new sentence is highlighted. **Approval →**: **Approve
      for send** is locked.
    - Back to the check → **Re-check now** → **1 ESCALATE**: "W's valet is charged, $55 a night."
    - Backup if typing is awkward: scenario **Edit after check: marketer adds 'free valet'** → check → **Simulate the
      edit**.

## 7:45 — ⏩ optional: Courtyard offer the hotel didn't opt into, and the EU guarantee (1 min)

19. **Courtyard double points: hotel didn't opt in** → draft → check: **CLARIFY — Hotel did not opt into this
    campaign**. "Winter Double Up is an enterprise campaign. The W opted in; this franchised Courtyard declined."
    **Remove sentence** → all **PASS**.
20. **EU price guarantee** → **lowest price guaranteed** → **ESCALATE — Legal rule**. "The region tag selects the legal
    rule set, and legal rules run first. The same 'Best Rate Guarantee' passes in the US with an approved
    substantiation; in the EU, Legal reviews every guarantee."

## 8:45 — Data sources and the SME pack (45 s)

21. Open **Data sources**. "This is what ClaimCheck needs to be trusted: 14 data sources at enterprise, property and
    governance level. Each says *why it's needed* — usually, without it the model fills the gap by inventing something —
    and what it would be in production." Point at the **content authority map** and the **ownership index**
    (managed vs. franchised). **Preview pack** → "the pack we'd hand a data-governance expert, with ten open
    questions."

## 9:30 — How strong is the evidence? (1 min 15 s)

22. Open **Evaluate**. "Every planted mistake in every set is caught — 117 of 117. With 12 to 15 mistakes per holdout,
    that's a 95% interval, not a guarantee." Point at **Beyond the committed corpus**:
    - **First contact 64.9%**: "The first time each fresh set ran, rules caught 37 of 57. Every set is at 100% today
      because its misses became fixes — so the first runs are the honest generalization number."
    - **Value-only grounding 61.5%**: "A check that only asks 'does any source say this value?' catches 72 of 117.
      Scope, status, legal rules and dates catch the rest. That's temporal authority, measured."
    - **Generated mistakes 88.3%**: "Over 1,300 systematic variants. On held-out wording written before our fixes,
      adding words didn't carry over — rules stay at 37%. Changing *where* the safety net looks did: 33% → 84%. Rules
      improve where they're pointed. That's why the AI's job is *finding* claims, and the deterministic verifier's job
      is *judging* them."
23. ⏩ optional: **More → Research notes** for the definition, the ablation matrix (which layer catches which mistake)
    and threats to validity. Fabrication stress test and human study: "built; they need a live model and reviewers, so
    they say *not run yet* — we never show numbers we didn't measure."

## 10:45 — Close (15 s)

- "ClaimCheck doesn't make AI sound like the brand — it makes sure what the email *says* is backed, current, owned and
  in scope, routes every gap to the right person, keeps checking until the email is sent, and leaves the send decision
  with a human."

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
about 5–10 s, and the first check after the model has been idle also loads it (~20 s). Run one check before the meeting
to warm it up.

- The check step shows **LLM + rules (N LLM-found)**; claims the model found carry an **LLM-found** badge and go through
  the same deterministic verifier. "The AI finds claims; it never decides whether they're true."
- Every scenario gives the same verdicts as in mock mode except **Courtyard Airport: Park, Sleep & Fly**, where the AI
  also asks the owner to confirm "Sleep near the runway" (1 CLARIFY), a location claim the rules don't extract.
- **Generate draft** (draft step, no planted error): the model writes the email using only in-scope approved sources. If
  the draft contains any claim the verifier can't back, it is discarded and the template is used, with a note saying so.
- LLM-mode evaluation results are in `eval-results/latest-llm.json` (see DECISIONS.md for the numbers).
- Viewing from a laptop while the app runs on the Spark: `ssh -N -L 3000:localhost:3000 <user>@<spark>` and open
  http://localhost:3000. Running the app on the laptop with the model still on the Spark: forward port 11434 the same
  way and set `CLAIMCHECK_LLM=ollama` in the laptop's `.env.local`.

### If something goes wrong

- A page looks stale → reload. Demo state is local; **Reset demo** (Owner inbox, Registry or Approved) clears it.
- A scenario lands on the wrong step → click the step in the stepper (completed steps are clickable).
- The drift beat shows nothing → the December email must be *approved* first (step 11), and the edit *saved* (step 13).
- Port in use → `npx next start -p 3001`.
