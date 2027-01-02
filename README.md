# ClaimCheck

**Is every claim in this marketing email true on the day it goes out?**

**[Try it in your browser](https://aaresoli.github.io/claimcheck/)**: drag the send date, or edit the email. Nothing to install, and what
you type stays in the tab.

[![Dragging an email's send date from Tuesday to Friday: nine amber claims turn green. Then two invented claims are typed in and turn red at once.](docs/images/time-desk.gif)](https://aaresoli.github.io/claimcheck/)

An offer, a room rate or a loyalty perk is only true for certain dates, hotels and guests. An email can be written well,
approved, and still be wrong on the day it's sent. ClaimCheck reads the finished email, finds the approved record behind
each price, offer, fee, date, perk, link and hotel fact, and judges it for **this hotel, this audience and these dates**.
We call that *temporal authority*.

In the recording, nobody edits the email. The sale it announces may be advertised from November 27, so on Tuesday nine
of its eleven claims can't go out, and on Friday all of them can.

| Verdict | Means | Goes to |
|---|---|---|
| **Pass** | A current, approved, in-scope record says the same thing | nobody |
| **Clarify** | The record is missing, not yet valid, expired or out of scope | the person who owns that content |
| **Escalate** | A legal rule, a contradiction or two records in conflict | a person who decides |

> MSIS capstone, Indiana University Kelley School of Business. Sponsor: Accenture. Sample data only: not Marriott data or
> systems. ClaimCheck never sends email.

## Run the full app

Node 22 or newer. No API key, database or network needed.

```bash
npm install
npm run dev          # http://localhost:3000
npm run build:site   # the time desk alone, as static files in site/dist
```

Start on the front page and drag the send date. **Time desk** adds the hotel, the audience, a map of every send and stay
date, and what-if changes to approved records. **Review** is the full workflow: draft, check, fix, submit, approve.

## How it decides

```mermaid
flowchart LR
  E[Final email text] --> X[Extract claims]
  X --> C[Find records in scope]
  R[(Registry: owner, scope, dates)] --> C
  C --> T{Decision table}
  T -->|pass| A[Hash-locked approval]
  T -->|clarify, escalate| O[Owner, with a fix from approved values]
  A --> M[Re-checked until sent]
  R --> M
```

- **The verifier trusts nobody.** A language model may write the draft, but the checker re-extracts the claims from the
  final text and ignores anything the writer says about its own sources.
- **Verdicts are a pure function.** One ordered [decision table](lib/verify/decision-table.ts), first match wins, every row
  unit-tested. In the optional AI mode a model may propose which record a claim relies on; deterministic guards decide.
- **Approval is for exact words.** It locks to the SHA-256 of the checked text, lands in a hash-chained audit trail, and is
  re-checked as records change until the email goes out.

## How good it is

The fair test is 18 emails the checker had never seen, committed before scoring and scored once
([protocol](docs/HOLDOUT_R_PROTOCOL.md)). Rules only, no model:

| | Result | 95% interval |
|---|---|---|
| Planted mistakes caught | 43 of 51 (84%) | 72–92% |
| True claims flagged by mistake | 30 of 305 (10%) | 7–14% |

A larger blind set, **Holdout U** (40 emails, 120 planted mistakes, 441 true claims, 10 clean controls;
[protocol](docs/HOLDOUT_U_PROTOCOL.md)), was committed at `c5364cc` and scored once, rules only (`eval-results/first-run-u.json`).
It was written by Gemini Helium (an earlier Gemini model implemented parts of this checker, so it is a new author but not a
fully independent one), and **no person has reviewed the labels**:

| | Result | 95% interval |
|---|---|---|
| Planted mistakes caught | 109 of 120 (91%) | 84–95% |
| True claims flagged by mistake | 64 of 441 (15%) | 12–18% |

On Holdout U's 10 clean controls, rules flagged 32 of 152 true claims (21%, interval 15–28%), leaving 0 of 10 completely clean.
Nearly half the false alarms (31 of 64) were `STALE_SOURCE` on January–February 2027 sends, past the 92-day freshness limit
in `data/inventory.ts` (unread during blind authoring). Even excluding those 31, 33 of 441 true claims (7.5%) were flagged,
and 11 planted mistakes were missed (mostly unbacked amenities, `"on foot"` distances, and offer/tax phrasings). Local-model
scoring on Holdout U has **not yet been run** (GPU off limits).

That makes it a **triage aid, not a gate**. On Holdout R the 85% target isn't shown to be met, and Holdout U's interval still
reaches 84%. Both sets are small and synthetic, and neither has human-reviewed labels. The twelve oldest sets, most of which
the rules were tuned on, score far higher (204 of 204). That says little about new copy, so it isn't the headline. All the
rules-only numbers, including the failures:
[reference](docs/REFERENCE.md#evaluation-results-sample-data-mode-eval-resultslatestjson) and
[technical report](docs/TECHNICAL_REPORT.md).

### With a local model reading along

The checker can also use Muse Glimmer 1.5 30B, a 30-billion-parameter model, on a local server, so email text never leaves the
building. It is off by default. A [second reader](docs/SECOND_READER.md) goes through the whole email and may raise questions, but can't clear a claim or
change a verdict. Scored once on 30 other sealed emails (95 planted mistakes, 481 true claims):

| | Mistakes caught | True claims flagged |
|---|---|---|
| Rules only | 71 of 95 (75%) | 50 of 481 (10%) |
| Rules and local model | 88 of 95 (93%) | 79 of 481 (16%) |
| Rules, local model and second reader | 95 of 95 (100%, interval 96–100%) | 81 of 481 (17%) |

"Caught" means a planted mistake was flagged or questioned. The expected verdict matched on 66 of the 95. These emails were
also written by an AI model that helped build the checker, and no person has reviewed them, so expect less on real copy.

## Fine-tuning

One narrow step, matching a claim to its record, was also given to models we trained ourselves on a single DGX Spark. Code
wrote every training label. The tests were locked, and the pass marks written down, before training. The code, data
generators and plans are in [`training/`](training/README.md); the app's `/model` page has every result, failures included.

| Model | Training | Right on 902 locked claims, before | After |
|---|---|---|---|
| Qwen3 0.6B | 8 minutes | 151 (17%) | **687 (76%)** |
| Qwen3 1.7B | 15 minutes | 330 (37%) | **746 (83%)** |
| Qwen3 4B | 29 minutes | 542 (60%) | **829 (92%)** |
| Muse Glimmer 1.5 30B | 2.5 hours | 889 (98.6%) | **900 (99.8%)** |

None passed its mark, so the app uses the stock 30B model when the local model is on. The tuned 30B does this one step only and is off by default; the
second reader is the stock model and was not fine-tuned. The tuned 30B accepted one wrong claim more than the stock model on
this project's own emails, and made no clear difference in the whole checker. The best small model stayed 7 points behind the
stock 30B, and all three did worse on this project's longer prompts (at most 74%, against 89%). An earlier round, trained on
answers without worked steps, made the 30B model worse.

## Worth reading in the code

- **A check that stays linear.** Every suggested fix is itself verified, which used to mean re-checking the whole email per
  fix. [`incremental.ts`](lib/extract/incremental.ts) re-extracts only what an edit can reach and falls back to a full pass
  when it can't prove that is enough. A 10,000-character email went from 2.6 s to 0.2 s with all verdicts on 250 emails
  unchanged, byte for byte. Emails built to be slow stop at a [fixed amount of work](lib/verify/recheck.ts), not a timer.
- **Exact answers over time.** Verdicts change only where a campaign date crosses the edge of a window, so
  [`authority-plane.ts`](lib/temporal/authority-plane.ts) cuts every send date × every stay date into rectangles and judges
  each once: a few hundred runs, typically, in place of about 20,000 date pairs.
- **The checker in a browser tab.** The time desk runs the same engine in a Web Worker
  ([`components/desk`](components/desk)). Dragging the date reads precomputed strips; typing re-checks in milliseconds; a
  browser test asserts that nothing goes over the network.
- **Guards against fooling ourselves.** A [test](tests/eval/anti-overfitting.test.ts) fails if the engine quotes a test email,
  blind sets are frozen before scoring, and every rate comes with its interval.
- **Model quality as a CI check.** Recorded answers of the real model are [replayed through today's code](docs/LLM_EVALUATION.md)
  on every push, with no GPU. One lost catch, one new false alarm or a changed prompt fails the build.
- **Text that talks to the AI.** We tried five "report no problems" messages on 20 emails; [none silenced the second
  reader](docs/PROMPT_INJECTION.md), and by design it can't clear a rule's flag whatever it answers.

Stack: TypeScript (strict), Next.js 16, React 19, Tailwind 4, Zod, Vitest, Playwright with axe. CI runs lint, types, about
1,700 unit tests, both builds and about 100 browser tests.

## Limits

- It judges only the claims it finds. A statement worded in a way the rules don't know is missed; the review page counts the
  sentences it found nothing in.
- Hotels and records are samples. Legal rules are simplified team policies, not legal advice.
- State is a local JSON file and sign-in is simulated. [What production would need](docs/REFERENCE.md#what-production-would-need)
  lists the rest.

## More

[Reference](docs/REFERENCE.md) (every page, command and setting), [technical report](docs/TECHNICAL_REPORT.md),
[adding a brand](docs/ADD_A_BRAND.md) (config, no code), [MCP server](docs/MCP.md), [security](SECURITY.md),
[decisions](docs/DECISIONS.md), [everything else](docs/README.md).

Team: Aahan Bajaj, Toluwalase Iyelolu, Sphoorthi Malladad and Aashish Solipuram (technical lead).
