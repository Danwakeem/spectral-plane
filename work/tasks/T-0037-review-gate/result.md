---
task: T-0037
author: worker
---

## Summary

`scripts/work-check review-gate [--if-done] T-NNNN` is ported from `Danwakeem/ai-marketplace` `990b7e2`, and `scripts/ci-local` runs it as step 11.

**Not complete: `.engineering-team/config` is not in this branch.** `.opencode/agents/worker.md` denies workers any edit under `.engineering-team/*`; the write was refused and I did not work around it. The executive or founder needs to commit exactly this as `.engineering-team/config`, before review (a later commit would need a new review):

```text
# Read by scripts/work-check review-gate (key=value lines; never executed).
# The gate also applies origin/main's copy of this file, so a branch cannot
# loosen the rules it is judged by.
remote=origin
main_branch=main
git_cmd=scripts/agent-git
gh_cmd=scripts/agent-gh
merge_policy=agent
# Changes to these paths are merged by the founder (FDN-022). Space-separated
# wildcards; '*' also matches '/'.
owner_merge_paths=AGENTS.md opencode.jsonc .opencode/* .engineering-team/* .github/*
```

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

## Acceptance criteria

1. **Tests.** Upstream cases adapted (`founder` for `owner`, `aps`), plus cases for each item above, in `scripts/work-check.test.sh`. I disabled the checks one at a time: each made a test fail, except `--no-renames`, which is redundant with `diff-tree` (a switch to porcelain `git diff` is caught).
2. **CI fails on a change after review and names the file.** Step 11 in `scripts/ci-local`; tests in `scripts/ci-local.test.sh` cover push, pull_request (judges `HEAD^2`, not the merge commit) and default mode.
3. **`merge: owner` with the path**, including renames and deletions: `work-check.test.sh`, "who merges". Needs the config file to take effect in this repository.
4. **Other PRs unchanged.** No changed task directory records `N/A  11 review gate`; a task not at `done` prints "review-gate not applied".
5. **`ci-local` passes locally.** CI and the work-check job time: see the PR.
6. **`work/README.md`** has the new Delivery steps, a "Review gate" section and step 11. It links to `.engineering-team/config`, which is the missing file.

## How to verify

```bash
caffeinate -is scripts/ci-local
bash scripts/work-check.test.sh
/bin/bash scripts/work-check.test.sh
bash scripts/ci-local.test.sh
```

At head `08ba313`:

```text
ci-local tests (bash 5.3.20(1)-release): 253 checks passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 358 checks passed, 0 failed
work-check tests (bash 3.2.57(1)-release): 358 checks passed, 0 failed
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
- CI runs the PR's own copy of `ci-local` and `work-check`, so a PR can change the gate. `scripts/*` is not in `owner_merge_paths`.
- The gate compares the branch with `reviewed_head`. If `main` moves after review and the PR still merges cleanly, the merged tree includes changes the reviewer didn't see.
- A PR that edits the records of an old `done` task is gated and fails, because those tasks have no `reviewed_head`. The founder would have to merge it.
- The gate doesn't check that `model` is recorded.

## Proposals

- Consider adding `scripts/work-check`, `scripts/ci-local` and `opencode.json` to `owner_merge_paths`.
- Port the fixes above back to the marketplace before T-0038 installs it, or the install would bring the holes back.
