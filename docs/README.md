# Documentation

Start with the [project README](../README.md). This folder has the detail.

| Read this | For |
|---|---|
| [REFERENCE.md](REFERENCE.md) | Every page, command and setting, and all the evaluation numbers |
| [TECHNICAL_REPORT.md](TECHNICAL_REPORT.md) | The method, the results with intervals, and what could make them wrong, as of November 2026 |
| [DECISIONS.md](DECISIONS.md) | Every design decision and its reason, by date |
| [PROJECT_WRITEUP.md](PROJECT_WRITEUP.md) | The complete system specification, as of November 2026 |
| [SECOND_READER.md](SECOND_READER.md) | The local model that reads the whole email: what it may do, how to run and measure it |
| [LLM_EVALUATION.md](LLM_EVALUATION.md) | How the model's quality is measured: development and blind sets, paired ranges, and the replay gate in CI |
| [PROMPT_INJECTION.md](PROMPT_INJECTION.md) | Can text in an email talk the model out of reporting a mistake? The guarantee and the measurement |
| [training/](../training/README.md) | The fine-tuning pipeline: data, trainer, locked tests, results |
| [ADD_A_BRAND.md](ADD_A_BRAND.md) | Adding a brand as configuration, no code |
| [RUST_ASSESSMENT.md](RUST_ASSESSMENT.md) | Why the checker wasn't ported to Rust, and what made it faster instead |
| [MCP.md](MCP.md) | Using the checker as an MCP server |
| [IP_POLICY.md](IP_POLICY.md) | How partner names and third-party marks are judged |
| [FABRICATION_METHOD.md](FABRICATION_METHOD.md) | The stress test with invented facts |
| [DRAFTER_PROMPT.md](DRAFTER_PROMPT.md) | The prompt given to the drafting model |
| [Architecture handoff](CLAIMCHECK_POC_ARCHITECTURE_HANDOFF.md) ([PDF](CLAIMCHECK_POC_ARCHITECTURE_HANDOFF.pdf)) | The version written for the sponsor |

The technical report and the write-up stop at November 2026. For what came later, read REFERENCE.md, SECOND_READER.md and
[training/](../training/README.md).

**Test sets.** [Holdout R](HOLDOUT_R_PROTOCOL.md) is the earlier blind set to judge the rules and local model by. Blind sets S and T came later and
measured the checker with a local model ([results](SECOND_READER.md#limits)). [Holdout U](HOLDOUT_U_PROTOCOL.md) is a newer
40-email blind set written by Gemini Helium (no human review; scored once rules-only, local-model mode not yet run). All four
have been scored once (in the modes recorded), so a new change needs a new set. The protocols for earlier sets are kept as they were written: [D](HOLDOUT_D_GUIDE.md), [J](HOLDOUT_J_PROTOCOL.md),
[K](HOLDOUT_K_PROTOCOL.md), [L](HOLDOUT_L_PROTOCOL.md), [M](HOLDOUT_M_PROTOCOL.md), [N](HOLDOUT_N_PROTOCOL.md),
[O](HOLDOUT_O_PROTOCOL.md), [P](HOLDOUT_P_PROTOCOL.md) and [Q](HOLDOUT_Q_PROTOCOL.md).

## How the project was run

[`project/`](project) holds the working papers of the capstone. Apart from the progress log, they describe the project as it
was when they were written.

| Document | What it is |
|---|---|
| [BUILD_BRIEF.md](project/BUILD_BRIEF.md) | The original specification |
| [SUPPLEMENT_BRIEF.md](project/SUPPLEMENT_BRIEF.md) | The audit and sponsor-feedback brief |
| [NEXT_RUN_PLAN.md](project/NEXT_RUN_PLAN.md) | The plan after the first build |
| [SME_BRIEF.md](project/SME_BRIEF.md) | Changes that came out of the expert interviews |
| [RELEASE_6_PLAN.md](project/RELEASE_6_PLAN.md) | The plan for Release 6 |
| [AUDIT_REPORT.md](project/AUDIT_REPORT.md) | What the audit found and what was fixed |
| [FEEDBACK_TRACE.md](project/FEEDBACK_TRACE.md) | Each piece of feedback, traced to files and tests |
| [DEMO_SCRIPT.md](project/DEMO_SCRIPT.md) | The live demo, step by step |
| [PROGRESS.md](project/PROGRESS.md) | Every milestone, checked off |

These papers name each other without a folder, because they used to sit together at the root of the repo.
