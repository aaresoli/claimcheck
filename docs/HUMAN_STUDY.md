# Human review study protocol

## Purpose and consent

This study tests whether ClaimCheck changes the time and accuracy of a human decision on promotional email copy. The software is a university capstone prototype using sample data; it does not send email. Consent line shown before enrollment: “I consent to my timed, deidentified review responses being used for this capstone study. I may stop at any time.” A participant uses initials or an assigned code, not a full name. Do not include personal information in notes.

## Procedure

1. Assign participant indices in arrival order through `/evaluate/study`. Odd and even indices alternate condition order. Each participant receives eight distinct emails with known planted mistakes from the main, v2, and holdout pools: four manual and four ClaimCheck. The same participant never sees an email twice. Do not reveal annotations until the session ends.
   Reset the demo before the first participant and do not change registry overrides while sessions run, so both conditions use the same source state.
2. Ask each participant to take the separate brand blind test once using the link on their completed study page (`/evaluate/blind?session=…`). It uses a fresh seed and saves answers with their study session. This is a separate voice outcome, not part of the manual-versus-tool comparison.
3. For a manual task, give only the email and printable source packet. The packet includes spatially relevant approved, draft and expired registry records, with status and windows, as a marketer might gather them. Ask the reviewer to compare the email with the packet, select or copy each problematic phrase, add a short decision note, then submit. The timer starts when the task opens.
4. For a ClaimCheck task, follow the link into the normal `/review` workspace. Inspect scope and run the claim check before submitting. Mark the phrases the reviewer accepts as problems, add a decision note, and rate usefulness 1–5. The study timer begins when the workspace opens and stops at submission. Do not use the source packet in this condition.
5. Keep the order assigned by the app; do not swap or substitute emails mid-session. A resumed task continues its timer within the same browser session. Stop if the participant withdraws. Export through `/api/study?format=json` or `?format=csv` after sessions finish. `/.study/` is local and excluded from Git; Reset demo only clears `/.runtime/`.

## Measures and analysis

One row per participant × email contains condition, duration in milliseconds, marks, planted mistake IDs caught, planted total, false flags, tool usefulness (tool rows only), and completion time. The JSON export includes linked blind-test answers; CSV repeats the blind score and total on each row. A mark counts as a catch when its copied phrase overlaps an annotated planted span. A mark matching no planted span counts as a false flag. Keep annotations fixed. Inspect ambiguous marks against the original notes before final analysis; document any adjudication.

For each participant, average the four durations in each condition and calculate the caught/planted proportion and false flags per email. Compare *paired participant-level differences* (ClaimCheck minus manual) in time, catch proportion and false flags. Report means and 95% paired bootstrap intervals resampling participants, with individual paired values and the sample size. A negative time difference supports “faster”; do not claim it before the study runs. Use Wilson intervals for pooled catch proportions as descriptive context, not as a substitute for the paired analysis. Report tool usefulness as its observed distribution and mean, and the blind test separately. Do not treat repeated emails from one participant as independent observations.

No outcomes are reported in this protocol. The timed demo reviews in `/.runtime/` are distinct from this controlled study.
