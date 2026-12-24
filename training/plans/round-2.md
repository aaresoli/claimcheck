# Round 2: decided before training (Dec 24, 2026, 03:41)
Training rows: only from hard.py, build.py, multi.py. Targets keep the worked steps. Stops at 06:25.
Compared: stock and tuned adapter on the same vLLM engine, reasoning effort low, temperature 0, same questions.
Main test: final-multi.jsonl (542 claims) and final-hard.jsonl, both locked in final.sha256; "fully right" = relation and record; 95% range by resampling prompts.
Safety test: real-dev.jsonl (ClaimCheck development claims), all claims, and without date-only claims.
Use the tuned model in the app only if BOTH hold:
1. pooled over the two locked sets, the change is above zero with a 95% range that excludes zero;
2. on real-dev the change is not below -1 point, and it does not call more wrong claims "same" than stock.
Otherwise it stays off by default and the model page says fine-tuning did not help.
Blind Holdout S: one run of the app, all modes at once, totals reported whatever they are. No changes to prompts or code after seeing it.
Also reported: output tokens per answer (a secondary result, not a reason to adopt).
