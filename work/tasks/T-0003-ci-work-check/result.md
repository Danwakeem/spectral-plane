---
task: T-0003
author: worker
---

## Summary
Added a CI workflow, the `work-check contract-diff BASE_REF` guard, the three T-0001 review-note fixes and shellcheck fixes. PR: https://github.com/Danwakeem/spectral-plane/pull/4

Files changed:
- `.github/workflows/work-check.yml` (new)
- `scripts/work-check`
- `scripts/work-check.test.sh`
- `work/README.md` (tooling and CI docs; the "Before CI exists" green rule now says every CI check must pass)
- `work/tasks/T-0003-ci-work-check/` (`result.md`, status line)

## Acceptance criteria
1. **Workflow passes on both runners: met for push runs.** Runs 46931233624 (`13f4745`) and 46931381847 (`3de73af`):
   ```text
   ubuntu: GNU bash 5.3.9; 3 task(s) ok; 155 checks passed, 0 failed; shellcheck 0.11.0 clean
   macos:  GNU bash 3.2.57; 3 task(s) ok; 155 checks passed, 0 failed (default bash and /bin/bash)
   ```
2. **Broken contract fails `lint`: met.** The `rejects` fixtures (rules 1-6, plus the new tilde-fence and BOM cases) build broken contracts in `mktemp -d` and assert exit 1 with file and message. The workflow runs `lint` as a step, so exit 1 fails the job.
3. **Shellcheck clean: met.** `shellcheck scripts/*` passes on Ubuntu. The first run found SC2034, SC1007 and SC1010, which are fixed in code. SC1003 and SC2016 in the test suite are intentional literals, suppressed inline with reasons.
4. **Review notes have fail-before tests: met.** Tilde fences, BOM and DIR-is-a-file errors, and "checks passed" wording. With the new tests run against the old script (and the old summary wording):
   ```text
   FAIL: rule 6 heading only inside tilde fence: exit 0, want 1
   FAIL: BOM: output lacks '...: starts with a UTF-8 byte order mark (BOM); save it without one'
   FAIL: lint DIR is a file: output lacks 'not a directory: ...'
   FAIL: board DIR is a file: output lacks 'not a directory: ...'
   FAIL: summary must count checks, not tests
   ...
   work-check tests (bash 3.2.57(1)-release): 126 passed, 29 failed
   ```
   The other failures are the `contract-diff` tests, as the command did not exist.
5. **`contract-diff` fixtures and CI step: fixtures met; see Limitations for the CI step.** Temporary git repos cover status-only (pass), criteria edit (fail, file:line), new contract (pass) and deleted contract (fail). They also cover uncommitted edits, a `status:` line added in the body, a removed last line, renamed directory, symlink replacement, two violations and usage errors. The workflow step runs `contract-diff HEAD^1` on `pull_request` events, where `HEAD^1` of the checked-out merge commit is the PR base.
6. **PR passes all checks and is merged by the worker: pending** verification and merge.

## How to verify
```bash
bash scripts/work-check.test.sh
/bin/bash scripts/work-check.test.sh
scripts/work-check lint
scripts/work-check contract-diff "$(git merge-base origin/main HEAD)"
gh pr checks 4
gh run list --branch t-0003-ci-work-check   # expect push AND pull_request events
```
Local output:
```text
work-check tests (bash 3.2.57(1)-release): 155 checks passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 155 checks passed, 0 failed
work-check: 3 task(s) ok
work-check: 3 contract(s) unchanged since dd53778be1b2d1ced478220cda064b9d74d3cb36 apart from status
```

## Limitations and follow-ups
- **The contract guard has not yet run in CI.** PR #4 got only `push` runs: none for `pull_request` on open, on two later pushes or on close and reopen (checked up to `3de73af`). githubstatus.com reports an Actions major outage and degraded webhooks from 2026-12-02 16:26 UTC, the likely but unproven cause. `gh pr checks` can therefore look green without the guard. Do not merge until a `pull_request` run has passed on both runners.
- The guard runs the PR's own copy of the workflow and script, so a PR can weaken it. Reviewers must inspect changes to either. Without required checks (founder approval needed), a red check does not technically block a merge.
- The first macOS job failed after 15 minutes because no hosted runner acquired it (see the outage above). Later runs passed.
- Shellcheck was not run locally (not installed). CI uses the runner's version, which is not pinned.
- `actions/checkout` is pinned to the major tag `v7`, not a commit SHA.
- Cost: the repository is public (`gh repo view`) and only standard hosted runners are used.

## Proposals
- Any edit to an existing contract fails the guard, including an executive's scope change with a `## Changes` note, which the work-contract skill allows. The executive should decide how such changes are delivered.
- A `gh api` call was denied by the harness permission rules during CI diagnosis; `gh run view` was sufficient once the run finished.

## Revision 2
Fixes the blocker in `verification-r1.md`. Counts and local output above describe revision 1.

- `contract-diff` now fails when a final newline is removed or added (awk had hidden the difference).
- A related bypass found while fixing: text hidden after a NUL byte also passed. Contracts containing NUL bytes are now rejected.
- CR and trailing-whitespace changes on non-status lines were already detected; they now have fixtures.
- Reviewer suggestion applied: `work/README.md` says "green" requires a passing `pull_request` run. The two design limits go to T-0005 (executive decision).

Regression checks against the unfixed script (bash 3.2 and 5.3 alike):
```text
FAIL: final newline removed: exit 0, want 1
FAIL: final newline added: exit 0, want 1
FAIL: NUL byte added: output lacks '...:1: contains a NUL byte'
FAIL: text hidden after a NUL byte: exit 0, want 1
work-check tests: 161 checks passed, 7 failed
```
After the fix:
```text
work-check tests (bash 3.2.57(1)-release): 168 checks passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
```
Not yet verified in CI (GitHub Actions outage), including shellcheck on this change. A passing `pull_request` run is still required before merge.

## Revision 3
Fixes only the two blockers in `verification-r2.md`.

- SC2094 on `has_nul` is a false positive (`tr` and `cmp` only read the file); suppressed inline with that justification.
- The NUL diagnostic now names the file without a line number; both NUL fixtures assert this.
- `work/README.md` still says `contract-diff` names `file:line`; NUL rejection is an exception, left unchanged under the executive's scope limit.

```text
work-check tests (bash 3.2.57(1)-release): 168 checks passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
```
Shellcheck was not run locally. A clean shellcheck and a passing `pull_request` run are still required before merge.
