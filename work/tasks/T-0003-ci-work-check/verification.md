---
task: T-0003
reviewer: reviewer
verdict: pass-with-notes
---

## Criteria

Round 3 (LES-004), reviewed `99f5b22`. `git pull --ff-only` reported “Already up to date”; the worktree was clean before review. Inspected `git diff e98fd2e...HEAD`; `git diff --check origin/main...HEAD` was clean.

- **(a) SC2094: pass.** At `scripts/work-check:248–249`, `<"$1"` opens the contract for input to `tr`; `tr` writes only to the pipe. `cmp -s - "$1"` reads the pipe and separately opens the contract for input. Neither process writes to the contract, so there is no read/write race within this pipeline. The inline suppression is justified. As in round 2, ran the upstream v0.11.0 binary from scratch as `shellcheck scripts/*`: exit 0, no findings.
- **(b) NUL diagnostic: pass.** Repeated the round-2 fixture with a NUL and following text on line 34. Both Bash versions returned 1 and printed `work/tasks/T-0003-a/contract.md: contains a NUL byte; contracts must be plain text`. No incorrect line number. Both NUL fixtures assert the file-level message (`scripts/work-check.test.sh:429,433`).
- **(c) Regressions: pass.** `/bin/bash scripts/work-check.test.sh` (3.2.57) and `bash scripts/work-check.test.sh` (5.3.20) each reported `168 checks passed, 0 failed`, exit 0. An independent committed status-only change also passed under both shells (see below).
- **Hosted CI:** `gh run view 46933616104 --json headSha,event,conclusion,status` returned `99f5b22c38fa8192b08c047ccaa4430df4f4ef14`, `push`, `success`, `completed`; `gh pr checks 4` showed both jobs passed in that push run. Hosted PR-event execution and worker merge remain **pending CI (outage)**: `gh run list --workflow work-check.yml --event pull_request --json databaseId,event,headSha,status` returned `[]`. Do not merge on push results alone (`work/README.md:43–48`).

## Adversarial checks

Used fresh `mktemp -d` repositories and committed each mutation against a tagged base. Ran `contract-diff base` on both shells. The line-34 NUL fixture gave the diagnostic above. Changing only frontmatter `status:` from `in-review` to `in-progress` returned 0 and `1 contract(s) unchanged since base apart from status`, both when the base and changed copy had a final LF and when both lacked it.

## Alignment

The narrowly scoped changes retain deterministic coverage (AP-017) and replace a misleading location with an accurate file-level diagnostic (AP-007). Independent verification and both hosted push jobs passed; AP-024's PR-event gate remains pending. The runner configuration is unchanged (AP-025).

## Blocking issues

None in the reviewed changes. Hosted PR checks remain a pre-merge gate.

## Suggestions

- In a follow-up, qualify the `file:line` statement in `work/README.md:73`: NUL-containing input is rejected at file level. This matches `scripts/work-check:276` and does not affect the guard's ability to reject the edit.
