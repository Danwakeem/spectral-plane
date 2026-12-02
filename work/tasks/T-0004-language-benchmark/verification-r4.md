---
task: T-0004
reviewer: reviewer
verdict: fail
---

## Criteria

1. **Pass — captured scoring output is audited.** Replayed the round 3 clean, build-stderr, and MCP-stderr fixtures with `bash run.sh typescript --measure-only <fixture>` in a scratch copy, using a synthetic canary. All scored 73/73. The clean run was `valid:true`; both canary runs were `valid:false` with `canary_in_scoring_output`. The MCP marker and the ordinary read denials were preserved in `private/runs/<id>/mcp-output.log` (both MCP sessions). `private/suite.sh:13–16,51–55` retains MCP stdout/stderr before cleanup; `run.sh:189–194,232–235` scans the captured logs and stores MCP output privately.
2. **Partial — the original null-size crash is fixed, but the missing-value policy can change the winner.** `bash score.sh <round-3-null-dist.jsonl>` exited 0, flagged TypeScript `dist_kib` missing in 3/3 runs, and assigned it a normalized 1.0, tied with Go (the sole other qualifier). A partial-gap fixture below still earns a recommendation by losing two measurements.
3. **Pass — mixed model or toolchain results give no recommendation.** Ran `bash score.sh` on the original combined-drift fixture and on model-only and toolchain-only variants, all with one shared harness fingerprint. All exited 4 with `INVALID_COMPARISON` and echoed `invalid comparison: …` to stderr. The isolated cases identified `model differs … (provider/model-A, provider/model-B)` and `toolchain differs … (node: v24 vs v26)` respectively.
4. **Regression fixtures — pass.** Ran all `experiments/T-0004/tests/*.test.sh` individually with `/bin/bash` in an external scratch copy: audit **2/2**, matrix **7/7**, parse-events **9/9**, score **19/19**. The audit fixture covers both MCP stdout and stderr. The separate `PORT=18482 bash private/validate-suite.sh` completed in scratch: correct **73/73**, broken **45/73**, stub **3/73**, badversion **71/73**, echoversion **72/73**.

## Adversarial checks

- **Missing measurements flip the decision.** Starting from the round 3 nine-row comparison, keep Go at bundle size 100 KiB and Rust below the gate. Set the three TypeScript `dist_kib` values to `1,10000,20000`; `bash score.sh partial-control.jsonl` returned `INCONCLUSIVE` because Go leads when deployability is removed. Replace only the second and third TypeScript sizes with `null`; `bash score.sh partial-missing.jsonl` returned **`RECOMMEND typescript`**, with the two gaps flagged. TypeScript's raw size median fell from 10,000 to 1 and its normalized size rose from 0.01 to 1. Go's normalized size fell from 1 to 0.01. TypeScript then led in all sensitivity cases. `score.sh:24,65–76` drops null observations before computing both the median and the variance extrema; its worst-value substitution is only for an entirely missing metric.
- **One missing observation is enough, even with an unchanged median.** Give both qualifiers build/startup/RSS values of 100, and give TypeScript sizes `1,1,1000000`. `bash score.sh variance-control.jsonl` returned `INCONCLUSIVE` on variance (TS 0.810455 vs Go 0.825000). With only the last size replaced by `null`, `bash score.sh variance-gap.jsonl` returned `RECOMMEND typescript`; the median was still 1, but the variance check now passed.
- **Review state:** `git pull --ff-only` was up to date at `02f569d`; `gh pr view 7` confirmed the open PR at that head. Both `git diff --check 4c6df1c..HEAD` and `git diff --check origin/main...HEAD` were clean; `scripts/work-check lint` returned `4 task(s) ok`. The real results file still returned `INCOMPLETE` with nine pending slots (exit 3).

## Alignment

The audit and control checks improve repeatability (AP-017). Discarding missing observations can create a recommendation absent from the complete measurements, contrary to the pre-registered worst-value intent and AP-012. No pilot, inference, or cloud operations were run.

## Blocking issues

1. **Make partial missingness conservative before using scores to choose a language.** R-0002 §8 says missing data never helps; the reproducible result above shows otherwise. Apply the approved worst-value treatment to missing observations, including the variance check, or pre-register a no-recommendation outcome where missing inputs could decide the result. Add a fixture that compares the complete and partial-data decisions, not just the presence of `missing_metrics`.

## Suggestions

None in scope.
