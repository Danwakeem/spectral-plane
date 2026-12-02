---
task: T-0005
author: worker
---

## Summary

`scripts/ci-local` is now the single definition of the CI checks. The workflow only installs shellcheck on macOS and calls `scripts/ci-local --no-merge`. The executive's 2026-12-02 contract amendment is included unchanged.

Files:
- `scripts/ci-local` (new), `scripts/ci-local.test.sh` (new)
- `.github/workflows/work-check.yml`
- `work/README.md`
- `work/tasks/T-0005-ci-local/contract.md` (executive's amendment; status), `result.md`

## Acceptance criteria

1. Exits 0 against current `origin/main` under `/bin/bash` and `bash`, five PASS, `git worktree list` unchanged (output below).
2. `ci-local.test.sh` covers lint violation, failing test, shellcheck finding, contract edit, merge conflict (names `file.txt`) and shellcheck missing from PATH. Also: no test suites, and a violation that exists only on the base (proves the merge is what is tested).
3. The interrupt test sends SIGINT to the process group while a step that traps INT is running; exit 130, no worktree or temporary directory left.
4. The workflow has one check step: `scripts/ci-local --no-merge`.
5. `work/README.md` → "Outage procedure".
6. Delivery: see the PR checks.
7. Job id `work-check` and the `os` matrix are unchanged. The "push run contract edit" fixture edits a contract before the last commit, moves `origin/main` on, and expects the merge-base as base and a FAIL. Fixtures also cover `pull_request` (`HEAD^1`), on `main` (`HEAD^1`) and a missing `origin/main` (FAIL). No Actions push run with a deliberately bad edit was made.

## Design notes

- Default mode builds the merge commit, then runs the *merged tree's* `ci-local --no-merge`, so a check added on `main` also runs locally, as it would on GitHub. `--head` is an internal flag that only labels the header.
- Step 2 runs every `scripts/*.test.sh`, so new suites are picked up; matching none is a FAIL.
- `--base` also works with `--no-merge`.

## How to verify

```bash
git fetch origin
git worktree list
/bin/bash scripts/ci-local; echo $?
bash scripts/ci-local; echo $?
git worktree list
bash scripts/ci-local.test.sh && /bin/bash scripts/ci-local.test.sh
```

## Test output

At head `4951e28` (the later commit adds only this file and the status change):

```text
== ci-local ==
base:       93ad9e8720b61ee9517ac576ed506c02a8413165
head:       4951e28a6683474987cb06445ddd32ef0bc7b348
merge:      c5ee52337798c08f3ec1784fadfb2fa95dab3275
bash:       5.3.20(1)-release
/bin/bash:  3.2.57(1)-release
shellcheck: 0.11.0

== 1 lint (default bash) ==
work-check: 5 task(s) ok
-- PASS: 1 lint (default bash)

== 2 tests (default bash) ==
ci-local tests (bash 5.3.20(1)-release): 74 checks passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
-- PASS: 2 tests (default bash)

== 3 lint and tests (/bin/bash 3.x) ==
work-check: 5 task(s) ok
ci-local tests (bash 3.2.57(1)-release): 74 checks passed, 0 failed
work-check tests (bash 3.2.57(1)-release): 168 checks passed, 0 failed
-- PASS: 3 lint and tests (/bin/bash 3.x)

== 4 shellcheck ==
-- PASS: 4 shellcheck

== 5 contract-diff ==
work-check: 4 contract(s) unchanged since 93ad9e8720b61ee9517ac576ed506c02a8413165 apart from status
-- PASS: 5 contract-diff

== summary (head 4951e28a6683474987cb06445ddd32ef0bc7b348) ==
PASS  1 lint (default bash)
PASS  2 tests (default bash)
PASS  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
ci-local: PASS
```

The run under `bash` gave the same summary and exit 0.

## Limitations and follow-ups

- Push runs now guard the whole branch against `origin/main`. A branch that deliberately amends an existing contract (`exec/*`) will fail the required checks. This is the follow-up already named in the non-goals.
- The guard and `ci-local` run from the tree under test, so a PR can weaken them (guard hardening, out of scope).
- Default mode does not fetch, and tests committed changes only (it warns on a dirty tree).
- SIGTERM or SIGHUP sent only to the `ci-local` process takes effect after the current step ends. SIGKILL leaves the worktree behind.
- Local runs are not Linux; shellcheck versions can differ between machines and runners (the header shows the version).
- Reviewer definition of done says "criteria 1–5"; AC7 was added later.

## Revision 2

Fixes both blockers in `verification-r1.md`. Where this differs from the text above, this section applies.

1. **Checkout leak.** The EXIT trap now makes the temporary tree writable (`chmod -R u+rwX`) before removing it. If the directory or its registration survives, it prints `FAIL: cleanup: could not remove ...` and a passing run exits 1 (a failed or interrupted run keeps its nonzero code). Fixtures: read-only and mode-000 output on a passing, failing and interrupted run, each asserting that the actual checkout path is gone; and a refusing `rm` shim for the cleanup failure.
2. **Push base.** The base now follows the event and ref, not `HEAD`: `pull_request` and `main` use `HEAD^1`, any other branch uses the merge-base with `origin/main`. New `--context pull_request|main|branch` for local `--no-merge` runs; without it, the context comes from `GITHUB_EVENT_NAME`/`GITHUB_REF_NAME`, else the checked-out branch (detached means `branch`). Fixtures: branch at main's tip (CI and local), push on `main`, and the flag.
3. **Suggestion taken.** `mktemp` now uses an explicit `ci-local.XXXXXX` template under `TMPDIR`, so the suite's leftover check works on macOS.

With the new fixtures and the old script, `bash scripts/ci-local.test.sh` gave `84 checks passed, 11 failed`, including:

```text
FAIL: branch push at main's tip: exit 1, want 0
FAIL: read-only output: checkout left on disk
FAIL: read-only output, failing run: checkout left on disk
FAIL: read-only output, interrupted: checkout left on disk
FAIL: cleanup failure: exit 0, want 1
```

After the fix: `95 checks passed, 0 failed` under bash 3.2.57 and 5.3.20. The full `ci-local` log for the pushed head is on PR #12.

That pre-fix run used the old script, so it probably left a few fixture checkouts (`tmp.*/merge`) in the macOS system temp directory. I did not remove them.

## Proposals

- Contract title, objective and non-goals still describe the pre-amendment fallback ("merge without waiting", required checks as a non-goal). The executive may want to tidy them.
