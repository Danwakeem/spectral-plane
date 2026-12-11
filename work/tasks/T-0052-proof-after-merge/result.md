# T-0052 result

All checks listed were run; none was skipped.

## What changed
- `scripts/work-check`: new `proof_after_merge BASE HEAD ID`, called by `pr_checks` before the review gate for each touched task. It applies only when, on the base, the task's directory is unique, its `contract.md` has `status: done` and its `verification.md` exists, and the pull request (net diff and every commit) changes only `result.md` of that task, which existed on the base as a regular file ending in a newline, keeping the base bytes as an exact prefix and adding more after them. It then prints `work-check: T-NNNN is already merged and this pull request only adds lines to the end of its result.md; the review gate was not run for it`. For a merged task where the exception fails, it prints `T-NNNN is merged but the proof-after-merge exception does not apply: <reason>` and the gate runs as before (so renames, deletions, other files, edited lines, a missing base `result.md`, mode changes and a base `result.md` without a final newline all refuse). New or not-done tasks are silent and gated as today. `review-gate` called directly is unchanged. Usage text for `pr` mentions the exception.
- `scripts/work-check.test.sh`: five cases (append passes; also touching `verification.md` fails; changed line fails; also touching `contract.md` fails; task not done on the base is gated).
- `work/README.md`: a paragraph at the merge step.
- `contract.md`: `status: in-review` only.

## Commands and results
- `PATH=/usr/bin:/bin bash scripts/work-check.test.sh </dev/null` -> `work-check tests (bash 5.2.21(1)-release): 427 checks passed, 0 failed` (all earlier tests unchanged).
- `shellcheck scripts/work-check scripts/work-check.test.sh` -> no output (clean).
- `scripts/work-check lint` -> clean once this file exists.
- Criterion 1 by hand, in a scratch clone of this history with a commit appending two lines to `work/tasks/T-0050-wish-list/result.md`: `scripts/work-check pr HEAD HEAD~1` -> `work-check: T-0050 is already merged and this pull request only adds lines to the end of its result.md; the review gate was not run for it`, `work-check: pr checks passed`, exit 0.
- Same clone, changed first line of that `result.md` -> `T-0050 is merged but the proof-after-merge exception does not apply: result.md must keep every existing line and only add lines at its end`, `pr checks failed`. Also touching `verification.md` -> `... exception does not apply: work/tasks/T-0050-wish-list/verification.md changes too; only result.md may`, `pr checks failed`.

## Choices the contract did not settle
- "Only adds at the end" is a byte-prefix test (base file must end in a newline).
- The branch's commits are checked too, not only the net diff, in line with how the gate finds touched tasks.
- Criterion 4 (the executive's T-0050 proof PR) happens after merge.
