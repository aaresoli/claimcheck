# ClaimCheck — 5-minute demo script (for Accenture)

**Setup (before the meeting):** `npm run build && npm start`, open http://localhost:3000 in a 1440px-wide window.
Open **Owner inbox** and click **Reset demo → Yes, reset** so tickets and overrides are empty. Close other tabs.

Times are cumulative. Lines in quotes are suggested talking points.

---

## 0:00 — Overview (30 s)

1. Start on **Overview** (`/`).
   - "Making AI sound like W or Courtyard is easy. The hard part is proving every price, offer, perk and hotel fact is
     backed by an approved source for *this* hotel, *this* region, and *these* send, booking and stay dates. We call
     that temporal authority."
   - Point at the four-step flow and the three results: **Pass**, **Clarify** (ask the owner), **Escalate** (a person decides).
   - Point at the live results card: "These come from our evaluation harness — we'll come back to them."
2. Click **Start a review**.

## 0:30 — (1) A clean pass (40 s)

3. Click the scenario card **W holiday weekend — clean**. The app jumps to **Step 2 · Sources**.
   - "Only these sources can back a claim in this email. Everything else is excluded with a reason — expired, draft,
     out of scope." Point at the **Excluded sources** list (e.g., the summer offer *Expired*, December rate *Draft*).
4. Click **Draft the email →**, then **Check every claim →**.
   - Summary bar shows all **PASS**. Click any highlight (e.g., **20% off**) to open its card: source, version,
     provenance (SAMPLE), owner, and the ✓ checks for approved / hotel / region / publish / booking / stay / value.
   - "Every result shows its source and owner — 100% of verdicts in our evaluation."

## 1:10 — (2) December rates not set → clarify → owner approves → pass (1 min 20 s)

5. Click **Start over** (top right), then the scenario **Courtyard business promo — December rates not set**.
6. **Draft the email →** → **Check every claim →**. Summary: **2 CLARIFY**.
   - Open the **$149 per night** card: "The December rate exists, but Revenue Management hasn't approved it — it's a
     draft. ClaimCheck won't guess; it asks the owner."
7. On that card click **Request clarification** → **Send to owner inbox**. The card shows *Clarification sent*.
8. Click **Owner inbox** in the top nav.
   - "One owner per content type. Rates go to Revenue Management."
   - Type "December rates confirmed." and click **Approve draft source & resolve**.
9. Click **Back to the review to re-check →**, then **Re-check**. Summary: **all PASS**.
   - "The owner's approval flipped the source to approved; the same claim now passes with a named source and owner."
10. Click **Approval →** → **Approve for send**.
    - "A human approves. ClaimCheck never sends email — it exports the HTML and an audit record." Click
      **Audit record (Markdown)** or **Printable audit ↗** to show every claim, verdict, source, owner and the dates checked.
    - Optional: give a usefulness rating (1–5) — that feeds the human-study metrics.

## 2:30 — (3) Missing destination fee → escalate → apply fix (50 s)

11. Click **Start a new review** → scenario **W November rooms — destination fee missing** → **Draft the email →** →
    **Check every claim →**. Summary: **2 ESCALATE**.
    - Open **$289 per night**: "W Riverton has a mandatory $35 destination fee. Under the FTC fee rule, a price must
      show the total including mandatory fees. The rate itself is right — the disclosure is missing."
12. Click **Apply suggested fix**. The text becomes "$324 per night total, including the $35 nightly destination fee";
    the email is re-checked automatically and both escalations clear.
    - "Fixes only ever use approved values — here the approved rate plus the approved fee."

## 3:20 — (4) EU price guarantee → escalate (40 s)

13. Click **Start over** → scenario **EU price guarantee** → **Draft the email →** → **Check every claim →**.
    - Open **lowest price guaranteed**: "In EU markets, price guarantees and comparisons always go to Legal. The same
      'Best Rate Guarantee' phrase passes in the US, where we have an approved substantiation — region matters."
14. Click **Approval →**: **Approve for send** is disabled; overriding requires a written justification that is logged.

## 4:00 — (5) Evaluation results (50 s)

15. Click **Evaluate** in the top nav.
    - Main corpus: 24 emails with planted mistakes + 6 clean controls. "47 of 47 planted mistakes caught, 100% of
      results show source and owner, 1 false positive in 190 correct claims."
    - Click **Holdout B (8) — fresh, unseen**: "67% — below our 85% target. We wrote these after our last extractor
      change and report them as-is." Point at **Holdout B failure modes**: superlatives phrased in new ways, amenities
      not in our vocabulary, abbreviated dates. "Our first holdout scored 73%; we fixed those failure classes generically
      and then wrote a new holdout so we'd still have an honest number."
    - "Production would add an LLM extraction pass — it's built in and validated, the verifier stays deterministic —
      and connectors to the real rate, loyalty and offer systems."
    - Mention the human study: brand blind test (`Take the blind test`), review timer (≤ 5 min target), usefulness survey.

## 4:50 — Close (10 s)

- "ClaimCheck doesn't make AI write like the brand — it makes sure what the email *says* is backed, current and owned,
  and leaves the send decision with a person."

---

### Showing the AI (LLM mode)

With `CLAIMCHECK_LLM=ollama` in `.env.local` (local model on the DGX Spark), the same script works; each check takes
about 5–10 s, and the first check after the model has been idle also loads it (~20 s). Run one check before the meeting to warm it up.

- The check step shows **LLM + rules (N LLM-found)**; claims the model found carry an **LLM-found** badge and go through
  the same deterministic verifier. "The AI finds claims; it never decides whether they're true."
- **EU price guarantee** shows **2 ESCALATE**: besides "lowest price guaranteed", the AI flags "for less" in the subject
  line, a price comparison the rules missed. In the EU every comparison goes to Legal.
- **Generate draft** (draft step, no planted error): the model writes the email using only in-scope approved sources. If the
  draft contains any claim the verifier can't back, it is discarded and the template is used, with a note saying so.
- Evaluate: "With the local model, Holdout B goes from 8/12 caught (rules only) to 11–12/12," results in
  `eval-results/latest-llm.json`.
- Viewing from a laptop while the app runs on the Spark: `ssh -N -L 3000:localhost:3000 <user>@<spark>` and open
  http://localhost:3000. Running the app on the laptop with the model still on the Spark: forward port 11434 the same way
  and set `CLAIMCHECK_LLM=ollama` in the laptop's `.env.local`.

### If something goes wrong

- A page looks stale → reload. Demo state is local; **Reset demo** clears it.
- Scenario lands on the wrong step → click the step in the stepper (completed steps are clickable).
- Port in use → `npx next start -p 3001`.
