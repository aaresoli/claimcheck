# Round 3: small models

Can a small tuned model match claims to records as well as the stock 30B model? The question, the bar and the method are
in [the main training README](../README.md#round-3-small-models). The plan was written before training:
[`plans/round-3.md`](../plans/round-3.md).

| File | What it does |
| --- | --- |
| `train.py` | Trains one Qwen3 model. The safety code, the worked steps and the answers come from `../train2.py`. |
| `serve.sh` | Serves the untrained and the tuned model from one vLLM server, in Docker. |
| `evaluate.py` | Asks the served model the questions and scores the answers like the 30B runs. |
| `serve-many.sh` | Round 4b: one server with several adapters, to compare them without a restart. |
| `cutoff.py` | Round 4b: picks a confidence cut-off on used-up tests and applies it to others. |
| `eval-all.sh` | Runs all tests for one model: serve, ask, stop. |
| `card_entry.py` | Turns the result files into one entry for `data/small-models.json`. |

## Run it

Run these inside `training/`, one GPU job at a time. First make `data/train2.jsonl` and install the packages (steps 1 to 4
of [the main README](../README.md#reproduce-it)). `serve.sh` needs Docker and the vLLM image already on the machine.

**1. Get the model.**

```bash
venv/bin/hf download Qwen/Qwen3-4B --revision 1cfa9a7208912126459214e8b04321603b3df60c --local-dir model/Qwen3-4B
```

| Model | Revision |
| --- | --- |
| `Qwen/Qwen3-4B` | `1cfa9a7208912126459214e8b04321603b3df60c` |
| `Qwen/Qwen3-1.7B` | `70d244cc86ccca08cf5af4e1e306ecf908b1ad5e` |
| `Qwen/Qwen3-0.6B` | `c1899de289a04d12100db370d81485cdf75e47ca` |

**2. Train.** `--check` only reads the rows and shows one, without the GPU.

```bash
venv/bin/python small/train.py --model model/Qwen3-4B --data data/train2.jsonl --check
venv/bin/python small/train.py --model model/Qwen3-4B --data data/train2.jsonl --eval-data data/train2-eval.jsonl \
  --out small/runs/4b --epochs 1 --deadline 13:10
```

The adapter goes to `small/runs/4b/final`. Training stops at the deadline, which must be later the same day, and saves
what it has. Unlike `train2.py`, it saves no checkpoints on the way and does not look for a `STOP` file.

**3. Test.** Pick any key; the server that this starts will ask for it.

```bash
export GLIMMER_API_KEY=<any key>
small/eval-all.sh 4b model/Qwen3-4B small/runs/4b/final
```

The untrained model is asked twice, with thinking and without, at its publisher's sampling settings. The tuned model answers
at temperature 0. An answer that is cut off or cannot be read counts as "not covered" for every statement in the prompt.

**4. Make the entry for the model page.** `results/` holds the stock 30B results from `../final-eval.sh`.

```bash
python3 small/card_entry.py 4b "Qwen3 4B" 4 --minutes <training time> --reference results
```

## Results

The locked tests are in [the main README](../README.md#round-3-small-models). This is the harder check: 922 claims from the
project's own development emails, with longer prompts. These emails had been read before, and their file is not in this
repository. The untrained small models answer them without thinking.

| Model | Stock | Tuned | Tuned minus stock 30B, 95% range | Wrong claims accepted, stock | Wrong claims accepted, tuned |
| --- | --- | --- | --- | --- | --- |
| Muse Glimmer 1.5 30B (reference) | 817 | – | – | 1 of 129 | – |
| Qwen3 4B | 766 | 669 | −20.3 to −11.6 | 108 of 129 | 13 of 129 |
| Qwen3 1.7B | 779 | 679 | −19.7 to −10.4 | 127 of 129 | 26 of 129 |
| Qwen3 0.6B | 81 | 499 | −38.8 to −30.3 | 16 of 129 | 15 of 129 |

Read the wrong claims accepted before the totals. Most claims here are true, so an untrained model that says "same" to nearly
everything looks accurate: the untrained 1.7B got 779 right and accepted 127 of 129 wrong claims. Training stopped most of that,
but the tuned models then doubt many true claims. The untrained 0.6B mostly gave answers that could not be read (108 of 134).
The training prompts are shorter and simpler than these, which is the likely reason and the first thing to change next.

| Model | Training steps | Training time | Peak GPU memory |
| --- | --- | --- | --- |
| Qwen3 4B | 146 | 29 min | 33.5 GiB |
| Qwen3 1.7B | 160 | 15 min | 25.0 GiB |
| Qwen3 0.6B | 160 | 8 min | 19.7 GiB |

## Limits

- The locked tests come from the same programs as the training rows, so they suit a model trained on those rows.
- Each model is trained once. The ranges cover which questions were asked, not how a second run might turn out.
- Picking the best size on the same tests that judge it flatters it a little.
- Only this one step is tested. The app does not use a small model.
