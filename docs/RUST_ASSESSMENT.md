# Should ClaimCheck be ported to Rust?

**No. Migrate nothing to Rust now: not the app, not the checker, and not a WebAssembly core.** The checker is already fast
for the emails it sees, and the model takes nearly all of the wait when it is on. A prototype got a threefold speedup in
TypeScript with every verdict unchanged. The time is better spent on two slow-input bugs found on the way, and then on the
AI work.

**Update, the same day:** the TypeScript speedup, the slow-input fixes and the bundled MCP server recommended below are done;
the results are under [What was done](#what-was-done). The rest of this page describes the code before that work.

Assessed on December 24, 2026, at commit 06d28c1. No Rust was written or built, so any Rust speed here is an outside figure
or a guess, and says so.

## Where the time goes

| What | Time today | With the TypeScript prototype |
|---|---|---|
| Rules check, demo email (average of 19) | 10 ms | 3.2 ms |
| Rules check, 10,000 characters, 186 claims | 550–600 ms | 160–175 ms |
| Time desk, map of all send and stay dates (319 judgements) | 65 ms, in a background worker | 42 ms |
| Every verdict on 250 emails | – | identical, byte for byte |
| One local-model call | about 3.6 s (median; estimated from answer-file times) | |
| Whole check with the local model, one live run on December 8 | 19 s | |

- **With the model on, a faster core removes well under 1% of the wait** for a typical email. Three 10 ms passes in a 19 s
  check is 0.2%.
- **Without the model**, a demo email takes about 10 ms, already too short to notice.
- **Long emails are slow because of the method, not the language.** At 10,000 characters, finding the claims takes 22 ms and
  judging them 5 ms. Nearly all the rest proves each suggested fix by checking the edited email again.
- **Regex matching is only 22–24% of the check**, and no single function is more than about 11%. There is no small hot spot to
  move to Rust.
- **Re-checking approved emails** costs one check each, so 1,000 emails take about 10 s on one thread. Three threads ran 2.9
  times faster.
- **Memory** is no constraint: 26 MB of live data after checking the whole corpus, in a process of about 320 MB.

## What Rust would buy

| Benefit | Does this project need it today? |
|---|---|
| Speed | No. See above. Outside evidence is also against WebAssembly for this work: a maintainer's [own benchmark](https://github.com/2fd/rregex) of Rust's regex engine in WebAssembly loses most cases to the browser's `RegExp`, and OpenUI made its parser [2.2–4.6 times faster per call](https://www.openui.com/blog/rust-wasm-parser) by moving it from Rust back to TypeScript |
| Smaller download | No, and probably no gain. The worker is 207 KB gzipped, and over half of its minified code is Zod, which can be removed in TypeScript. Rust's regex engine alone was [257–675 KB](https://zenn.dev/mizchi/scraps/413cd989324fc7) of WebAssembly before compression (2022) |
| Cold start | Slightly. A new process needs about 0.24 s to finish its first check. The MCP server took 0.81 s, and 0.34 s when bundled with esbuild |
| No runaway regexes | **Partly, and this is the best argument.** Two real cases exist (below). Rust's standard engine would have prevented the worst one, but it can't run the 61 patterns that look ahead or behind, and the libraries that can also backtrack |
| Stricter types | No. TypeScript is already strict, and the decision table is tested row by row |
| One binary, edge or embedded use | No such user today. This would be the best future reason |

## What it would cost

| Option | Working days with AI tools | Without | What it brings |
|---|---|---|---|
| Full port of app and engine | 70–120 | 240–380 | Nothing a user would notice |
| Whole engine as a Rust core, WebAssembly and Node | 25–45 | 90–150 | Faster long emails; two languages to maintain |
| One small module with a comparison test | 2–5 | 6–14 | A Rust sample; no gain for users |
| **The TypeScript prototype, reviewed and merged** | **about 1** | – | **3 times faster checks** |

The effort figures are guesses. They rest on 57 engine files with 16,100 lines (3,900 of them data), a frozen engine, basic
Rust knowledge, and over a third of the time going to differences between the two versions. The main reasons they are high:

- **The verifier can't move alone.** Proving fixes uses nearly all of the extraction code (about 4,400 lines). The smallest unit
  that does real work, the date map, needs about 3,700 lines.
- **Text rules differ silently.** `\b`, `\w` and `\d` cover ASCII in JavaScript and all of Unicode in Rust. JavaScript counts
  positions in UTF-16 and Rust in bytes, which would misplace 344 of 1,316 claims (26%) in the sample checked. Those positions
  feed claim ids and approval fingerprints.
- **About 25 of the 505 patterns are hard to carry over**, mostly those that look behind by a variable length.
- **The 250 emails can't prove two engines equal.** They reach 70–77% of the branches in extraction and verification, and
  hold almost no unusual characters. Random-text comparison would be needed too.
- **The blind results can't be earned twice.** Each sealed set was scored once. One changed claim would mean the published
  figures no longer describe the code.
- **The engine is still moving:** 71 commits on 20 days since October 13. 56 of 159 test files call its internals directly.
- **Setup grows.** The production security policy blocks WebAssembly until `'wasm-unsafe-eval'` is added, the static site also
  forbids fetching the file, and CI and Docker need a second toolchain.

A spike would not change the answer, because even an infinitely fast core would go unnoticed. If the question returns, the
useful spike is a day or two: `findPhrase` and the 25 hard patterns in Rust, timed in WebAssembly against the TypeScript
prototype.

## What was done

The first three were recommended here instead of a port, and were finished on December 24, 2026.

1. **The slow inputs are fixed.** All of them were within the size limits of the app or its API:

   | Input | Before | After | What changed |
   |---|---|---|---|
   | Repeated `<a `, 64,000 characters | 4.7 s | 0.02 s | `lib/extract/html-tokens.ts` reads HTML in one pass and gives the same pieces as the old pattern |
   | Unclosed HTML tag with quoted attributes | 0.25 s at 22 attributes, doubling with each | under 0.01 s at 10,000 | same |
   | A price, then 2,000 spaces | 6.4 s | under 0.01 s | a run of white space is read as at most 32 characters |
   | `$1 ` 400 times, no sentence breaks | 14 s | 0.7 s | facts about a sentence are read once, not once per price |
   | `$1 ` to the 20,000-character limit | hours (estimate) | 14 s | the work spent proving suggested fixes has a fixed limit |

   Past that limit a claim keeps its verdict but gets "needs a manual rewrite" in place of a suggested fix. A normal email of
   20,000 characters uses about a quarter of it. The Review page now has the API's length limit, and says so when an email is
   longer.
2. **The TypeScript speedup is in.** On a busy machine, run in turn with the old code: a demo email went from 6.7 to 2.2 ms,
   10,000 characters from 384 to 128 ms, and the date map from 50 to 33 ms (fastest runs). Every verdict on 250 emails is identical, byte
   for byte. Its caches assume a campaign or registry object never changes after first use, which holds in this code.
3. **The MCP server can be one file.** `npm run build:mcp` writes it, and it answers its first message in 0.11 s against 0.50 s.
4. **The rest goes into the AI side.** That is where the resume value is.

## Resume value

In 309 applied and AI engineer postings counted on December 24, 2026, 4% mention Rust, 63% Python and 71% evaluation. For
inference and GPU roles Rust rises to 25%. The sample leans toward AI and large tech firms, and a mention is not a requirement.

- **A full port** invites "what got faster for the user?", and the honest answer is nothing.
- **One small module** is defensible only with a real reason to exist. The best candidate is a stand-alone checker for the audit
  trail (`lib/review/chain.ts`, 154 lines): an auditor could verify the chain without trusting the app. Allow 2–4 days, after
  the AI work.
- **The AI side** answers what those postings ask for. In order: finish the small-model round, run the prompt-injection test,
  build a test set written and labelled by people, then cut false alarms (81 of 481 true claims flagged with the model on).

## When to look again

Consider porting extraction and verification together, with the rules frozen, if one of these becomes true:

- more than about 100 checks a second, sustained;
- a firm need to run inside a system that can't call the HTTP API;
- a host that allows under about 100 ms to start, or under about 50 MB of memory.

## How this was measured

Node 22.23.1 on the shared DGX Spark, one process per figure. **The machine was busy** with timed GPU jobs and other measuring
work, so absolute times are high: `npm run bench` alone gave 450 ms for 10,000 characters. Ratios are more reliable, because
the original and the prototype ran in turn; a second set of runs gave 3.2 times for a typical email and 2.6 for a long one. The timings were not repeated on a quiet machine. Profiles came from
`node --cpu-prof`, the verdict comparison from `scripts/verdict-bytes.ts`, and the corpus was only run in aggregate. The cold-start
figures for the MCP server, the branch coverage, the job counts and the effort ranges come from one pass of research each, and
were not measured a second time.
