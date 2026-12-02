---
task: T-0004
reviewer: reviewer
verdict: fail
---

## Criteria

1. **Pass — original missing-size reproduction.** Replayed the unchanged round 4 scratch files with `bash experiments/T-0004/score.sh <fixture>.jsonl`. `variance-control` returned `INCONCLUSIVE` on variance (exit 0); `variance-gap` returned `INVALID_COMPARISON` (exit 4), reason `invalid comparison: missing dist_kib for typescript run b3.typescript`. The two-gap and all-null fixtures also returned exit 4 and no recommendation. Deleting the size key instead of setting it to `null` produced the same exit 4.
2. **Partial — numeric substitution removed, but the intervention gate still treats missing as false.** The diff removes null-dropping aggregation and the worst-peer fallback. `score.sh:23–25,75–81` now aggregates present inputs directly; the numeric zero floor is not missing-value substitution. R-0002 §8:330–338 matches the numeric field checks in `score.sh:52–59`. But §1:25 names intervention as a measured outcome and §8:318–320 uses it to qualify languages. `score.sh:52–55` omits that measure, and line 66 silently excludes null from the intervention count. See reproduction below.
3. **Pass — all four fixture suites.** Ran `/bin/bash` on each of `experiments/T-0004/tests/*.test.sh` in an external scratch copy: audit **2/2**, matrix **7/7**, parse-events **9/9**, score **23/23**. The separate `PORT=18492 bash private/validate-suite.sh` also passed in scratch: correct **73/73**, broken **45/73**, stub **3/73**, badversion **71/73**, echoversion **72/73**.

## Adversarial checks

- **A gate-input omission still creates a recommendation.** From the original complete nine-row fixture, keep Rust and TypeScript below the correctness gate (64/73 and 50/73). Set the latter two Go runs' `intervention.needed` to `true`. `bash score.sh intervention-control.jsonl` returned `INCONCLUSIVE` (`no language passes the gates`). Then use `jq -c 'if .slot=="b3.go" then del(.intervention.needed) else . end'` to remove only that field. `bash score.sh intervention-gap.jsonl` returned **`RECOMMEND go`** (`only qualifying language`, exit 0). The current harness normally emits this boolean (`run.sh:217–220`); this is an incomplete-results validation failure, not a claim that the harness omitted it.
- **Missing nested token rejected even on a non-qualifier.** Deleting `tokens.cache_read` from `b3.rust` in the variance control returned exit 4 with `invalid comparison: missing tokens.cache_read for rust run b3.rust`.
- **Review state.** `git pull --ff-only` was up to date at `c7f5e17`; `gh pr view 7` confirmed the open PR at that head. `git diff --check 02f569d..HEAD` and `git diff --check origin/main...HEAD` were clean; `scripts/work-check lint` returned `4 task(s) ok`.

## Alignment

Failing closed on missing score inputs supports AP-012 and AP-017. I verified the executive's rule against measured gate inputs as well as weighted score inputs: losing an intervention observation must not improve a language's eligibility. No pilot, inference, or cloud work was run.

## Blocking issues

1. **Reject missing intervention data before applying the gate.** The scorer still issues a backend recommendation after one required decision input disappears. Validate the intervention flag on every counted valid run and include it in R-0002 §8's required-input list. Add the complete-versus-missing gate fixture.

## Suggestions

- Specify how to replace a deficient counted run. R-0002 §8:336–337 says to rerun the affected slot, but `score.sh:29–34` selects the first valid attempt, and `matrix.sh:14–27` skips completed valid slots. Appending a corrected run alone would not replace it.
