---
task: T-0005
reviewer: independent reviewer
verdict: pass
---

## Criteria

- **AC1–2 / no regressions — pass.** `git pull --ff-only` left HEAD at `00989e9`; `git diff --exit-code 85c7293 HEAD` confirmed identical content. I ran `scripts/ci-local.test.sh`, `scripts/work-check.test.sh`, and `scripts/ci-local` under `/bin/bash` 3.2.57 and PATH `bash` 5.3.20. Both fixture suites exited 0 under both versions (95 and 168 checks, respectively); both full runs exited 0 with five PASS lines, using `origin/main` at `93ad9e8` and ShellCheck 0.11.0.
- **AC3 / read-only checkout leak — pass.** In independent scratch repos a test made a read-only directory and a separate mode-000 directory containing files. The normal run exited 0; a failing test exited 1; SIGINT to the runner's process group during `exec sleep 30` exited 130. After each run the actual checkout path and its parent were absent, only the original worktree remained registered, and the original checkout was clean. A scratch `rm` shim that refused to remove only the `ci-local.*` parent instead gave `FAIL: cleanup: could not remove the temporary checkout`, a final `ci-local: FAIL`, and exit 1. I removed the intentionally retained directory after the check.
- **AC4–5 — unchanged from round 1.** `git diff 02c39e1..HEAD -- .github/workflows/work-check.yml` was empty. The workflow still delegates the checks to `scripts/ci-local --no-merge` (`.github/workflows/work-check.yml:18–30`). The outage procedure (`work/README.md:45–59`) was not changed in revision 2.
- **AC7 / push base — pass locally.** I ran `scripts/ci-local --no-merge` on detached HEADs with a fake `origin/main`, setting the GitHub event/ref variables as follows:

  | Context | Verified guard base | Output |
  | --- | --- | --- |
  | `pull_request`, synthetic merge | `HEAD^1` | Exit 1, `FAIL  5 contract-diff` |
  | `push`, `GITHUB_REF_NAME=main` | `HEAD^1` | Exit 1, `FAIL  5 contract-diff` |
  | `push`, feature branch diverged from main with an earlier contract edit | `git merge-base HEAD origin/main` | Exit 1, `FAIL  5 contract-diff` |
  | `push`, non-main branch at main's tip after a main-only contract edit | `HEAD` (the merge-base) | Exit 0, `PASS  5 contract-diff` |

- **AC6 / hosted observation — pending at review.** `gh pr view 12 --json headRefOid,statusCheckRollup` showed the expected check names at `00989e9`; one Ubuntu check had passed and other runs were queued or in progress. This verdict does not depend on hosted results and does not attest to merge readiness.

## Adversarial checks

I used a `TMPDIR` containing a space in the independent fixtures and checked for the actual checkout path, not just Git registration. `find "$scratch" -type d -name 'ci-local.*'` found no leftover checkout directories; the before/after lists of system `TMPDIR` directories matching `tmp.*` or `ci-local.*` were identical. The parent repo's `git worktree list --porcelain` was unchanged, and `git diff --check origin/main...HEAD` was clean.

## Alignment

The same script still serves local runs and the workflow (AP-017, AP-009). Context-based guard selection and a nonzero result on failed cleanup make local results actionable (AP-007, AP-011). The founder-only outage handoff remains unchanged (AP-024 and the executive amendment).

## Blocking issues

None. Both round 1 blockers are closed.

## Suggestions

- The forced cleanup failure log contains both `ci-local: PASS` and a later `ci-local: FAIL` (`scripts/ci-local`, inner summary followed by the outer EXIT trap). The exit status and last line are correct; a single final verdict would make pasted outage logs clearer.
