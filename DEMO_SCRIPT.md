# ClaimCheck — six-minute live demo

**Before the meeting:** Run the app in sample-data mode and open `/review`. From **Owner inbox**, **Registry**, or **Approved**, choose **Reset demo → Yes, reset**. Reset demo also puts the sample-data clock back on Nov 10, 2026. Return to Review and choose **Start over** if a previous draft is showing. The four cards under **Demo path** are the route below, in order. Allow the pre-flight panel a moment to update after typing. This is sample data; ClaimCheck checks and records decisions but never sends an email.

**One-line story:** “A marketer can draft quickly, but every factual claim still needs an approved source valid for this hotel, audience, region, and date.”

**What the check screen shows now.** Beside the PASS / CLARIFY / ESCALATE counts there is a neutral **not examined** count, and above the email a line such as “3 of 5 sentences were not examined — no claim was found in them. Read these yourself.” Those sentences are highlighted in the email (**Highlight unexamined text** turns this off and on). Each PASS card says what it covers: “Confirms “…” against …”, and, if the rest of its sentence has no claim, “Other wording in this sentence was not checked.” On **Approval →** the same count reappears: “N sentences were not examined by ClaimCheck. Approving confirms you have read them.” The counts below are for sample-data (rules) mode; in LLM mode the line can also say how many sentences the AI reading judged to carry no checkable fact.

## 0:00–1:15 · Scene 1 — the right perk, wrong audience

1. Click **W elite perks: same email, two audiences** → **Draft the email →** → **Check every claim →**.
2. Point to **room upgrade** and **late checkout**. **Expected on screen:** both escalate because the email promises Gold Elite benefits to all members, and so does the **2 pm** detail beside them, because only the Gold-and-above late-checkout benefit states it. The coverage line reads **3 of 5 sentences were not examined** (the subject, the preheader and the opening line, which make no checkable claim).
3. Say: “The perk is real, but this audience is too broad. ClaimCheck checks eligibility, not just whether a benefit exists.”
4. Open **Who can receive this email?** at the bottom of the Check step. **Expected:** the broad segments (all guests, Marriott Bonvoy members, Silver Elite) show **Blocked**, with three claims listed under **Claims that block it**: **“room upgrade”**, **“2 pm”** and **“late checkout”**, each "(requires Gold Elite members and above)"; **Gold Elite** and the higher tiers show **Safe**. Click **Use this segment** on the Gold Elite row. **Expected:** **Stale: re-check needed**, because the campaign changed. Click **Re-check now**. **Expected:** the two perk claims and the **2 pm** detail pass. If time is tight, stop after the initial escalation.

## 1:15–2:25 · Scene 2 — the missing total price

1. Click **Start over**, choose **W November rooms — destination fee missing**, then **Draft the email →** → **Check every claim →**.
2. **Expected:** the headline summary shows **2 ESCALATE** and **2 not examined**; the line reads **2 of 8 sentences were not examined** (the subject and “Weekends were made for this.”). Open **$289 per night** and its reason.
3. Say: “The room rate matches a source, but the mandatory $35 nightly fee is missing from the advertised total. A matching rate cannot override the total-price rule.”
4. Click the first **Apply suggested fix**. **Expected:** the corrected `$324 per night total` appears and the headline shows **0 ESCALATE, 0 CLARIFY**. Say: “The fix uses the approved rate and fee.” Open the **Pass** tab and point to a scope note (“Confirms … against …”; open a card if its note is not showing). Say: “A pass covers this claim, not the whole email. The highlighted sentences had no claim in them, so the screen tells the reviewer to read them.”

## 2:25–3:45 · Scene 3 — a source still awaiting approval

1. Click **Start over**, choose **Courtyard business promo — December rates not set**, click **Act as Property marketer · Courtyard Riverton Downtown**, then draft and check.
2. **Expected:** **2 CLARIFY** for the `$149 per night` claims; the coverage line reads **3 of 9 sentences were not examined** (the subject, a question and “We'll keep it simple.”). Open one claim. Its suggested fix is the brand's approved fallback copy (“Find current rates for your dates on our booking page.”), which removes the unapproved price; don't apply it here, because this scene shows the owner route.
3. Say: “The December rate record exists, but it is still a draft. We ask the franchised hotel's revenue manager rather than guessing.”
4. Click **Request clarification** → **Send to owner inbox**. Open **Owner inbox**, switch to **Owner's Revenue Manager**, click **Approve draft source & resolve**, then **Back to the review to re-check →** and **Re-check**. **Expected:** **0 CLARIFY, 0 ESCALATE**. If time permits, open **Approval →**, switch back to the Courtyard marketer and **Submit for brand review**. Switch to **Brand marketing reviewer**, inspect the item in `/queue`, then click **Open in Review** → **Approval →** → **Approve for send**. The approval is tied to the submitted revision's exact text.
5. Say: “Approval is not permission to send forever. With today's sample data, every rate and link is stale. The pre-send gate blocks even this approved email until the record owner presses **Re-verify** on `/data-sources`. Re-verification is a source-owner action, not a marketer workaround.”

## 3:45–5:05 · Scene 4 — an edit invalidates the check

1. Return to **Review**, click **Start over**, and choose **Edit after check: marketer adds 'free valet'** → **Draft the email →**. If the page shows a role prompt, switch to the W Riverton marketer.
2. Point to **Pre-flight**. **Expected:** it says all claims pass so far. Say: “As the editor changes, the same rules flag problems before the full check; this preview records no approval.”
3. Click **Check every claim →**. **Expected:** **0 ESCALATE, 0 CLARIFY**, and **2 of 7 sentences were not examined**. Say: “All claims pass, but two sentences had no claim in them; the screen still says so.” Click **Simulate the edit**.
4. **Expected:** **Stale: re-check needed** and the added valet sentence is highlighted. Open **Approval →** to show **Approve for send** disabled, then return to Check and click **Re-check now**. **Expected:** **1 ESCALATE** for free valet; the line now reads **2 of 8 sentences**, because the new valet sentence was checked.
5. Say: “The checked text changed. Approval stays locked until the new words are checked, and this new claim contradicts the property facts.”

## 5:05–6:00 · Architecture and close

Open `/how-it-works` and point to the **Control matrix**. Say: “These are proposed source connections, their refresh controls, owners, and failure routes. The demo uses a local sample registry; it is not a live hotel integration. AI can help draft or extract claims, but the deterministic verifier makes the claim decisions, and a human approves the exact text. The pre-send gate checks the current source state again.”

## Two 30-second evidence points (for the close or for questions)

**Blind Holdout P.** Say: “After fixing what our last blind set exposed, we had Claude Opus 5.5 write eighteen new emails in different copywriter voices, from the registry and the rules only, without seeing our code or results. We committed them first and scored them once, with no changes. Rules alone caught 40 of the 50 planted mistakes, 80 percent, with a 95 percent interval of 67 to 89. With the local model, 43 of 50, 86 percent: just above our 85 percent target, but the interval runs from 74 to 93, so we can't claim the target is met. False alarms are the real unsolved problem: 38 of 297 true claims flagged by rules, about 13 percent, and 66 with the model, about 22 percent. And the lesson is plain: the 25 rules we wrote from the previous blind set, Holdout O, took that set from 35 of 45 to 43 of 45, but this new set scored about the same as Holdout O's first run. Fixing one set's wording does not generalize. So on new copy ClaimCheck is a triage aid that sends most mistakes, and some true claims, to a person; it is not a gate that approves copy on its own. It's why a person approves every email.” (Show `/research` → **First contact** if asked; the home page also features this result.)

**Fabrication.** Say: “We asked the local model to draft 180 emails from briefs with facts deliberately missing. It was supposed to write a NEEDS SOURCE placeholder instead of guessing. It did that for 9 of 360 missing facts. Of the 3,407 claims in its drafts, 618, about 18 percent, could not be backed by the registry. Some of those are the verifier being strict, so that is an upper bound on invention. The point is that the drafter cannot be trusted to hold back. The deterministic verifier is the gate: a draft with an unbacked claim is thrown away.” (Show `/evaluate` → **Fabrication stress test** if asked.)

**If something goes wrong:** Use **Start over** to reload the scene; if an earlier owner decision or source override is affecting results, use **Reset demo → Yes, reset** and start at scene 1. If an optional model call is slow, run in mock mode; the four-scene path needs no API key. If the owner inbox step takes too long, stop at the two CLARIFY results and explain the owner decision verbally.

**Reset after the demo:** Choose **Reset demo → Yes, reset** from Owner inbox, Registry, or Approved. This clears demo tickets, approvals, overrides, and the demo clock; then return to `/review`.

**Optional enterprise extension (about two minutes):** Open `/rollout` to check one email across several hotels and show why the same claim may pass for one and fail for another. Open `/queue` as the brand reviewer to show franchise return comments and revision history. From an approved email, use the printable audit download to show the exact-text decision, cited source windows and audit hash. These are sample workflows; source connectors, SSO and the email-platform send gate still need production integration.

## Optional Release 6 extensions (about two to three minutes)

- **Apply all safe fixes (Scene 2):** instead of the single fix, click **Apply all safe fixes**. **Expected:** an **Applied safe fixes** notice and **0 ESCALATE**. Each round is re-checked, and a round that breaks a passing claim is undone. Fallback copy is never applied this way.
- **One request per owner (Scene 3):** click **Request all from owners** instead of the single request, then **Send to owners & open inbox**. **Expected:** one Revenue Manager ticket in `/inbox` with **Items (2)**, both `$149 per night` claims.
- **Approved claim library (Step 3):** on Scene 4's draft, open **Approved claim library** and click **Insert** on a block. **Expected:** Pre-flight still says all claims pass so far, because each block is built from approved, in-scope, date-valid sources.
- **Paste HTML (Step 3):** click **Paste HTML**, paste the email markup and click **Convert to checkable text**. **Expected:** a summary of the links, image alt text, hidden text and merge fields found; the preheader and body are filled with the text that will be checked and approved.
- **Co-signed override (Scene 1, Step 5):** before fixing the audience, act as **Brand marketing reviewer**, tick **Override with written justification**, write the reason (20 characters or more) and click **Approve with override**. **Expected:** "Sent for co-sign". Switch to **Brand marketing lead**, open `/queue` (**Overrides awaiting co-sign**) and click **Co-sign** → **Confirm Co-sign**; the approval then names both reviewers. Legal escalations can never be overridden.
- **Valid until and monitoring (`/approved`, `/inbox`):** approve an email first (Scene 3's optional approval, or **W holiday weekend — clean**). `/approved` shows its **Valid until** date; click **Run monitoring now** (**Last monitoring run** appears), then open `/inbox` to show any alerts by owner: drift, stale sources, or an approval expiring soon. Monitoring only reads and alerts.
