# Round 4a: the first night (Dec 30, 2026)

A shorter version of [round 4](round-4.md) that fits one night, 02:30 to 08:00. Written and committed before the first training run.
What isn't listed here (ablations, three seeds, DPO, the sealed emails, 4-bit) stays open.

## What changed against the plan, and why

- **No Muse Glimmer.** It isn't used tonight, at the owner's request. Nemotron 3.5 Lightning 30B, which the demo uses, words the
  sentences. The stock Muse Glimmer answers on the project's claims from round 3 (817 of 922) stay as the reference there.
- **Length is not the cause.** Step 1 of the plan, on a third of the project's prompts (45 prompts, 325 claims): round 3's 4B got
  220 right with the whole catalog (279 records), 224 with only the hotel's own records (122) and 223 with the 40 best matches. The plan's
  rule was 8 points or more; it moved by 1.
- **Cause.** A look at the round 3 rows and errors found two gaps the plan had missed, which fit better:
  - The app asks about a marked part of a sentence ("$124 for a King"). All 8,745 round 3 training statements were whole
    sentences.
  - The app's records hold several prices for one room, with no dates. In training each room and month had one price, so the
    model calls a price "conflicts" when another record shows a different one.
- **Data.** `round4/gen.py` writes catalogs the way the app does: 45 to 300 records, about a third at full size, a third of the
  records being links and wording rules. About 70% of claims are true. Labels and worked steps come from code.

## The run (fixed)

Qwen3 4B, LoRA rank 16, learning rate 2e-4, bf16, one pass or until the deadline, seed 3407. New rows plus a share of round 3's rows,
so the sums it learned are kept.

## Tests (fixed)

| Test | What it is | Role |
| --- | --- | --- |
| New locked test | Full-size catalogs, hotel names and wordings never trained on, three claim families never trained on (kids club, sauna, renovation date) | Headline |
| Project's claims | 922 claims, 134 prompts | Development data: the errors above were found here, so a gain here is expected and is not proof |
| Round 3's locked tests | 902 claims | Check that nothing was lost |

Compared: round 3's 4B, the new 4B and the untrained 4B; Nemotron if time allows. Answers are capped at 2,500 tokens; a capped or
unreadable answer counts as "not covered" for all its claims.

**Success tonight:** on the new locked test, the 95% range of (new 4B minus round 3's 4B) is above zero, and it accepts no larger share of wrong
claims. **This decides nothing about the app.** That needs the bar in `round-4.md`, including the sealed emails.
