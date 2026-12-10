---
id: T-0037
title: Block a merge unless the reviewed commit is what merges, and say who may merge it
status: in-progress
objective: INIT-001
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-018, AP-024]
---

## Objective
A task's PR can't merge with changes the reviewer never saw. The required CI check fails when anything other than `verification.md` and the contract's `status:` line changed after the reviewed commit, and it says whether an agent or the founder merges.

## Rationale
FDN-032 decision 3 (approved): adopt the marketplace's `work-check review-gate`. Today nothing checks that the merged head is the reviewed one: in T-0035 and T-0036 workers committed result corrections after the verdict, and a reviewer's local run was invalidated by changes made during review. The marketplace (Danwakeem/ai-marketplace `990b7e2`, engineering-team 0.6.0) has a tested implementation: `plugins/engineering-team/skills/engineering-team-setup/templates/managed/scripts/work-check` (`review_gate`, about lines 397 to 489) and its tests in `work-check.test.sh` (around line 631). Copy it rather than reinventing it (AP-003).

## Relevant decisions
- FDN-032 decision 3: copy the marketplace's review gate and make it a required merge step.
- FDN-001: the assignee owns the PR through merge. FDN-022: governance changes are shown to the founder before merging.
- AP-017: tests exercise meaningful behaviour. AP-018: independent review.
- FDN-008: repository tooling is Bash 5 on Linux, POSIX utilities plus `git` and `jq`, and must also work with Homebrew bash on macOS.
- FDN-029: `git merge-base` is allowed read-only. Agents fetch with `scripts/agent-git fetch origin`.
- Branch protection is the founder's alone: don't change it. "Required" here means the gate runs inside the existing required check, `work-check (ubuntu-latest)`.

## Scope
- `scripts/work-check review-gate T-NNNN`, ported from the marketplace with its tests, adapted to this repository's `work-check` (keep `lint`, `board` and `contract-diff` behaviour unchanged).
- `.engineering-team/config` with `remote=origin`, `main_branch=main`, `git_cmd=scripts/agent-git`, `gh_cmd=scripts/agent-gh`, `merge_policy=agent`, and `owner_merge_paths` covering governance files: `AGENTS.md`, `opencode.jsonc`, `.opencode/*`, `.engineering-team/*`, `.github/*`. (Matches FDN-022: governance changes go to the founder.)
- In `scripts/ci-local`, for a PR (and locally against `origin/main`): for every task directory the branch changed whose contract says `status: done`, run `review-gate`. A failure fails the job. Tasks not at `done` and PRs with no task (harness PRs) are unaffected. `merge: owner (…)` is printed, not a failure.
- `work/README.md` "Delivery": the reviewer records `reviewed_head` and `model` in `verification.md`. The assignee runs `scripts/work-check review-gate` before merging, and merges only on `merge: agent`.
- `work-check lint` accepts `reviewed_head` and `model` in `verification.md`. For tasks done before this one, a missing `reviewed_head` is not a lint error.

## Non-goals
No edits to `.opencode/**`, `opencode.jsonc` or `AGENTS.md`: the executive changes the agents' instructions and the `work-contract` skill in a separate governance PR. No branch-protection changes, no new GitHub permissions, no marketplace install (that's T-0038).

## Threat model
This is a check on other work, so: a PR whose merged tree differs from the reviewed tree in any file other than the two allowed; a contract change hidden after review; a `reviewed_head` that isn't an ancestor of the head, or isn't a commit; a gate that passes because it ran on the wrong task, found no task, or couldn't fetch; a path that should need the founder but is reported `merge: agent` (renames, paths with spaces, `./` prefixes, files deleted on the branch); and the CI step silently skipping. Out of scope: a reviewer that records a wrong verdict, and anyone with admin rights.

## Acceptance criteria
1. The marketplace's review-gate tests, adapted, pass. Each violation in the threat model has a test that fails without the check.
2. On a PR whose task is `done`, CI fails if any file other than the task's `verification.md` and the contract's `status:` line changed after `reviewed_head`, and names the file. It passes when only those changed.
3. A branch touching any `owner_merge_paths` path prints `merge: owner (…)` with the path, including renames and deletions.
4. PRs without a task directory, and tasks not at `done`, behave exactly as before.
5. `scripts/ci-local` passes, CI is green, and the work-check job stays under 9 minutes (slowest of the runs on the final head).
6. `work/README.md` describes the new step accurately.

## Dependencies
T-0039 (#62) is merged; it made `scripts/ci-local` run two lanes, so add the gate without breaking that. The executive's governance PR (instructions and skill) merges after this one.

## Reviewer definition of done
Try to get a PR past the gate with a change the reviewer didn't see, and try to get `merge: agent` for a governance path. Blocking: either of those, a changed result for PRs without tasks, or an unmet criterion.

## Budget / stopping condition
One PR, at most three review rounds. Stop and report if it needs a branch-protection change or a new GitHub permission.

## Changes
none
