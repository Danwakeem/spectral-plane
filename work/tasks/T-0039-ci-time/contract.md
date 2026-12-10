---
id: T-0039
title: Bring the work-check CI job well under its 15-minute limit without weakening any check
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-023]
---

## Objective
Every PR's required check, `work-check (ubuntu-latest)`, finishes comfortably inside its limit, so the next tasks (the review gate, preview images) can add tests without merges starting to time out. Nothing it checks today is checked less.

## Rationale
The job runs `scripts/ci-local --no-merge` with `timeout-minutes: 15` (`.github/workflows/work-check.yml`). Recent runs took 8m44s to 14m05s; T-0036's final push run took 14m05s. Between T-0032 and T-0034 the Node step grew from about 210 s to 341 s. Runs of the same commit vary by about 50 s or more, so a single run proves little. T-0030 (#52) already made the deploy-guard tests parallel; read its result for what worked.

## Relevant decisions
- AP-017: tests exercise meaningful behaviour; no removing or sampling checks to save time unless the same behaviour is still covered, and `result.md` shows where.
- AP-023: no paid runners or new services. The job stays on `ubuntu-latest` (FDN-008), and `scripts/ci-local` must keep running identically on GitHub and locally (FDN-005, T-0005).
- FDN-008: tooling is Bash 5, POSIX utilities plus `git` and `jq`. FDN-009: product tests are TypeScript (vitest).
- FDN-027: timers are allowed in tests, but never to hide a race.
- `.github/workflows/*` and `scripts/ci-local` are guarded (`scripts/deploy-guard`, `scripts/ci-local.test.sh`): keep those guards passing; don't weaken them.

## Scope
- Measure first: per-step and per-suite times from the last 10 or more `work-check` runs on `main` and PRs (`scripts/agent-gh run view --log`), and locally. Put the table in `result.md`, with the largest costs named.
- Then make the largest costs cheaper, for example: run independent suites in parallel (the runner has several cores), cache `npm ci` and tool installs with `actions/cache` or `setup-node`'s cache, avoid repeated `npm ci`/builds/server starts inside suites, share fixtures, or split slow suites across vitest workers.
- If parallel output would interleave, keep each suite's output together and the first failure easy to find.

## Non-goals
Don't raise `timeout-minutes` (that's a proposal for the executive, with evidence, if the target can't be met). No change to what any test asserts, no deleted tests, no skipped suites on CI, no paid runners, no change to `deploy.yml` or `infra.yml` beyond what a shared script requires.

## Threat model
This job is a merge gate, so a faster job that checks less is worse than a slow one. In scope: a suite silently not running (wrong glob, swallowed exit code in a parallel runner, a background job whose failure is ignored), a cache that serves stale dependencies or stale build output, tests that become flaky when run in parallel (shared ports, files, scratch dirs, env), and local and CI runs diverging.

## Acceptance criteria
1. `result.md` has the before table (at least 10 real runs) and an after table (at least 3 CI runs of the final head, plus local), per step and per suite.
2. The work-check job's slowest of 3 CI runs on the final head is under 9 minutes, or the PR shows why that isn't reachable without weakening a check and what is.
3. Every suite that ran before still runs, and a failure in any one of them fails the job. Shown by a test or a recorded experiment that forces a failure in each parallel lane (including the last one to finish) and gets a non-zero exit with that suite named.
4. The total count of tests or checks per suite before and after is in `result.md`, and matches.
5. No new flakiness: the full job passes 3 times in a row on CI on the final head.
6. `scripts/ci-local` still runs the same way locally (with `--no-merge` and without), and its own tests pass.

## Dependencies
None. PRs #60 and #61 are merged. T-0037 (the review gate) starts after this one.

## Reviewer definition of done
Try to make a failing suite go unnoticed: break one test in each lane and confirm the job fails and names it. Check counts before and after. Check caches can't serve a stale build. Blocking: any check that no longer runs or no longer fails the job, a weakened assertion, or an unmet criterion.

## Budget / stopping condition
One PR, at most three review rounds. Stop and report if the target needs a paid runner, a raised limit, or removing a check.

## Changes
none
