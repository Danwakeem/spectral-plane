---
task: T-0003
reviewer: reviewer
verdict: fail
---

## Criteria

Reviewed `9e01dcf` on `t-0003-ci-work-check`. `git pull --ff-only` reported “Already up to date”; `git status --short --branch` showed a clean branch before review. `git diff origin/main...HEAD` contains six files, and `git diff --check origin/main...HEAD` was clean. The only change to this task's contract is `status: ready` → `status: in-review`.

1. **Both runners: pass on push.** `gh run view 46932794085 --json event,headSha,conclusion` returned `push`, `9e01dcf47fceed959c9de3db9443e8be63af3e24`, `success`. The job logs show lint passing on both runners, plus `155 checks passed, 0 failed` on Ubuntu Bash 5.3.9 and macOS Bash 3.2.57 (both default Bash and `/bin/bash`). Locally, `/bin/bash scripts/work-check.test.sh` (3.2.57) and `bash scripts/work-check.test.sh` (5.3.20) each passed 155 checks; `lint` reported `3 task(s) ok` under both shells.
2. **Broken contract fails lint: pass.** Removed `## Scope` from a scratch copy and ran `scripts/work-check lint <scratch>/broken` via both shells: exit 1, `T-0003-a/contract.md: missing heading '## Scope'`. The workflow invokes lint directly (`.github/workflows/work-check.yml:24–27,32–37`), so that status fails the step.
3. **ShellCheck: pass.** Ran the upstream v0.11.0 macOS ARM64 binary from scratch, without installing it: `shellcheck-v0.11.0/shellcheck scripts/*` returned 0 with no findings. `gh run view 46932794085 --log` also shows Ubuntu running `shellcheck scripts/*` with v0.11.0 and no findings. Inline suppressions explain the literals and the trap expansion (`scripts/work-check.test.sh:186,399`; `scripts/work-check:252`).
4. **T-0001 review notes: pass.** In scratch, ran the current suite against `git show origin/main:scripts/work-check` and reverted only the summary wording in the scratch suite (`$passed checks passed` → `$passed passed`). Both shells exited 1: tilde-only heading got exit 0 instead of 1, BOM and regular-file DIR diagnostics were missing, and `summary must count checks, not tests` failed. On the current code all pass (criterion 1; assertions at `scripts/work-check.test.sh:201,226,310–316`).
5. **Contract integrity: named fixtures pass; broader scope fails; PR execution pending CI (outage).** The four required fixtures are present (`scripts/work-check.test.sh:377–414`) and passed independently in scratch. The guard incorrectly allows an edit to the last non-status line's terminator (see blocking issue). The workflow is wired for `pull_request` (`.github/workflows/work-check.yml:3–5,19–22,45–47`), and its exact invocation passed locally on the actual PR merge ref at depth 2. `gh run list --workflow work-check.yml --event pull_request --json databaseId,event,headSha,status` returned `[]`.
6. **PR checks and worker merge: pending CI (outage), not merged.** `gh pr view 4` showed `OPEN`. `gh pr checks 4` lists two green jobs, but both link to push run `46932794085`, not to PR-event evidence. The worker should wait for a passing verdict and green PR-event checks before merging (`work/README.md:43–48`).

## Adversarial checks

For each row, created a fresh `mktemp -d` scratch repository, committed a copy of the task contract at `work/tasks/T-0003-a/contract.md`, tagged it `base`, committed the indicated change, and ran both `/bin/bash "$script" contract-diff "$ref"` and `bash "$script" contract-diff "$ref"`. Results matched across Bash versions. `contract.md` below is shorthand for that full path, which the command printed.

| Change | Exit and diagnostic |
| --- | --- |
| Status value only | 0; `1 contract(s) unchanged since base apart from status` |
| Rewrite first acceptance criterion | 1; `contract.md:34: changed` |
| Append spaces to `## Rationale` | 1; `contract.md:14: changed` |
| Convert just the non-status rationale text line to CRLF | 1; `contract.md:14: changed` |
| Move the frontmatter status line below `objective` | 1; `contract.md:4: changed` |
| Duplicate the frontmatter status line | 1; `contract.md:5: changed` |
| Rename the contract's task directory | 1; `contract.md:1: deleted or renamed` |
| Delete the contract | 1; `contract.md:1: deleted or renamed` |
| Add a non-contract `result.md` under the existing task | 0; `1 contract(s) unchanged` |
| Add a new task contract | 0; `1 contract(s) unchanged` |
| Use `no-such-ref` as base | 2; `not a commit: 'no-such-ref' (is it fetched?)` |
| Remove only the contract's final LF | **0 (expected 1)**; `1 contract(s) unchanged` |
| Change `## Changes` text to an executive amendment note | 1; `contract.md:49: changed` |

**PR base and shallow checkout:** In two scratch repositories, fetched `refs/pull/4/merge` with `git fetch --depth=1` and `git fetch --depth=2`, respectively, and checked out `FETCH_HEAD`. Both reported `git rev-parse --is-shallow-repository` → `true`. At depth 1, `git rev-parse --verify HEAD^1` failed and the guard returned 2 (`not a commit: 'HEAD^1'`). At the configured depth 2, merge commit `1122587` had first parent `c153b5d` (remote `main` tip) and second parent `9e01dcf` (PR head), independently confirmed by `git ls-remote origin`. The guard returned 0 (`4 contract(s) unchanged since HEAD^1 apart from status`) under both shells. Lint and both suites also passed from that checkout.

## Alignment

- **AP-017 / AP-007:** The workflow turns recurring review into deterministic checks with behavioral fixtures and actionable diagnostics. The final-LF false negative is the exception to the documented comparison rule.
- **AP-024:** Both hosted runners and independent testing improve confidence. A green push run is not proof of a green PR run; the worker retains merge responsibility.
- **AP-025:** The [public GitHub repository API](https://api.github.com/repos/Danwakeem/spectral-plane) returned `visibility: public`. The workflow uses only `ubuntu-latest` and `macos-latest` (`.github/workflows/work-check.yml:15–16`), which are standard hosted runners; [GitHub's billing docs](https://docs.github.com/en/billing/concepts/product-billing/github-actions) confirm these are free for public repos. No repository administration or paid runner changes appear in the diff.

## Blocking issues

- **`contract-diff` misses a non-status edit at EOF.** From a base contract ending with LF, rewrite the working copy using `awk 'NR>1 {printf "\n"} {printf "%s", $0}'` on the saved base file, then commit. `git diff base -- work/tasks/T-0003-a/contract.md` shows the `None.` line replaced with a line marked `\ No newline at end of file`; `contract-diff base` returns 0 without a line diagnostic on both Bash versions. `mask_status` reconstructs all lines with `awk print` (`scripts/work-check:228–233`), losing that difference before comparison. I interpret “changed in any line other than `status:`” (contract line 27) literally, consistent with Git reporting this as a changed non-status line. Preserve the distinction and add a regression fixture.

The missing PR-event run is **pending CI (outage)**, not an implementation failure; it remains a pre-merge gate.

## Suggestions

- **Limit (a), non-blocking for this scope:** The unmodified guard checks contract edits, but the default PR merge checkout executes the PR's copy of the workflow and script (`.github/workflows/work-check.yml:19–22,45–47`). A PR can weaken its own check. Treat this as a review check, not a tamper-resistant enforcement boundary; independently review edits to either file. Branch protection and required checks are expressly out of scope (contract lines 29–31).
- **Limit (b), non-blocking for this scope:** The executive amendment fixture failed at line 49, as the contract's actor-independent comparison rule requires (line 27). This conflicts with the normal pathway for documented executive amendments, not with the stated acceptance criteria. Have the executive decide how to deliver authorized amendments rather than letting assignees exempt themselves.
- Clarify in `work/README.md:47–48,81` that both jobs must be green on a **PR-event** run: `gh pr checks 4` currently looks green with only a push run.
