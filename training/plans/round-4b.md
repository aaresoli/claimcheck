# Round 4b: fewer wrong claims accepted (Jan 1, 2027)

Written and committed before the first training run of the night, together with the new locked test. Window: 02:00 to 08:25.

[Round 4a](round-4a.md) made the 4B right more often, but it accepts more wrong claims: 40 of 129 on the project's claims, before 13.
Accepting a wrong claim is the costly mistake here. Tonight tries three ways to bring that down.

**No new kinds of claims are written.** The gaps that 4a listed (weekdays, limits, "all taxes") stay open. Rows come from the
generators and rows that already exist, mixed differently.

1. **Mix (model B).** From the untrained 4B: all 642 rows of round 3 plus 330 rows of 4a. Round 3's rows are 60% wrong claims, 4a's about
   30%, so the share of wrong claims goes up and the sums come back. LoRA rank 16, learning rate 2e-4, bf16, one pass, seed 3407.
2. **DPO (model B+DPO).** `round4/mine.py` asks B 300 rows it was not trained on, `round4/dpo.py` trains on the steps it got wrong.
3. **Confidence.** The probability the model gives its own verdict. An approval below a cut-off becomes "unsure" and goes to a person.

## Data, and what each set is for

| Set | Role |
| --- | --- |
| `final-r4b.jsonl` (50 prompts, 521 claims) and `final-multi-b.jsonl` (40, 474), made tonight with a new seed | **Locked.** Scored once, at the end |
| The three earlier locked tests (150 prompts, 1,527 claims) | Used up; now they pick the model and the cut-off |
| The project's claims (134 prompts, 922 claims) | Development data, reported, not used to pick |

## Rules (fixed)

- **Model:** B+DPO is the night's model if, on the earlier locked tests, it accepts fewer wrong claims than B and is at most 1 point less
  accurate. Otherwise B.
- **Cut-off:** the lowest that leaves at most 2% of wrong claims accepted on the earlier locked tests. Of two measures (probability of
  the verdict word; probability of the whole worked step), the one that doubts fewer true claims there.
- **Success:** on the new locked tests, the night's model without a cut-off is more accurate than round 3's 4B (95% range above zero,
  whole prompts drawn again) and accepts no larger share of wrong claims.
- **With the cut-off:** reported next to it as wrong claims accepted and true claims doubted. No bar: it is a trade.
- A second seed of B runs if time is left, and is reported whatever it shows.

**This decides nothing about the app.** That needs the bar in [round 4](round-4.md), including the sealed emails.
