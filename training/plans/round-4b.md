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

## Result (Jan 1)

Nothing above was changed after the first run. `python3 round4/report.py` works out every number here from
`evidence/round-4b.jsonl`.

New locked tests, 995 claims, 477 of them wrong:

| Model | Fully right | Against round 3's 4B, 95% range | Wrong claims accepted | True claims doubted (of 518) |
| --- | --- | --- | --- | --- |
| Untrained 4B (without thinking) | 471 (47.3%) | −46.5 to −30.3 points | 370 | 30 |
| Round 3's 4B | 854 (85.8%) | – | **15** | 107 |
| Round 4a's 4B | 845 (84.9%) | −4.7 to +2.9 | 57 | 64 |
| **B, the night's model** | **933 (93.8%)** | +5.7 to +10.3 | 22 | 34 |
| B, second seed | 920 (92.5%) | +4.2 to +9.3 | 46 | 24 |
| B+DPO | 870 (87.4%) | −1.0 to +4.4 | 47 | 72 |

**Success was not reached.** B is clearly more accurate, but it accepts 22 wrong claims and round 3's model 15 (−0.2 to +3.2 points, so
the difference may be chance). The second seed accepts 46, which is clearly more than round 3's.

With the cut-off, each model with its own, picked on the used-up tests:

| Model | Locked: wrong accepted (of 477) | Locked: true doubted (of 518) | Project: wrong accepted (of 129) | Project: true doubted (of 793) |
| --- | --- | --- | --- | --- |
| Round 3's 4B | 15 → 9 | 107 → 153 | not measured | not measured |
| **B** | 22 → **12** | 34 → **93** | 43 → **9** | 55 → **193** |
| B, second seed | 46 → 13 | 24 → 140 | 58 → 10 | 35 → 277 |
| B+DPO | 47 → 11 | 72 → 227 | 32 → 2 | 110 → 465 |

Without a cut-off, B gets 805 of the project's 922 claims right, the second seed 818 and B+DPO 761 (round 3: 669, round 4a: 808, stock
30B: 817 with 1 wrong claim accepted).

**What was learned**
- **The mix matters.** With all of round 3's rows back in, the model kept what it had learned there and the gain of round 4a.
- **Wrong acceptances swing with the seed.** Two runs that differ only in the seed are 1.3 points apart in accuracy, but one accepts twice
  as many wrong claims. Round 4a's single run could not have shown that. Two seeds are still few.
- **The model knows more than it says.** Its own probabilities separate many wrong approvals from right ones, and the cut-off brought both
  seeds to about the same level (12 and 13). On these tests that did more than any of the training changes. The price is more claims for a person to check.
- **The 2% did not carry over exactly:** 12 of 477 is 2.5%, and 9 of 129 on the project's claims is 7.0%.
- **DPO made it worse.** It learned its 208 pairs (the right line became likelier in 35 of the first 40, before 10), but got worse on every test.
  A possible reason: the pairs hold only steps that went wrong, in both directions, and some differ only in the order of the
  records. That was not tested. One run, one setting.

**Runs.** B: 243 steps, 71 minutes, 1,137 tokens a second, held-out loss 0.492 to 0.010. Second seed: 72 minutes. DPO: 52 steps, 47 minutes.
The first start of B was stopped after about 20 steps and begun again with a smaller memory cap (46 GiB, was 50), because other programs had
left little room. Nothing had been tested by then. Peak 83 °C; never under 57 GiB of free memory.

**Limits.** The tests are synthetic and come from the same generators as the training rows, with other names and wordings. The
project's claims are development data. Comparing round 3's model with its own cut-off was added during the night. Not done: new kinds
of claims, a third seed, the sealed emails, 4-bit. The app doesn't use any of these models.
