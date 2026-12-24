# T-0259 result: `/rerun-failed` re-runs a pull request's failed checks, once

No stopping condition was met: the deploy guard's workflow rules hold the new file with none loosened, and nothing read today says the workflow token cannot re-run a run.

## What was built

| File | What |
| --- | --- |
| `.github/workflows/rerun.yml` | `issue_comment` `created`; one job; `actions: write`, `contents: read` (for the checkout of the script), `pull-requests: read`; `github.token` only; checkout pinned by hash, no `ref:`, no persisted credentials; values reach the script through `env:` |
| `scripts/rerun-failed` | Decides and, at most, makes one `POST …/rerun-failed-jobs` |
| `scripts/rerun-failed.test.sh` | 16 checks with a stand-in `gh` |
| `scripts/deploy-guard` (+ test) | The new rules below |
| `work/README.md` | "Re-running a failed check", under CI |

## One difference from the contract's wording

The contract asks for the job's `if:` to check that the body, trimmed, is exactly `/rerun-failed`. GitHub expressions have no trim function, and compare strings ignoring case. So the `if:` accepts exactly three bodies: the command alone, with a final `\n`, or with a final `\r\n` (any case). A comment with spaces or blank lines around the command starts nothing. The script then compares the trimmed body exactly, case included. The job is therefore never started by anything wider than the contract says, apart from another capitalisation, which the script refuses.

## How the script decides

1. The comment, trimmed, is exactly `/rerun-failed`; otherwise nothing.
2. Reads the pull request's head commit.
3. Lists `work-check.yml` runs for that commit with event `pull_request`; checks event, commit and workflow path again; takes the highest `run_number` (GitHub documents no order).
4. Re-runs only if that run is `completed`, `failure`, `run_attempt` 1. Otherwise it logs why and exits 0. A read or a refusal that fails exits 1.

## Deploy-guard rules

No existing rule changed. `rerun.yml` also passes the rules for other workflows (no environment, secret, wrangler or local `uses:`) and the OpenTofu rule.

| Rule | Failing cases in `deploy-guard.test.sh` |
| --- | --- |
| `rerun.yml` is exactly its required content (comments and blank lines aside) | a further permission; `contents: write`; `write-all`; job-level permissions; `pull_request_target`; `workflow_dispatch` added; `edited` comments; the owner check removed; a `ref:` from the event; the comment on the `run:` line |
| No other workflow (besides the pinned `deploy.yml` and `infra.yml`) holds `actions: write` | block, quoted, inline map, `write-all`, value on the next line, anchor, on a job |
| Those other workflows have a top-level `permissions` block (else they get the repository's default) | the block removed |

`actions: read` elsewhere passes. The last row goes a little beyond the contract; `work-check.yml` already meets it. The expected check count went from 679 to 698.

## GitHub documentation, read 2026-12-24

**Verified**

- `issue_comment` runs only if the workflow file is on the default branch; `GITHUB_SHA` is the default branch's last commit and `GITHUB_REF` the default branch. Pull request comments are told apart by `github.event.issue.pull_request`. (events-that-trigger-workflows)
- `POST /repos/{owner}/{repo}/actions/runs/{run_id}/rerun-failed-jobs` needs Actions **write** and works with GitHub App installation tokens (permissions-required-for-github-apps); `github.token` is such a token (contexts). Listing a workflow's runs needs Actions read; getting a pull request, Pull requests read.
- Unlisted permissions are `none` (workflow-syntax).
- A re-run uses the privileges of the actor who triggered the original run, and the same `GITHUB_SHA` and `GITHUB_REF`; possible for 30 days; at most 50 per run (re-run-workflows-and-jobs). So a fork's run keeps its read-only token.
- `author_association` values include `OWNER` (REST issue comments).
- Expressions compare strings ignoring case, and have no trim function in their list (expressions).
- A concurrency group keeps one pending run by default; a newer one replaces it (workflow-syntax).

**Not verified**

- That a re-run asked for with `GITHUB_TOKEN` succeeds in this repository. The permission table allows it; no page read says it in those words. The rule that events from `GITHUB_TOKEN` start no new runs is about events; no page read says whether it touches re-runs.
- Who the run shows as having re-run it (expected `github-actions[bot]`; `github.actor` stays the original one).
- That the owner's comments carry `OWNER` here (the task's premise; the definition of the value was not found).
- That a job skipped by its `if:` takes no place in a job-level concurrency group. Were it otherwise, an unrelated comment could replace a waiting request; comment again.
- The `@ref` suffix some API answers put on a run's `path` (the script strips it if present).

## What cannot be tested before merge

The workflow runs only once it is on `main`. Before then: the expression in `if:`, the token's right to re-run, the checkout and the script against the real API. The stand-in `gh` covers the script's decisions only.

**First-use check, after the merge.** On the next open pull request:

1. On a pull request whose `work-check` passed, comment `/rerun-failed`. In Actions, the `rerun` run should be green and its log say `nothing re-run: the run did not fail`. This proves the trigger, `if:`, checkout and reads.
2. On the next pull request whose `work-check` fails for a cause that is not its own, comment `/rerun-failed`. The log should say `asked GitHub to re-run…` and that `work-check` run should show attempt 2. This proves the write.
3. If attempt 2 fails, comment again: `the run was already re-run; once is the limit`.

A `HTTP 403` at step 2 would mean the premise is wrong: report it, and add no other token.

## Notes

- A comment made as `spectral-plane-agents[bot]` (`scripts/agent-gh`) is not the owner's and does nothing.
- Two pull requests with the same head commit share the lookup: the latest `work-check` run of that commit is the one judged.
- This adds a workflow with a write permission: the founder merges it (contract), whatever the gate prints.

## Checks

| Check | Result |
| --- | --- |
| `bash scripts/rerun-failed.test.sh` | 16 passed, 0 failed |
| `bash scripts/deploy-guard.test.sh` | 698 passed, 0 failed |
| `bash scripts/infra-guard.test.sh` | 160 passed, 0 failed |
| `bash scripts/shadowing.test.sh` | 50 passed, 0 failed |
| `scripts/deploy-guard`, `scripts/infra-guard` | ok |
| `shellcheck` | clean on the files changed; `shellcheck scripts/*` reports two SC2115 warnings in `agent-identity.test.sh` and `deploy-rollback.test.sh`, which this task did not touch (this machine's version) |
| `npm run check` | passed (no TypeScript changed) |
| `scripts/work-check lint` | passed |
