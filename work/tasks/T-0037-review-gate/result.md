---
task: T-0037
author: worker
---

## Summary

`scripts/work-check review-gate [--if-done] T-NNNN` is ported from `Danwakeem/ai-marketplace` `990b7e2`, and `scripts/ci-local` runs it as step 11.

The executive committed `.engineering-team/config` in `264bfd1` (workers may not write it). Its `owner_merge_paths` also covers `scripts/work-check*` and `scripts/ci-local*`.

### Source

The marketplace checkout on disk was outside the worker's allowed directories, so I downloaded the two files from the public GitHub repository at `990b7e2` into task scratch. Only `review_gate` and its helpers were ported; `lint`, `board` and `contract-diff` are unchanged (upstream's newer `contract-diff` was left alone, as the contract asks).

### Where this differs from upstream

Upstream would let these through, each covered by the threat model. They are worth fixing in the marketplace too.

- A branch could edit its own `.engineering-team/config` (drop `owner_merge_paths`, or turn on `merge_policy=agent`) and get `merge: agent`. Now the branch's config and `origin/main`'s both apply.
- A branch could set `main_branch` or `remote` to compare with itself. The gate always uses `origin/main` and fails if the config names something else.
- `reviewed_head: HEAD`, or a branch name, passed with any change. Now only a full 40-character commit hash counts.
- `git diff --name-only` shows only the new name of a rename, so renaming a governance file away was `merge: agent`, and a file renamed to `verification.md` after review passed. Now uses `diff-tree` without rename detection.
- A submodule marked `ignore = all` could move unseen.
- Changing `reviewer` to `none` after review skipped every check.
- A missing merge-base with `origin/main` passed with `merge: owner`. It now fails.
- A NUL byte in the contract could hide text from the comparison.
- `owner_merge_paths` patterns written `./x`, `/x` or `dir/` now match.

### Review round 1 (head `264bfd1`, fail): the five blocking findings

| # | Finding | Fix | Test |
| --- | --- | --- | --- |
| B1 | A renamed task directory lost its reviewer requirement | `work-check` reads the task's history by ID, in any directory. A reviewer requirement carries over, and a reviewer change plus a rename fails | `work-check.test.sh` "renamed …"; `ci-local.test.sh` "renamed task, reviewer none" |
| B2 | Removing a branch-added done task skipped the gate | `ci-local` takes task IDs from the net diff and from every commit on the branch. A task that was `done` or passed, and is now removed, fails | "done task removed", "done task renamed to another ID", "branch-added done task removed" |
| B3 | `chmod +x contract.md` passed | The mode and type of `contract.md` and `verification.md` must not change after `reviewed_head` | "contract made executable", "verdict made executable", symlink cases |
| B4 | Merge authority used stale policy | The strictest of the branch's, merge-base's and `origin/main` tip's config applies | "main turned agent merge off …", "… added an owner path …", "… removed the config …" |
| B5 | A space in a task directory name failed CI | `ci-local` lists tasks by ID, so no name is split. Lint's rules are unchanged | "space in a task directory name" |

The new test suites run against the scripts at `264bfd1` fail 31 checks in `work-check.test.sh` and 8 in `ci-local.test.sh`; each of B1 to B5 is among them.

## Acceptance criteria

1. **Tests.** Upstream cases adapted (`founder` for `owner`, `aps`), plus cases for each item above, in `scripts/work-check.test.sh`. Disabling the checks one at a time makes a test fail, except `--no-renames`, which is redundant with `diff-tree` (a switch to porcelain `git diff` is caught).
2. **CI fails on a change after review and names the file.** Step 11 in `scripts/ci-local`; tests in `scripts/ci-local.test.sh` cover push, pull_request (judges `HEAD^2`, not the merge commit) and default mode.
3. **`merge: owner` with the path**, including renames and deletions: `work-check.test.sh`, "who merges".
4. **Other PRs unchanged.** No changed task directory records `N/A  11 review gate`; a task not at `done` prints "review-gate not applied".
5. **`ci-local` passes locally.** CI and the work-check job time: see the PR.
6. **`work/README.md`** has the new Delivery steps, a "Review gate" section and step 11.

## How to verify

```bash
caffeinate -is scripts/ci-local
bash scripts/work-check.test.sh
/bin/bash scripts/work-check.test.sh
bash scripts/ci-local.test.sh
```

After the round 1 fixes. The test counts are from local runs and match CI; the step summary is from CI on `98899fa`. In the local `ci-local` run, step 10 failed because `tofu init` hung downloading the provider for about nine minutes and I stopped it; steps 1 to 9 and 11 passed. CI jobs on `98899fa` took 8m26s and 8m30s.

```text
ci-local tests (bash 5.3.20(1)-release): 262 checks passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 408 checks passed, 0 failed
work-check tests (bash 3.2.57(1)-release): 408 checks passed, 0 failed
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)
PASS  8 workflow YAML
PASS  9 infra guard
PASS  10 OpenTofu (fmt, init -backend=false, validate)
PASS  11 review gate
ci-local: PASS
```

## Limitations and follow-ups

- A task left at `in-progress` or `in-review` is not gated by CI (the contract's rule). Only the pre-merge command catches it.
- Removal is judged by ID. A task renamed to a new ID before it was ever `done` or passed is treated as a new task.
- A task touched by any commit on the branch is gated if it is `done`, even if a later commit undid the change. For an old task without `reviewed_head` that PR cannot pass.
- `merge: owner` is an instruction to the assignee, not a GitHub permission. The documented merge command doesn't pin the checked head (`--match-head-commit` would; reviewer's suggestion, not done).
- CI runs the PR's own copy of `ci-local` and `work-check`, so a PR can change the gate. Such a change is `merge: owner`.
- The gate compares the branch with `reviewed_head`. If `main` moves after review and the PR still merges cleanly, the merged tree includes changes the reviewer didn't see.
- A PR that edits the records of an old `done` task is gated and fails, because those tasks have no `reviewed_head`. The founder would have to merge it.
- The gate doesn't check that `model` is recorded.

## Proposals

- Consider adding `opencode.json` to `owner_merge_paths`.
- Port the fixes above back to the marketplace before T-0038 installs it, or the install would bring the holes back.
