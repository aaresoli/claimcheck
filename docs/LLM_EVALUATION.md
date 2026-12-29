# How the model's part is measured

ClaimCheck's rules decide every claim. A local model can add claims, find the record behind a claim, and ask questions about
the whole email. This page explains how we know whether that helps, and how a change that makes it worse is stopped.

Related: [the second reader](SECOND_READER.md) and [prompt injection](PROMPT_INJECTION.md).

## Two kinds of test set

| | Development sets | Blind sets |
|---|---|---|
| Which | Holdout P and Q (18 emails each) | Holdout R, set S and set T |
| May we read the emails and the mistakes in them? | Yes | No |
| How often scored | As often as we like | Once, after the version to be scored is fixed |
| What a score tells us | Whether a change helped or broke something | How the checker does on emails it wasn't built on |

A development score is always flattering, because the code was changed with those emails in view. Only a blind score is
quoted as a result, and once a blind set has been scored it can't be used as blind evidence again.

On blind set S (30 emails, 95 planted mistakes, 481 true claims) the rules alone caught 71 mistakes with 50 false alarms. With
the model and the second reader it was 95 with 81. The limits of that set are in [SECOND_READER.md](SECOND_READER.md#limits).

## How a score is made

`npm run eval:modes` scores the same emails several ways with one scorer: rules only, with the model, and with the second
reader. [Its options](SECOND_READER.md#measuring-it) are in the second reader's page.

- **Four counts.** Planted mistakes caught, expected verdicts, expected reasons, and true claims flagged by mistake. They are
  counted apart, because a mistake can be caught for the wrong reason.
- **Totals only.** The terminal never shows an email or a result for one email, so a blind set can be scored without being read.
- **Ranges.** Every rate has a 95% range. Two versions are compared on the same emails, by resampling whole emails 10,000
  times (a paired range). If that range includes 0, the set doesn't show a difference, and we say so.
- **Missing answers are said.** If a model call failed, the run is marked `NOT COMPLETE`.

## Regression gate

The model needs a GPU and CI has none. So the model's real answers for sets P and Q are recorded in
[`eval-results/llm-replay`](../eval-results/llm-replay), and every test run replays them through today's code: building the
request, reading the answer, the guards, the verdicts and the scoring. Nothing goes over the network.

```bash
npm run eval:replay
```

It is part of `npm test`, and a CI step of its own called "LLM regression gate". It fails when:

- fewer mistakes are caught, or fewer expected verdicts or reasons are given, than in `baseline.json`;
- there are more false alarms, or more recorded answers the app can't use;
- a mistake the baseline caught is no longer caught, or a true claim is flagged that wasn't before. The baseline lists both by
  name, so a change that loses one catch and gains another fails although the totals are the same, and the message says which;
- the app sends a request with no recorded answer. A recording belongs to one exact request, so any change to a prompt, the
  model name, the reasoning effort or a limit ends here. The message names the step and what changed.

A better score passes and prints how to keep it.

| What happened | What to do |
|---|---|
| Scores got better | `npm run eval:record`, then commit the folder. No server needed |
| A request has no recorded answer | Start the model server, then `npm run eval:record -- --ask-server`. It asks only for what is missing |
| Something got worse on purpose | `npm run eval:record -- --accept-worse`. It prints what was lost and what was gained; say why in the commit |

`eval:record` writes nothing while an answer is missing, or when `baseline.json` is missing or can't be read: without it, worse
scores would go unnoticed. The very first recording needs `--first-recording`. The names in the baseline are those of sets P
and Q, never of a blind set. The recorder takes each answer by its request, for P and Q only, so answers to
blind emails can't end up in the recording. Each file names the model, the date, and for every step the reasoning effort and a
fingerprint of its system prompt.

Two of set P's recorded extraction answers had the wrong shape when they were recorded. They are kept as they are, and
`baseline.json` counts them under `unusableAnswers`.

## What the gate does not cover

- **Whether the model is good on new emails.** P and Q have been read. That takes a new blind set.
- **Whether a new prompt is better.** The gate only says that it needs new recordings. The scores after recording say the rest.
- **The model itself.** Other weights served under the same name, or another server version, look the same to a replay.
- **Rule changes that alter what the model is asked.** Linking is asked about the claims the rules couldn't settle. If a
  change to the rules alters that list, the request is new and the gate asks for a recording, though no prompt changed.
- **The fine-tuned linking model**, which is off by default, and the Ollama and Anthropic providers.
- **Speed, timeouts and a server that is down.** Unit tests cover how the app behaves then.
