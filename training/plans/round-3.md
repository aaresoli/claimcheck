# Round 3: can a small tuned model do the 30B model's job? Decided before training (Dec 24, 2026)
Models: Qwen3 0.6B, 1.7B and 4B (Apache 2.0), as time allows; 4B matters most. LoRA rank 16 on bf16 weights, learning rate 2e-4, 4 rows a step, about one pass.
Data: train2.jsonl, the same 642 rows and the same code-written worked steps as round 2. Nothing new was generated and nothing was chosen by looking at the tests.
Tests: the round 2 locked sets final-multi.jsonl (542 claims) and final-hard.jsonl (360), unchanged (final.sha256), and real-dev.jsonl (922 claims from this project's development emails, long prompts).
Compared: the tuned model at temperature 0; the same model untrained, in thinking mode with its publisher's sampling settings and without thinking, and the better of the two counts; stock Glimmer 30B from round 2.
"Matches Glimmer" means: on the two locked sets together, the 95% range of (tuned small - stock Glimmer) stays above -2 points. Ranges resample whole prompts.
Always reported: wrong claims called "same", the project claims, and time for the same prompts at 8 at a time.
The app's default doesn't change whatever comes out. One run per model; no second try on the same tests.
