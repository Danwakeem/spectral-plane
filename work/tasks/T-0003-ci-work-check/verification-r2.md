---
task: T-0003
reviewer: reviewer
verdict: fail
---

## Criteria

Round 2, reviewed `1de1b64`. `git pull --ff-only` reported “Already up to date”; `git status --short --branch` was clean before review and `git diff --check 72caa53...HEAD` was clean. Reviewed that revision diff and carried forward unchanged findings from `verification-r1.md`.

1. **Both runners: fail on push.** `gh run view 46933335025 --json event,headSha,conclusion` returned `push`, `1de1b64ae883ffafe0b17aa4097f62f69452787b`, `failure`. The logs show Ubuntu Bash 5.3.9 and macOS Bash 3.2.57 each passed lint and 168 checks; Ubuntu failed ShellCheck. Locally, `/bin/bash scripts/work-check.test.sh` (3.2.57) and `bash scripts/work-check.test.sh` (5.3.20) each reported `168 checks passed, 0 failed`; `lint` returned `3 task(s) ok` under both.
2. **Broken contract fails lint: pass, unchanged.** Round 1's scratch fixture missing `## Scope` returned 1 under both shells (`verification-r1.md`, criterion 2). This revision does not change lint or its workflow step.
3. **ShellCheck: fail.** `gh run view 46933335025 --log-failed` shows two unsuppressed SC2094 findings at `scripts/work-check:248` and exit 1. Running the upstream v0.11.0 binary from scratch as `shellcheck scripts/*` independently returned the same findings and exit 1.
4. **T-0001 review notes: pass, unchanged.** The fixes and fixtures are unchanged; the fail-before run is recorded in `verification-r1.md`, criterion 4, and the current suite passes both shells.
5. **Contract guard: original blocker fixed; named fixtures pass; NUL diagnostic still points to the wrong line. PR execution: pending CI (outage).** The old-version and independent checks below confirm the final-LF, NUL, CRLF, trailing-space and status-only behavior. On a scratch merge of local `origin/main` and `1de1b64`, the exact PR step `bash scripts/work-check contract-diff HEAD^1` and its `/bin/bash` equivalent both returned 0 (`4 contract(s) unchanged since HEAD^1 apart from status`). The fetched GitHub merge ref still pointed to revision 1 (`git show -s --format='%h %p' HEAD` → `1122587 c153b5d 9e01dcf`); I did not count it as revision-2 evidence.
6. **PR checks and worker merge: pending CI (outage), not ready to merge.** `gh run list --workflow work-check.yml --event pull_request --json databaseId,event,headSha,status` returned `[]`; `gh pr checks 4` showed the failed Ubuntu push job and passed macOS push job, not a PR run.

## Adversarial checks

Created fresh repositories under `mktemp -d`, committed the base and the one indicated mutation, then ran `contract-diff base` from each with both reviewed Bash versions. All outcomes matched. File diagnostics used `work/tasks/T-0003-a/contract.md`.

| Change | Result on both shells |
| --- | --- |
| Remove final LF from line 49 (`None.`) using the round-1 `awk` reproduction | Exit 1; `contract.md:49: changed` |
| Add final LF to the same line in a base that lacks it | Exit 1; `contract.md:49: changed` |
| Insert `\000hidden` immediately after the criteria text on line 34 | Exit 1; `contract.md:1: contains a NUL byte; contracts must be plain text` |
| Change only non-status line 14 from LF to CRLF | Exit 1; `contract.md:14: changed` |
| Append spaces to non-status line 14 | Exit 1; `contract.md:14: changed` |
| Change only the status, with both copies ending in LF | Exit 0; `1 contract(s) unchanged since base apart from status` |
| Change only the status, with neither copy ending in LF | Exit 0; same diagnostic |

**Fail-before check:** Copied the current suite to scratch and saved `git show 72caa53:scripts/work-check` beside it as `work-check`. Both Bash runs exited 1 (`161 checks passed, 7 failed`). Both final-LF fixtures and the inline NUL fixture unexpectedly returned 0 on that old code; the appended-NUL fixture failed its required diagnostic check. CRLF and trailing whitespace were already rejected by the old script and the new fixtures preserve that behavior.

## Alignment

- **AP-017 / AP-007:** The new fixtures reproduce real failures, and the original LF defect is fixed. The hard-coded NUL line number (`scripts/work-check:274–275`) is not actionable when the offending byte is elsewhere.
- **AP-024:** `work/README.md:48` now explicitly requires a passing PR-event run, not just green push checks. The workflow and round-1 design-limit assessment are unchanged.
- **AP-025:** No change to runner selection, repository settings or billing scope; the workflow still uses only standard hosted runners (`.github/workflows/work-check.yml:15–16`).

## Blocking issues

1. **Ubuntu CI fails ShellCheck.** `has_nul` triggers SC2094 at `scripts/work-check:248` (runner `46933335025` and local v0.11.0, both exit 1). The command reads the file twice, so this may be a false positive, but the contract requires clean ShellCheck or a justified inline suppression.
2. **NUL rejection names the wrong line.** The independent line-34 fixture was correctly rejected, but the diagnostic names line 1 on both shells because `scripts/work-check:275` hard-codes `:1`. This is a known in-file edit, not a missing-file diagnostic; contract line 27 requires the guard to name the changed line.

The hosted PR-event run remains **pending CI (outage)**, not an implementation failure.

## Suggestions

None beyond the blockers. The two design limits remain documented in `verification-r1.md` and were not re-reviewed.
