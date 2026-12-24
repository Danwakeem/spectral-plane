---
id: T-0259
title: "A comment that re-runs a pull request's failed checks, once"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-025]
risk: boundary
---

# T-0259: a comment that re-runs a pull request's failed checks, once

## Objective

The executive cannot re-run a failed CI job: the Claude GitHub App's access to this repository does not include writing to Actions (the re-run call answers 403). Today the founder presses re-run by hand (#294, #313). The founder asked for this to be written up: a workflow in the repository that re-runs the failed jobs of a pull request's `work-check` run when the repository's owner comments `/rerun-failed` on that pull request. The executive's comments are posted as the owner's account, so it can then ask for the one re-run its rules allow.

This is a CI change with a write permission on a **public** repository, so the founder merges it.

## Scope

Amended by the executive after review round 1: the command is the comment's first line, because the executive's comments carry a footer.

1. `.github/workflows/rerun.yml`:
   - `on: issue_comment`, `types: [created]`. (This event runs the workflow file of the default branch, never a pull request's; say so in a comment in the file.)
   - One job, which runs only when all hold, checked in the job's `if:` so nothing starts otherwise: the comment is on a pull request; `github.event.comment.author_association == 'OWNER'`; the comment's first line is exactly `/rerun-failed` (the body is the command alone, or starts with the command followed by a line ending, `\n` or `\r\n`; anything before it, or other characters on that line, starts nothing).
   - `permissions:` exactly `actions: write` and `pull-requests: read` (plus `contents: read` only if a checkout is used). No environment, no secret other than the workflow's own token (`github.token`).
   - It finds the pull request's head commit, then the latest `work-check` workflow run for that commit whose event is `pull_request` and whose workflow file is `.github/workflows/work-check.yml`; it re-runs that run's failed jobs **only if** the run is completed, its conclusion is `failure`, and its `run_attempt` is 1. Otherwise it does nothing and says why in the job log (already re-run once; not failed; still running; none found). It never touches `deploy` or `infra` runs, or a run on `main`.
   - Nothing from the comment, the pull request's title, body or branch name is interpolated into a shell line: values reach the script through `env:` only, and the pull request's code is never checked out or executed. If the logic lives in a script under `scripts/`, the checkout is of the default branch at its own commit (the event's default), with no `ref:` from the event.
   - `concurrency` per pull request, so two comments at once cannot both pass the `run_attempt` check.
2. The logic as a script, `scripts/rerun-failed` (Bash, `gh` and `jq`; repository tooling rules in `AGENTS.md`), with `scripts/rerun-failed.test.sh` on its main path using a stand-in `gh`: re-runs when failed on attempt 1; refuses on attempt 2; refuses when the latest run passed or is in progress; ignores a `deploy` or `infra` run and a `push` run; picks the latest of several runs.
3. `scripts/deploy-guard` (+ test): it already refuses `pull_request_target`, `workflow_run`, environments, secrets and `wrangler` in other workflows; read those rules and make sure the new file passes them **without loosening any**. Add a rule for this file: its `permissions` are exactly the ones above, its trigger is exactly `issue_comment`, and no other workflow may hold `actions: write`.
4. `work/README.md` (the CI section): how to ask for a re-run, that it works once per run, and that it is for a failure whose cause is known not to be the pull request's (LES-047, LES-048). `AGENTS.md` is not edited.

Out of scope: re-running anything but `work-check`; any automatic re-run; changing `work-check.yml`, `deploy.yml` or `infra.yml`.

## Acceptance criteria

1. `scripts/deploy-guard` and its test pass; a copy of the workflow with a wider `permissions` block, with `pull_request_target`, with another trigger added, or with `actions: write` in another workflow is refused.
2. `bash scripts/rerun-failed.test.sh` passes the cases in scope 2.
3. `shellcheck` clean on the new scripts if available; `scripts/work-check lint`; `npm run check` unaffected.
4. `result.md` says, with GitHub's documentation read today and marked verified or not: that `issue_comment` runs the default branch's workflow; that the workflow token with `actions: write` may call "re-run failed jobs"; whether a re-run started this way is attributed and limited as expected; and what cannot be tested before merge (the workflow itself runs only once it is on `main`), with the exact first-use check for the founder.

## Threat model

- **A public repository: anyone can comment.** Only the owner's comments count (`author_association == 'OWNER'`), decided in the job's `if:` from the event, not from text. A comment's text is never executed.
- **The token.** `actions: write` could cancel or re-run workflows; it cannot push, merge, or read secrets. The job uses it for one call, on one run, of one named workflow, on a pull request, and never on `deploy` or `infra`.
- **A re-run executes the pull request's workflow at the same commit** it already ran at: nothing new is run that had not run before.
- **Mechanical limit.** Once per run (`run_attempt` 1 only), so "one re-run at most" does not depend on anyone's restraint.
- **Not weakened:** required checks, the review gate and who may merge are unchanged; a re-run that fails again stays red.

## Budget / stopping condition

Stop and report if the deploy guard's existing workflow rules cannot be met without loosening one, or if GitHub's documentation says the workflow token cannot re-run a run.

Review rounds: 2
