# Training: matching claims to records

ClaimCheck finds each claim in a hotel email and asks which approved record it matches. Rules do most of this.
Where they find nothing, a language model on a local server can propose a record. Fixed rules still decide the verdict.

This folder fine-tunes that one step. The model gets a list of records and some statements from an email. For each
statement it answers `same`, `conflicts` or `not_covered`, and names the records. The base model is Muse Glimmer
1.5 30B, in 4-bit form.

**Result: the tuned model did better on the locked tests, but it missed its safety bar by one claim. It is off by
default.** The second reader in the app is the stock model, not this one.

## The rounds

Round 1 trained the model to answer at once, with no working shown. It unlearned how to reason: with low reasoning
effort it fell from 96.6% to 67.5% on multi-step claims. Round 2 trains short worked steps first, then the answer.
Round 3 asks whether a much smaller model can do the same job, with the same rows. The steps and tables below are for
rounds 1 and 2; round 3 has [its own section](#round-3-small-models) and lives in [`small/`](small/README.md).

## Data

All hotels, records and claims are made up. Code draws the facts, does the sums and writes every label and every
worked step. No label comes from a model.

| Program | Claims | Who writes the sentence |
| --- | --- | --- |
| `multi.py` | several steps: totals with an offer and a fee, stays across two months, savings, offer dates | code, from templates |
| `hard.py` | harder single claims: fees, discounts, deadlines, limits, member levels | the stock model; code checks it |
| `build.py` | plain single claims, and mix-ups with a sister hotel | the stock model; code checks it |

`world.py` holds the made-up names and the kinds of facts. `mix2.py` joins the rows, adds the worked steps, works the
sums out again and stops if a hotel from a locked test is in the training rows.
`sample/train2-sample.jsonl` has 5 of the 642 rows. One statement in it looks like this:

> Come in March instead of April and save $160 a night on the Corner King room.

## Method

| | Round 2 |
| --- | --- |
| Base weights | 4-bit NF4, frozen, bf16 compute |
| Adapter | LoRA, rank 16, on 364 modules: attention and feed-forward layers of the 52 language layers |
| Trained values | 95.8 million |
| Rows | 642, with 8,745 labeled statements; 8 more rows held out to watch the loss |
| Target | worked steps as reasoning, then the JSON answer; the loss covers only these |
| Steps | 175 steps of 4 rows: every row once and 58 rows twice |
| Learning rate | 1e-4, 5 warm-up steps, then cosine to zero |
| Time | 2 h 34 min on one DGX Spark |
| Peak GPU memory | 37.9 GiB allocated, 42.2 GiB reserved |

## Reproduce it

Run these inside `training/`. Steps 1, 3 and the tests need only Python 3.12. Steps 2 and 5 need a local model server.
Step 4 needs a GPU with about 122 GiB of shared memory; its limits are set for a DGX Spark.

**1. Multi-step rows.** The same seeds give the same bytes.

```bash
mkdir -p data
python3 multi.py train 400 3 data/train-multi12.jsonl
python3 multi.py train 500 2 data/train-multi.jsonl --repeat 3
```

**2. Single-claim rows.** The facts and labels depend only on the seed. The wording is sampled from the model, so it
will differ from ours, and a sentence that fails the check four times is dropped.

```bash
export GLIMMER_URL=http://127.0.0.1:8217 GLIMMER_API_KEY_FILE=<file with the server key>
python3 hard.py train 141 1 data/train-hard.jsonl
python3 hard.py train 170 2 data/train-hard2.jsonl
python3 build.py train 60 1 data/train-easy.jsonl
```

**3. Join them.** This writes `data/train2.jsonl` and `data/train2-eval.jsonl`.

```bash
python3 mix2.py data/train2.jsonl --dir data
```

**4. Train.** Stop the model server first. `--check` reads the rows and checks the chat template, without the GPU.

```bash
python3 -m venv venv
venv/bin/pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cu130
venv/bin/hf download unsloth/Muse-Glimmer-1.5-30B-unsloth-bnb-4bit \
  --revision 1ee83f74e681580bb37c6ceb1fc6b08369ca0a0c --local-dir model/glimmer-4bit

venv/bin/python train2.py --model model/glimmer-4bit --data data/train2.jsonl --max-tokens 6600 --check
venv/bin/python train2.py --model model/glimmer-4bit --data data/train2.jsonl --eval-data data/train2-eval.jsonl \
  --max-tokens 6600 --target-gib 34 --out round2 --deadline 06:25
```

Our run stopped at its deadline. Another deadline gives another number of steps; `--max-steps 175` fixes it.

**5. Test.** Serve the base model and the adapter from one server, so both answer on the same engine. We used vLLM with
`--enable-lora --max-lora-rank 16 --lora-modules tuned=<path to round2/final>`. Our server also needed a patched vLLM
model file for this model, which is not in this repository. Then:

```bash
./final-eval.sh results
```

`python3 evaluate.py --report <file>` prints a saved result again. `compare.py` compares two saved results.

An answer that cannot be read counts as wrong, because that is the model's own failure. A failed call to the server is
different. Its statements would be scored as "not covered", and some of those are right by chance. So `evaluate.py`
records failed calls in a `.meta.json` file beside the results, and `compare.py` refuses such results unless you add
`--allow-failed`. Results made before this record existed still work, with a note. The run log shows no failed calls in
round 2's tests.

## Results

"Fully right" means the right relation and the right record. The 95% range comes from drawing whole prompts again.
The numbers are in [`data/model-card.json`](../data/model-card.json).

| Test | Claims | Stock | Tuned | Change in points (95% range) | Wrong claims accepted |
| --- | --- | --- | --- | --- | --- |
| **Round 1, answered at once** | | | | | |
| Multi-step claims | 469 | 309 | 322 | +2.8 (−1.7 to +7.1) | 119 → 101 of 284 |
| Hard single claims | 366 | 327 | 334 | +1.9 (−1.9 to +5.8) | 20 → 10 of 195 |
| Claims from the project's test emails | 93 | 86 | 85 | −1.1 (−6.8 to +4.3) | 0 → 2 of 16 |
| **Round 1, low reasoning effort** | | | | | |
| Multi-step claims | 234 | 226 | 158 | −29.1 (−33.8 to −24.1) | 0 → 56 of 145 |
| **Round 2, low reasoning effort** | | | | | |
| Multi-step claims (locked) | 542 | 532 | 542 | +1.8 (+0.6 to +3.3) | 3 → 0 of 323 |
| Hard single claims (locked) | 360 | 357 | 358 | +0.3 (−0.6 to +1.1) | 0 → 0 of 190 |
| Claims from the project's test emails | 922 | 817 | 827 | +1.1 (−0.2 to +2.5) | 1 → 2 of 129 |

The rule was written before round 2 was trained ([`plans/round-2.md`](plans/round-2.md)). The tuned model is used only if
both parts hold:

1. A clear gain on the two locked tests together. **Met:** 889 to 900 of 902, +1.2 points (+0.3 to +2.2).
2. On the project's own claims, both of these:
   - No drop of more than 1 point. **Met:** +1.1 points (−0.2 to +2.5).
   - No more wrong claims accepted than the stock model. **Missed:** 2 against 1, of 129.

The plan also asked for the project's claims without those that only name a date. There, 862 claims went from 93.7% to
94.5%: +0.8 points (−0.6 to +2.3), with 2 wrong claims accepted against 1, of 120.

So it stays off. In the whole app, on a blind set, it made no clear difference either.

## Check the numbers yourself

[`evidence/`](evidence) holds every answer behind the round 2 and round 3 tables, claim by claim, and the loss of every run.
`python3 recount.py` works the tables out again in a second, with no GPU. A test in CI fails if a published number differs.

## How leaks are avoided

- Training and test rows use different hotel, city, area, offer and place names. The multi-step test also uses
  sentence wordings that are never trained on.
- The two locked tests were fixed before training. Their hashes are in `locked/final.sha256`.
- `mix2.py` stops if a hotel from a locked test is in the training rows.
- The project's own emails are not training data. That test had been read before, so it is a safety check, not a blind
  test. Its file is not in this folder.

The locked tests are public now and have been scored. A new claim about a model needs a new test.

## Safety on a shared machine

The DGX Spark shares one memory between the CPU and the GPU, so a job that takes too much can freeze the machine.
`train2.py` therefore:

- refuses to start below 100 GiB of free memory, or beside another GPU job;
- caps its own GPU memory at 48 GiB, and first tests that the cap works;
- ends itself if free memory falls below 55 GiB or the GPU reaches 86 °C, and pauses from 80 °C down to 70 °C;
- does not retry after running out of memory;
- stops at the deadline, or when a file named `STOP` appears here or in the output folder, and saves the adapter.

`guard.sh "<stop command>"` is a second, separate watchdog for training and serving. Run one GPU job at a time.

## Limits

- There was little room to improve: the stock model already got 889 of 902 locked claims right.
- Training and test questions come from the same programs. The names are new, and in the multi-step test the wordings,
  but the kinds of question mostly are not.
- It is one training run. The ranges cover which questions were asked, not how a second run might turn out.
- The adapter was trained on NF4 weights and served on another 4-bit version of the same model (NVFP4).
- It does claim matching only. It does not read or judge whole emails.

## Tests

```bash
python3 -m unittest discover -s tests
```

They take a few seconds and need no GPU, model or packages. They work out the labels a second time from the record text,
check for leaks and hashes, and test the scoring.

## Round 3: small models

**Question:** can a small tuned model match claims to records as well as the stock 30B model?

The candidates are Qwen3 4B, 1.7B and 0.6B (Apache 2.0). They learn from the same 642 rows as round 2 and answer the same locked tests.

The bar was written before training ([`plans/round-3.md`](plans/round-3.md)). A small model "matches" the 30B model if, on the
two locked tests together, the 95% range of its score minus the stock 30B score stays above −2 points. Whatever comes
out, the app's default does not change.

| | Round 3 |
| --- | --- |
| Base weights | full precision (bf16), frozen; round 2 used 4-bit |
| Adapter | LoRA, rank 16, on the attention and feed-forward layers |
| Rows and target | as in round 2: worked steps where the model thinks, then the JSON answer |
| Steps | 4 rows a step, one pass (160 steps planned) |
| Learning rate | 2e-4, 5 warm-up steps, then cosine to zero |
| GPU memory cap | 40 GiB, with the same safety code as `train2.py` |
| Long rows | some layers are computed again in the backward pass, to stay inside the memory budget |

Results on the two locked tests together, 902 claims. "Stock" is the better of two ways to ask the untrained model: with
and without thinking.

| Model | Stock | Tuned | Tuned minus stock 30B, 95% range | Matches the 30B? | Wrong claims accepted, tuned | Seconds per prompt |
| --- | --- | --- | --- | --- | --- | --- |
| Muse Glimmer 1.5 30B (reference) | 889 | – | – | – | stock: 3 of 513 | 2.4 |
| Qwen3 4B | 542 | 829 | −8.6 to −4.7 | no | 31 of 513 (stock: 130) | 5.0 |
| Qwen3 1.7B | 330 | 746 | −18.7 to −13.1 | no | 69 of 513 (stock: 140) | 2.7 |
| Qwen3 0.6B | 151 | 687 | −25.5 to −19.4 | no | 70 of 513 (stock: 235) | 1.6 |

**Training helped every size a lot, and none matches the 30B.** The gains are +59.4, +46.1 and +31.8 points for 0.6B, 1.7B and
4B. The smaller the model, the more it gained and the lower it ended. The 4B was also slower than the 30B on this server (5.0 s
against 2.4 s a prompt): it ran at full precision, while the 30B is a 4-bit model with speculative decoding.

How to run it, and the results on the project's own claims, are in [`small/README.md`](small/README.md).

## Round 4a: realistic rows

The same 4B, trained on catalogs and questions written the way the app writes them ([plan and result](plans/round-4a.md), code in
`round4/`). On the project's own claims it went from 669 to 808 right of 922, and on a new locked test from 522 to 582 of 625. It
also accepts more wrong claims (40 of 129 on the project's claims, before 13; the stock 30B accepts 1) and lost ground on round 3's tests
(829 to 731 of 902). It missed the bar set beforehand, and the app doesn't use it.

## Round 4b: fewer wrong claims accepted

Three ways to bring the wrong approvals down ([plan and result](plans/round-4b.md)). On a new locked test of 995 claims:

| Qwen3 4B | Fully right | Wrong claims accepted, of 477 |
| --- | --- | --- |
| Untrained | 471 (47.3%) | 370 |
| Round 3 | 854 (85.8%) | 15 |
| Round 4b | **933 (93.8%)** | 22, or 12 when unsure approvals go to a person |
| Round 4b, second seed | 920 (92.5%) | 46, or 13 |
| Round 4b after DPO | 870 (87.4%) | 47, or 11 |

It missed the bar set beforehand, which asked for no more wrong approvals than round 3. The accuracy held with a second seed, the wrong
approvals did not. Sending approvals the model is unsure of to a person helped most, at the price of doubting 93 of 518 true claims
instead of 34. DPO on its own wrong steps made the model worse. `python3 round4/report.py` recounts all of it.

## What comes next

The tuned 4B dropped from 92% on the locked tests to 73% on the project's own claims. Its training catalogs had at most 62 records;
the app's have 279. [`plans/round-4.md`](plans/round-4.md) proposes the fix: rows of real length, ablations, three seeds, and passing
unsure claims to the 30B. Rounds 4a and 4b did parts of it; the bar for the app, with sealed emails, has not been tried.
