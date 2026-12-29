# The second reader

ClaimCheck's rules decide every claim. With a local model connected, that model also reads the whole email once per check
and points at statements that look wrong to it. A rule looks at one claim at a time; a reader can notice that two parts of
an email don't fit together.

The model is **Muse Glimmer 1.5 30B as published, with no extra training**. A fine-tuned copy exists for a different job,
[source linking](#the-fine-tuned-linking-model).

## The trust rule

**The model can add scrutiny. It can't remove any.**

- It never sets, changes or clears a verdict. A claim that failed the rules still fails when the model says nothing.
- If it points at something the rules already flagged, the claim card says the second reader agrees.
- If it points at something the rules passed or never examined, that becomes a **question**. The rules' verdict stays on
  screen, and approval waits until a person fixes the text, dismisses the question with a reason, or overrides it with a
  justification. A quote that covers a flagged claim and a passed one does both.
- Checking the same text again never drops a question, even if the model says nothing this time, the server is down or the
  check runs without AI. The new check takes it over, and says where it comes from.
- A dismissal holds for the exact text it was given for, and lapses when a record it cites changes. After any edit the
  question is open again, with the earlier reason filled in to confirm or change.
- Someone co-signing an override sees the questions nobody answered.
- A report counts only if its quote is really in the email. The screen shows the email's words, a problem from a fixed
  list, and the registry record, never prose the model wrote. Reports that fail this are counted as unusable, not hidden.
- Answers are stored with the check and replayed at approval, so the model isn't asked twice. Questions, reasons and who
  gave them go into the audit record.

If the server is down, slow or returns nonsense, the check finishes with the rules and any questions already open for that
text, and the screen says so. The stored check records that the second reader didn't run, so the review queue, the approval step,
a co-signer and the audit record say it too. Approval isn't blocked by it. With no model at all, ClaimCheck works as it did before. The rules live in
[`lib/second-reader/notes.ts`](../lib/second-reader/notes.ts) and [`carry.ts`](../lib/second-reader/carry.ts), and are
tested in `tests/second-reader/trust.test.ts`.

## Turning it on

1. Serve the model with any OpenAI-compatible [vLLM](https://docs.vllm.ai) server and a context of 32,768 tokens. The
   default address is `http://127.0.0.1:8217/v1` and the default model name is `muse-glimmer-1.5-30b-nvfp4`.
2. In `.env.local`:

   ```bash
   CLAIMCHECK_LLM=vllm
   CLAIMCHECK_VLLM_API_KEY_FILE=~/path/to/key   # only if the server asks for a key
   ```
3. Restart the app and check an email on **Review**.

To see the screens without a GPU, run the stand-in server, which holds no model and answers with fixed opinions:
`npx tsx e2e/fake-vllm.ts`. The phrases it questions are listed at the top of that file.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `CLAIMCHECK_LLM` | unset | `vllm` uses this server for every AI step, the second reader included |
| `CLAIMCHECK_VLLM_URL` | `http://127.0.0.1:8217/v1` | The server, with its `/v1` path |
| `CLAIMCHECK_VLLM_MODEL` | `muse-glimmer-1.5-30b-nvfp4` | The model's name on that server |
| `CLAIMCHECK_VLLM_API_KEY` | unset | That server's key. It is never logged, and never sent to another host name or port |
| `CLAIMCHECK_VLLM_API_KEY_FILE` | unset | Or a file holding it |
| `CLAIMCHECK_VLLM_TIMEOUT_MS` | `180000` | Time allowed per call |
| `CLAIMCHECK_SECOND_READER` | on with `vllm` | `off` keeps the other AI steps and drops the second reader |
| `CLAIMCHECK_SECOND_READER_EFFORT` | `medium` | How long it reasons: `low`, `medium` or `high`. See [Limits](#limits) for what is known about the choice |
| `CLAIMCHECK_LINK_MODEL` | unset | The fine-tuned linking model's name, for example `tuned` |
| `CLAIMCHECK_LINK_URL` | `CLAIMCHECK_VLLM_URL` | Its server, if it is a different one |
| `CLAIMCHECK_LINK_API_KEY` | unset | That server's own key; without one, a different server gets no key |
| `CLAIMCHECK_LINK_API_KEY_FILE` | unset | Or a file holding it |
| `CLAIMCHECK_LINK` | on | `off` turns source linking off, with any model |

## The fine-tuned linking model

Source linking looks for the record behind a claim that matched none. The model proposes a record and the rules in
[`lib/link/decide.ts`](../lib/link/decide.ts) decide whether it counts. Setting `CLAIMCHECK_LINK_MODEL` sends that one step
to a fine-tuned model, with the prompt it was trained on. It is **off by default**. No other step ever uses it.

How it was trained, and whether it helped, is on the `/model` page. The numbers are in
[`data/model-card.json`](../data/model-card.json); the page works out every percentage and conclusion from them, and
`tests/pages/model-card.test.ts` rejects a card that doesn't add up.

## Measuring it

```bash
npm run eval:modes -- --set holdout-p --passes --reader                 # a set in this repo
npm run eval:modes -- --corpus-dir /path/to/folder --passes --reader    # a folder laid out the same way, anywhere
```

This scores the same emails with rules only, stock linking and fine-tuned linking, each with and without the second
reader; `--mode none,stock` leaves the fine-tuned model out. `--passes` runs the app's other AI steps first, which is how the app itself runs; without it, linking sees only the
claims the rules found.

- The terminal shows **totals only**: mistakes caught, expected verdicts, expected reasons and false alarms, with 95%
  ranges. Verdict and reason are counted apart. Results per email go to files in `.runtime-eval/`.
- Model answers are kept in `.runtime-eval-cache/`, so `--replay` repeats a finished run with no server.
- Name each adapter with `--tuned-tag round-2`. Two adapters served under one name would otherwise share answers.
- If a call failed, the run says `NOT COMPLETE` and which step it was. The same command then asks only for what is missing.
- Errors name a file and a field, never its text. Anything unexpected is written to `error.txt` beside the results.

A question counts exactly as a rule's flag does: touching a planted mistake is a catch, touching a true claim is a false
alarm, and one that touches both is both. The output also says how many catches named a problem type that fits the mistake,
and how many false alarms came from a question that also caught one.

## Limits

- On blind set S (30 sealed emails, run once on Dec 24, 2026, `medium` effort) the app caught 95 of 95 planted mistakes with
  the reader and 88 without it; false alarms were 81 and 79 of 481. The rules alone caught 71, with 50 false alarms. Most of
  the extra false alarms come from the other AI steps, not from the reader. The set was written by an AI model
  (Claude Opus 5.6) that also helped build the app, no person has reviewed it, and it has no case of an out-of-date record.
- On development sets P and Q the app caught 100 of 100 with the reader and stock linking, with 63 false alarms in 592. Those
  sets had been read while building. Two extraction answers of set P were unusable and were scored as missing.
- **Without the other AI steps there are fewer false alarms, and a little is lost.** On blind set T (20 sealed emails, run once
  on Dec 26, 2026) the rules and the reader alone caught 63 of 64 planted mistakes with 43 false alarms in 330; the app's default,
  with every AI step, caught 64 with 61. The expected verdict matched on 44 against 51, because a question names a problem but
  gives no verdict. That missed the pass mark written beforehand, so the default is unchanged
  ([`DECISIONS.md`](DECISIONS.md)). On P and Q both caught 100 of 100, with 55 and 63 false alarms in 592. Set T was
  also written by Claude Opus 5.6, and no person has reviewed it.
- The default of `medium` rests on an experiment outside the app: on 36 development emails (sets P and Q), the model alone
  caught 98 of 100 planted mistakes at `low` and 99 at `medium`. That is one mistake apart, well within noise, and those
  sets had been read while building.
- It can be wrong, and each wrong question costs a person time.
- After an edit made while the server is down, nothing is asked: questions about the earlier text stay with that text.
- It runs when a person checks an email. Monitoring of approved emails and the pre-send API don't ask it again.
- A question can't be sent to a record owner as a ticket.
- It needs the `vllm` provider. With Ollama or Anthropic it stays off.
