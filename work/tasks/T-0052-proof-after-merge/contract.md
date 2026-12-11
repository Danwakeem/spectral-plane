---
id: T-0052
title: Let proof gathered after a merge be added to a task's result
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
Several contracts end with a criterion that can only be met after the merge (the executive publishes a copy, the founder tries it). Today that proof cannot be recorded with the task: `scripts/work-check pr` runs the review gate on any task whose files a pull request touches, and for a merged task the gate fails with "reviewed_head … is not an ancestor of HEAD" (the squash merge leaves the reviewed commits off `main`). On 2026-12-11 the two-device proof of T-0050 had to go to the executive log instead (FDN-040). The founder approved fixing this the same day ("yes, fix the gate").

## Scope
- `scripts/work-check`: a pull request may add lines to `result.md` of a task that is already merged, without the review gate running for that task. "Already merged" means: on the base commit the task's `contract.md` exists with `status: done` and its `verification.md` exists. "Add lines" means: for that task the pull request changes only `result.md`, and only by adding lines at the end (no line of the base version removed or changed).
- Everything else stays exactly as strict as now. In particular the gate still runs, and still fails, when such a pull request also changes any other file of that task (`contract.md`, `verification.md`, anything else in its folder), removes or changes an existing line of `result.md`, or when the task is not `done` on the base. A task that is new in the pull request, or not yet merged, is gated as today.
- The exception is about one task at a time: a pull request may add proof to a merged task and also carry another task of its own, which is gated as today.
- Print one line when the exception applies, naming the task, so the CI log shows why the gate did not run for it.
- Tests in `scripts/work-check.test.sh`, main path only: additions at the end of a merged task's `result.md` pass; the same pull request also touching that task's `verification.md` fails; changing an existing line of `result.md` fails; a task that is not `done` on the base is gated as today.
- `work/README.md`: two or three sentences where the merge step is described, saying how proof after a merge is recorded (a small pull request that only adds to the end of `result.md`).
- Read `scripts/work-check` and its suite first, and reuse what is there (AP-003). Repository tooling is Bash 5 with POSIX utilities, `git` and `jq`.
- Run before you report: `PATH=/usr/bin:/bin bash scripts/work-check.test.sh </dev/null` (the session wraps `rm`, which breaks the suites' sandbox), `shellcheck scripts/work-check scripts/work-check.test.sh`, `scripts/work-check lint`. If you cannot run one, say so in the first line of your result.
- Out: `.github/`, governance files (`AGENTS.md`, `opencode.jsonc`, `.opencode/**`, `.claude/**`), `review-gate` when called directly for a task (only the pull-request check changes), any other relaxation of the gate.

## Acceptance criteria
1. On a copy of the repository where T-0050 is merged, a commit that only appends lines to `work/tasks/T-0050-wish-list/result.md` passes `scripts/work-check pr HEAD HEAD~1`, and the output names the task and says the gate was not run for it.
2. The three refusing cases in the scope fail with a message that says what is wrong.
3. Every existing test of `scripts/work-check.test.sh` passes unchanged; `shellcheck` is clean.
4. After merge the executive adds the T-0050 proof (FDN-040) to that task's `result.md` through a pull request, and CI passes.

## Budget / stopping condition
About 50 tool steps. If the exception cannot be made without weakening the gate for tasks that are not merged, stop and report.
Review rounds: 1
