---
id: T-0155
title: CI: run the browser tests beside the other tests, not after them
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
CI took 7 min 46 s on PR #203, after the test cuts of T-0151 and T-0154; the founder's target is under 7 minutes (2026-12-16). The log of that run shows two steps make up almost all of it and run one after the other on a 4-core runner: "Tests" (177 s) and "Browser tests" (238 s, of which one file, `comments.test.mjs`, is 127 s of test time). Cutting 71 browser tests in T-0154 saved only about 17 s, so more cuts will not reach the target. Run the two steps at the same time, as two jobs of the same workflow, so a run takes about as long as the slower of them plus set-up (expected: about 5 minutes).

## Scope
- `.github/workflows/work-check.yml`: move "Browser tests" (and only what it needs: checkout, Node set-up, install, build of the app) into a second job of the same workflow. Everything else stays in the first job, in the same order. Keep the first job's name and matrix as they are, so its check is still called `work-check (ubuntu-latest)`. Keep the concurrency group and the 15-minute timeout on both jobs. Pin actions the way the file already does.
- Find out how a merge and a deploy depend on this workflow, and keep that at least as strict as today: read `.github/workflows/deploy.yml`, `scripts/deploy-guard`, `work/README.md` and `.opencode/agents/executive.md` (read only; do not edit governance files) for every place that names the check or waits for it. A failing browser job must stop a deploy and a merge exactly as a failing browser step does today. If the deploy waits on the workflow's conclusion, nothing more is needed; if anything waits on the one check name, change it to wait on both, or add a last small job that needs both and carries the result, whichever is simpler. Say which in `result.md`.
- Branch protection cannot be read from here (403). In `result.md`, say plainly what the founder must check in the repository settings, if anything (a required check list that names only the first job would let a red browser job through).
- Check `scripts/` for anything that reads check runs or job logs by name (`deploy-guard`, the outage procedure in `work/README.md`) and update it; update `work/README.md` or other docs that describe the CI run. `AGENTS.md` is not to be edited: propose any wording change in `result.md`.
- Out of scope: cutting or changing any test; sharding the browser tests across more machines; caching; the deploy workflow's own steps.

## Acceptance criteria
1. On the pull request for this task, the workflow runs two jobs at the same time and both pass; the whole run finishes in under 7 minutes (report the times of both jobs and of the run from the first run).
2. A failing browser test makes the workflow's run fail (show how you know: by the workflow's structure, and by `actionlint` or the repository's own "Workflow YAML" check passing locally).
3. Nothing that gated a merge or a deploy on the browser tests before stops doing so; `result.md` names each place checked.
4. `scripts/work-check lint`, `shellcheck scripts/*`, `scripts/deploy-guard` and the workflow YAML check pass. No product or test file changes.

## Budget / stopping condition
About 40 tool steps. Stop and report if keeping the gate as strict as today needs a change to repository settings or to a governance file.
Review rounds: 1
