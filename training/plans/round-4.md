# Round 4: a small model that holds up on real-length prompts (proposal, Dec 29, 2026)

The first night is in [round-4a.md](round-4a.md); the full plan below is not done. Once the first training run starts, the parts marked **fixed** don't change.

## Why

Round 3's 4B model got 92% of the locked claims right but 73% of the project's own (`python3 recount.py`). It is not ready to
replace the 30B model, and the data says why:

| | Training rows | The app's prompts |
| --- | --- | --- |
| Records in the catalog | 42 on average, 62 at most | 279 |
| Prompt tokens | about 2,900 | about 10,400 |
| Claims that are true | 41% | 86% |
| Kinds of claim | mostly sums, dates and limits | mostly hotel facts, offers and perks in free wording |

- The 4B's main mistake is doubting true claims: 184 of its 253 errors on the project's claims are a true claim called
  "conflicts".
- `small/train.py` leaves out rows over 9,000 tokens, so it could not have trained on a prompt of the app's size.
- The training questions are too uniform. The 30B's held-out loss fell from 0.39 to 0.01 in 20 steps, with 155 to go.
- One run per model, one learning rate, one data size. Nothing shows what mattered.

## Question

Can a tuned Qwen3 4B do claim matching in the app, alone or by passing the claims it is unsure of to the 30B model?

## Steps

Each step ends in a decision. Stop at the first "stop".

**1. Find the cause, without training.** Ask round 3's 4B the project's claims again with (a) only the hotel's own records, 94 to
136 of them, and (b) the 40 records a simple text search ranks highest. Same claims, shorter prompt.
If accuracy rises by 8 points or more, length is the main cause and the search step becomes part of the design. If not, it is the
kinds of claim, and step 2 puts its weight there.

**2. New rows.** About 2,400, labels and worked steps still written by code.
- Catalogs of 40 to 300 records, a third of them at the app's full size.
- New claim families: amenities, opening hours, loyalty perks, offer terms, several facts in one sentence, vague praise.
- 70% true claims. Wrong ones differ in one detail, and sister hotels supply close look-alikes.
- The stock 30B words the sentences and code checks them, as in rounds 1 to 3. No sentence from the project's emails is used.
- Raise the trainer's row limit to 14,000 tokens and prove it fits in memory on the 20 longest rows first.

**3. New tests, locked before training (fixed).**
- *Synthetic:* 100 prompts at full catalog size. New names and wordings, and two claim families that are never trained on. No
  statement may also appear in the training rows (25 of round 2's 360 hard claims did, as short phrases).
- *Emails:* a new sealed set of 30, written like sets S and T and scored once.
- The project's own claims (922) choose between settings. They are development data and never the headline.

**4. Supervised training, with ablations.** 4B, LoRA on full-precision weights. Change one thing at a time, judged on the project's claims:

| Compared | Runs |
| --- | --- |
| Data size: 25%, 50%, 100% of the rows | 3 |
| Rank 16 against 64, at 50% | 1 more |
| Round 3's short rows against the new rows, same number of tokens | 1 more |
| Final setting with three seeds | 2 more |

**5. Learn from its own mistakes.** Ask the tuned model 1,500 new generated questions, keep the ones it gets wrong, and train with
DPO: the code-written answer is preferred, its own wrong answer rejected. Keep this step only if it lowers false doubts without
accepting more wrong claims. A later option is GRPO, with the code-written label as the reward.

**6. Know when it is unsure.** Take the probability the model gives its answer word, calibrate it on the project's claims, and pass
the least certain claims to the 30B. Report the whole curve: share passed on against accuracy.

**7. Make it cheap to run.** Merge the adapter, quantize to 4-bit, and measure accuracy again on the served model, since that is
what would run. Round 3's 4B took 5.0 s a prompt against 2.4 s for the 30B, so speed is a requirement here, not a bonus.

**8. Show it.** Loss curves, ablations and the pass-on curve on `/model`, every answer in `evidence/`, and a model card. Publishing
weights or data needs the owner's yes and a licence check: Qwen3 is Apache 2.0, but the 30B model worded part of the data.

## The bar (fixed)

On the new synthetic test, and with ranges that draw whole prompts and seeds again:

1. **Alone:** the 95% range of (tuned 4B minus stock 30B) stays above −2 points, and it accepts no more wrong claims than the 30B
   plus 1 point.
2. **Or together:** the same bar for the pair, with at most 25% of claims passed on, and less time per prompt than the 30B alone.
3. **And in the app:** on the sealed emails, no fewer planted mistakes caught than with the stock 30B linking.

If 1 or 2 holds and 3 holds, the small model becomes an option in the app. Anything else is reported as it is, and the default
stays. The sealed emails are scored once.

## Cost

Round 3 trained the 4B at 1,221 tokens a second. The new rows come to about 17 million tokens, so one full pass takes about 4 hours
if that speed holds on longer rows. Step 2's memory check will tell; long rows recompute layers and may be slower.

| | GPU hours |
| --- | --- |
| Step 1 | 1 |
| Step 4: a quarter, a half, a half, one short-row run (up to 4) and three full runs | 21 |
| Steps 5 to 7 | 5 to 7 |
| Tests of every run | 4 |

About 32 hours, in overnight sessions with the existing memory and heat limits. The 30B server and other GPU jobs must be stopped
while it trains. Wording the rows and writing the email set come on top.

## What this can't show

The tests are still synthetic and the emails are written by an AI model. No person has labeled any of it.
