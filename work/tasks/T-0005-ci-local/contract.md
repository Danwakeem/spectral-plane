---
id: T-0005
title: Add scripts/ci-local so CI runs identically on GitHub and locally, with an outage fallback for merges
status: in-progress
objective: INIT-001
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-024, AP-011, AP-007, AP-009]
---

## Objective
One command, `scripts/ci-local`, runs exactly the checks the GitHub workflow runs. The workflow calls the same script, so the two can't drift. When GitHub Actions doesn't produce a run, agents run it locally on the PR merged with `main`, post the log on the PR, and merge without waiting.

## Rationale
The founder asked not to stall on GitHub Actions outages (2026-12-02), which happen frequently. T-0003 was merged on a manually assembled local run (evidence: PR #4, comment 7355230048). This task makes that procedure deterministic and repeatable.

## Relevant decisions
- AP-017: convert repeatable verification into deterministic scripts; avoid recurring token costs.
- AP-024: agents implement, verify, merge and deploy autonomously; confidence comes from automated checks and independent verification.
- AP-011: fast local feedback; avoid unnecessary dependence on remote environments.
- AP-007: explicit, deterministic tools with actionable errors.
- AP-009 (by analogy): one canonical implementation and thin adapters, so the GitHub workflow and local runs share one script.
- FDN-001: agents own their PRs and merge when everything is green.

## Scope
- `scripts/ci-local [--base REF] [--no-merge]`, portable Bash (macOS bash 3.2 and Linux bash 5; see AGENTS.md):
  - Default mode: create a temporary git worktree at `--base` (default `origin/main`), merge the current `HEAD` into it with `--no-ff`, run the checks there, then remove the worktree, including on failure or interrupt (`trap`).
  - `--no-merge`: run the checks on the current tree, with the base for contract-diff being `HEAD^1`. This is what the GitHub workflow uses, since its checkout is already the PR merge commit.
  - Checks, matching the current workflow:
    1. `work-check lint` under the default bash.
    2. The test suite under the default bash.
    3. Lint and tests under `/bin/bash` when it is bash 3.x (macOS). When it isn't, print that the step is not applicable.
    4. `shellcheck scripts/*`.
    5. `work-check contract-diff <base>`.
  - It runs every step even after a failure, prints a header (base SHA, head SHA, merge SHA, bash and shellcheck versions) and a per-step PASS/FAIL/N-A summary, and exits non-zero if any step failed.
  - A required tool that is missing (shellcheck, git) is a **FAIL** with an install hint, never a silent skip.
  - A merge conflict exits non-zero with a clear message naming the conflicting files.
- `.github/workflows/work-check.yml`: replace the inline steps with `scripts/ci-local --no-merge` (keep both runners). Install shellcheck on the macOS runner if it's needed, or mark step 4 not applicable there only if the summary states it explicitly.
- `work/README.md` → Delivery: add the outage procedure (FDN-005, amended 2026-12-02). `main` requires the checks `work-check (ubuntu-latest)` and `work-check (macos-latest)`. Push-triggered runs on the PR head satisfy them, so a broken `pull_request` trigger alone doesn't block a merge. If no passing required checks appear for the PR head within 15 minutes, or githubstatus.com reports Actions as not operational: the assignee runs `scripts/ci-local`, posts the full output as a PR comment, and reports to the executive. The executive logs the outage and asks the founder to merge with the repository-admin bypass. Agents never use `--admin`. Never treat a local pass as overriding a failed GitHub run for the same head.
- **Check names are now a contract:** the workflow must keep producing exactly `work-check (ubuntu-latest)` and `work-check (macos-latest)` (job id `work-check`, matrix `os`). Renaming them would block every merge.
- **Push-triggered runs must include the contract guard:** in push context (no PR merge commit), `--no-merge` compares against the merge-base with `origin/main` (fetch enough history, e.g. `fetch-depth: 0`). In `pull_request` context it uses `HEAD^1` as now. On `main` itself, the guard compares against `HEAD^1`.
- A behavioural test suite for ci-local using temporary git repos.

## Non-goals
- Required status checks on `main` (FDN-005 step 2 is pending a founder decision).
- Docker or Linux emulation locally.
- Guard hardening (running the guard from the base ref; `exec/*` amendments). Those belong to a separate follow-up.

## Acceptance criteria
1. On current `main`, `scripts/ci-local` exits 0 under both `/bin/bash` and `bash`, prints all five steps as PASS (or N/A for step 3 where `/bin/bash` isn't 3.x), and leaves no extra worktrees (`git worktree list` unchanged).
2. Fixture tests show a non-zero exit and a FAIL line naming the step for each of: a lint violation; a failing test; a shellcheck finding; a contract edit beyond `status:`; a merge conflict (with the file named); and shellcheck missing from PATH.
3. An interrupted run (SIGINT during a step) removes its temporary worktree.
4. The GitHub workflow calls `scripts/ci-local --no-merge` and no longer duplicates the steps inline.
5. The outage procedure is documented in `work/README.md` exactly as scoped above.
7. Check names are unchanged, and a push-triggered run on a branch runs contract-diff against the merge-base with `origin/main` and fails on a non-status contract edit (shown by a fixture test; ideally also observed in an Actions push run).
6. This PR is delivered under the delivery rules and passes the required checks. If Actions is down, follow the outage procedure (dogfood).

## Threat model
- **In scope:** drift between local and GitHub checks; a false green from a silently skipped step or missing tool; leftover worktrees or a dirty main checkout; running against the wrong base.
- **Out of scope:** an agent fabricating the posted log. That is a process and trust issue; independent review and the reproducible command mitigate it.

## Reviewer definition of done
Pass if criteria 1–5 hold with your own evidence: run ci-local yourself, inject each failure type into a scratch copy, and check that the workflow file only calls the script. Findings outside the threat model are suggestions, not blockers.

## Dependencies
None. T-0003 is merged.

## Budget / stopping condition
At most 80 agent steps.

## Changes
- 2026-12-02 (executive): the founder made CI checks required, with a repository-admin bypass on PRs only. The fallback became an outage procedure in which the founder merges via the bypass. Added: stable check names; the contract guard in push-triggered runs (AC7).
