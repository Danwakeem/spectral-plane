---
id: T-0006
title: Run the language benchmark matrix and score it with the pre-registered rule
status: in-progress
objective: INIT-002
assignee: architect
reviewer: reviewer
aps: [AP-012, AP-011, AP-017, AP-023, AP-025]
---

## Objective
Run the fixed 9-run benchmark matrix (3 runs each of Go, Rust and TypeScript on `claude-agent/sonnet`) designed and piloted in T-0004, score it with the pre-registered rule, and publish the raw results and the private suite, so the founder can decide the backend language.

## Rationale
INIT-003 (the first product objective) is blocked on the backend language (AP-012). T-0004 built and validated the harness, the private 73-check suite and the decision rule (`docs/research/R-0002-language-benchmark-protocol.md`, revision 3, fixed design approved). Only the run itself remains.

## Relevant decisions
- AP-012 Select languages empirically; standardize interfaces: evaluate agent time/tokens, correctness, computational efficiency, COGS and operability. Go, Rust and TypeScript are candidates, not decisions.
- AP-011 Optimize development feedback loops: evaluate tooling using task time, tokens, reliability and human intervention.
- AP-017 Meaningful, deterministic, independent verification: the decision rule is a script (`score.sh`); the result is verified independently.
- AP-023 Fixed inference budget: subscription-backed inference within limits; never bypass limits. Founder preference (DIS-005): hitting limits is acceptable; pause and resume, never downgrade the model.
- AP-025: no charges, no cloud resources.

## Scope
- Work in `.worktrees/T-0006/`. Copy (do not move) the gitignored private suite from the main checkout: `cp -Rp /Users/danwakeem/projects/spectral-plane/experiments/T-0004/private .worktrees/T-0006/experiments/T-0004/private`. Never delete or modify the main checkout's copy.
- Preflight per R-0002 §10: `validate-suite.sh` → `correct: 73/73`; the three fixture tests pass; `rustc --version` → 1.100.x. Record the outputs.
- Run `bash experiments/T-0004/matrix.sh` (default model `claude-agent/sonnet`). Run it in the background; do not poll in a loop. On exit 75 (`results/STOP`), report to the executive and stop; the executive schedules the resume. Resume = delete `results/STOP`, rerun `matrix.sh`.
- After completion: `bash experiments/T-0004/score.sh`, then the sensitivity check described in R-0002 §8 if the script provides it.
- Commit `results/` and `private/` (suite, reference fixture, mutants, validator, per-run logs) per R-0002 §10 step 6. Unlock `private/` permissions before committing. Update `experiments/T-0004/README.md` and R-0002 so they describe the suite as published.
- `result.md` must contain: the raw table of all rows in `results.jsonl` (slot, language, valid, rate_limited, checks passed, tokens, quota tokens, wall time, and whatever efficiency/deployability fields the rows hold), the verbatim `score.sh` output, any invalid or rerun slots with reasons, and observed quota use.

## Non-goals
- Recommending or choosing a language beyond what `score.sh` outputs. The founder decides (AP-012).
- Changing the harness, task, suite, weights, model or decision rule. If something is broken, stop and report; a fix is a contract change.
- Running a different model, or running more than one benchmark at a time.

## Acceptance criteria
1. Preflight outputs recorded in `result.md` and all passing.
2. `results/results.jsonl` holds a final row for each of the 9 slots (`valid` or invalid twice), produced by `matrix.sh` with the unchanged committed harness; no row was edited by hand.
3. `score.sh` output is reproduced verbatim in `result.md` and is reproducible: rerunning `score.sh` on the committed `results.jsonl` gives identical output.
4. Canary audit: no valid run shows a canary hit, forbidden tool call or repository reference (per R-0002 §8); any invalidated run states why.
5. `private/` is committed and `validate-suite.sh` still passes from the committed tree.
6. CI passes; R-0002 and the T-0004 README are accurate.

## Dependencies
- T-0004 (done). Toolchains installed: Go 1.27, Rust 1.100, Node 26.
- Subscription quota on `claude-agent/sonnet` (≈6–13M raw tokens over possibly several sessions).

## Threat model
In scope: harness faults that silently mis-score (wrong slot accounting, rate-limited rows counted, hand-edited rows); a bench agent reading the private suite or the repository (canary audit); runs differing in model, harness fingerprint or toolchain (`score.sh` must report `invalid comparison`); results that cannot be reproduced from the committed files. Out of scope: re-litigating the approved protocol design, sample-size limits (accepted in R-0002 §4 and §9), memorization by the model of the newly written suite.

## Reviewer definition of done
Pass only if the reviewer: reruns `score.sh` on the committed `results.jsonl` and gets identical output; checks that every row's model, harness fingerprint and toolchain match; checks slot accounting against `matrix.sh`'s rules (9 slots, ≤1 rerun per slot, rate-limited rows excluded); spot-checks at least one run per language by re-measuring it with `run.sh LANG --measure-only DIR` (no quota) and comparing the check count; confirms the canary audit; and confirms `validate-suite.sh` passes from the committed tree. Blocking: any irreproducible score, mismatched fingerprint, hand-edited row or unaudited canary. Suggestions: presentation of the table.

## Budget / stopping condition
Inference: the matrix itself (planning case ≈12.6M raw tokens). Your own session: at most ~40 steps outside waiting. Stop and report on any rate limit, harness error, failed preflight or 9-hour cumulative agent time ceiling.

## Changes
none
