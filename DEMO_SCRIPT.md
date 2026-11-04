# ClaimCheck — six-minute live demo

**Before the meeting:** Run the app in sample-data mode and open `/review`. From **Owner inbox**, **Registry**, or **Approved**, choose **Reset demo → Yes, reset**. Return to Review and choose **Start over** if a previous draft is showing. The four cards under **Demo path** are the route below, in order. Allow the pre-flight panel a moment to update after typing. This is sample data; ClaimCheck checks and records decisions but never sends an email.

**One-line story:** “A marketer can draft quickly, but every factual claim still needs an approved source valid for this hotel, audience, region, and date.”

## 0:00–1:15 · Scene 1 — the right perk, wrong audience

1. Click **W elite perks: same email, two audiences** → **Draft the email →** → **Check every claim →**.
2. Point to **room upgrade** and **late checkout**. **Expected on screen:** both escalate because the email promises Gold Elite benefits to all members.
3. Say: “The perk is real, but this audience is too broad. ClaimCheck checks eligibility, not just whether a benefit exists.”
4. Click **Campaign** in the review steps, set **Audience segment** to **Minimum elite tier**, leave **Gold** selected, return to **Check**, and click **Re-check now**. **Expected:** the two perk claims pass. If time is tight, stop after the initial escalation.

## 1:15–2:25 · Scene 2 — the missing total price

1. Click **Start over**, choose **W November rooms — destination fee missing**, then **Draft the email →** → **Check every claim →**.
2. **Expected:** the headline summary shows **2 ESCALATE**. Open **$289 per night** and its reason.
3. Say: “The room rate matches a source, but the mandatory $35 nightly fee is missing from the advertised total. A matching rate cannot override the total-price rule.”
4. Click the first **Apply suggested fix**. **Expected:** the corrected `$324 per night total` appears and the headline shows **0 ESCALATE, 0 CLARIFY**. Say: “The fix uses the approved rate and fee.”

## 2:25–3:45 · Scene 3 — a source still awaiting approval

1. Click **Start over**, choose **Courtyard business promo — December rates not set**, click **Act as Property marketer · Courtyard Riverton Downtown**, then draft and check.
2. **Expected:** **2 CLARIFY** for the `$149 per night` claims. Open one claim.
3. Say: “The December rate record exists, but it is still a draft. We ask the franchised hotel's revenue manager rather than guessing.”
4. Click **Request clarification** → **Send to owner inbox**. Open **Owner inbox**, switch to **Owner's Revenue Manager**, click **Approve draft source & resolve**, then **Back to the review to re-check →** and **Re-check**. **Expected:** **0 CLARIFY, 0 ESCALATE**. If time permits, open **Approval →**, switch back to the Courtyard marketer and **Submit for brand review**. Switch to **Brand marketing reviewer**, inspect the item in `/queue`, and **Approve for send**. The approval is tied to the submitted revision's exact text.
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
