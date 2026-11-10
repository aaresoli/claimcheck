# ClaimCheck — six-minute live demo

**Before the meeting:** Run the app in sample-data mode and open `/review`. From **Owner inbox**, **Registry**, or **Approved**, choose **Reset demo → Yes, reset**. Reset demo also puts the sample-data clock back on Nov 10, 2026. Return to Review and choose **Start over** if a previous draft is showing. The four cards under **Demo path** are the route below, in order. Allow the pre-flight panel a moment to update after typing. This is sample data; ClaimCheck checks and records decisions but never sends an email.

**One-line story:** “A marketer can draft quickly, but every factual claim still needs an approved source valid for this hotel, audience, region, and date.”

## 0:00–1:15 · Scene 1 — the right perk, wrong audience

1. Click **W elite perks: same email, two audiences** → **Draft the email →** → **Check every claim →**.
2. Point to **room upgrade** and **late checkout**. **Expected on screen:** both escalate because the email promises Gold Elite benefits to all members.
3. Say: “The perk is real, but this audience is too broad. ClaimCheck checks eligibility, not just whether a benefit exists.”
4. Open **Who can receive this email?** at the bottom of the Check step. **Expected:** the broad segments show **Blocked**, with the two perk claims listed as the claims that block them; **Gold Elite** and the higher tiers show **Safe**. Click **Use this segment** on the Gold Elite row. **Expected:** **Stale: re-check needed**, because the campaign changed. Click **Re-check now**. **Expected:** the two perk claims pass. If time is tight, stop after the initial escalation.

## 1:15–2:25 · Scene 2 — the missing total price

1. Click **Start over**, choose **W November rooms — destination fee missing**, then **Draft the email →** → **Check every claim →**.
2. **Expected:** the headline summary shows **2 ESCALATE**. Open **$289 per night** and its reason.
3. Say: “The room rate matches a source, but the mandatory $35 nightly fee is missing from the advertised total. A matching rate cannot override the total-price rule.”
4. Click the first **Apply suggested fix**. **Expected:** the corrected `$324 per night total` appears and the headline shows **0 ESCALATE, 0 CLARIFY**. Say: “The fix uses the approved rate and fee.”

## 2:25–3:45 · Scene 3 — a source still awaiting approval

1. Click **Start over**, choose **Courtyard business promo — December rates not set**, click **Act as Property marketer · Courtyard Riverton Downtown**, then draft and check.
2. **Expected:** **2 CLARIFY** for the `$149 per night` claims. Open one claim. Its suggested fix is the brand's approved fallback copy (“Find current rates for your dates on our booking page.”), which removes the unapproved price; don't apply it here, because this scene shows the owner route.
3. Say: “The December rate record exists, but it is still a draft. We ask the franchised hotel's revenue manager rather than guessing.”
4. Click **Request clarification** → **Send to owner inbox**. Open **Owner inbox**, switch to **Owner's Revenue Manager**, click **Approve draft source & resolve**, then **Back to the review to re-check →** and **Re-check**. **Expected:** **0 CLARIFY, 0 ESCALATE**. If time permits, open **Approval →**, switch back to the Courtyard marketer and **Submit for brand review**. Switch to **Brand marketing reviewer**, inspect the item in `/queue`, then click **Open in Review** → **Approval →** → **Approve for send**. The approval is tied to the submitted revision's exact text.
5. Say: “Approval is not permission to send forever. With today's sample data, every rate and link is stale. The pre-send gate blocks even this approved email until the record owner presses **Re-verify** on `/data-sources`. Re-verification is a source-owner action, not a marketer workaround.”

## 3:45–5:05 · Scene 4 — an edit invalidates the check

1. Return to **Review**, click **Start over**, and choose **Edit after check: marketer adds 'free valet'** → **Draft the email →**. If the page shows a role prompt, switch to the W Riverton marketer.
2. Point to **Pre-flight**. **Expected:** it says all claims pass so far. Say: “As the editor changes, the same rules flag problems before the full check; this preview records no approval.”
3. Click **Check every claim →**. **Expected:** **0 ESCALATE, 0 CLARIFY**. Click **Simulate the edit**.
4. **Expected:** **Stale: re-check needed** and the added valet sentence is highlighted. Open **Approval →** to show **Approve for send** disabled, then return to Check and click **Re-check now**. **Expected:** **1 ESCALATE** for free valet.
5. Say: “The checked text changed. Approval stays locked until the new words are checked, and this new claim contradicts the property facts.”

## 5:05–6:00 · Architecture and close

Open `/how-it-works` and point to the **Control matrix**. Say: “These are proposed source connections, their refresh controls, owners, and failure routes. The demo uses a local sample registry; it is not a live hotel integration. AI can help draft or extract claims, but the deterministic verifier makes the claim decisions, and a human approves the exact text. The pre-send gate checks the current source state again.”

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
