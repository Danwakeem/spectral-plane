---
id: T-0013
title: Fix the invalid deploy.yml and make CI parse every workflow file
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-024, AP-025]
---

## Objective
Make the first production deploy run. GitHub rejected `.github/workflows/deploy.yml` on the T-0012 merge (run 47190634778, "workflow file issue"); nothing ran and nothing was deployed. Fix the file, and make `scripts/ci-local` fail on any workflow file that is not valid YAML, so the class cannot recur.

## Rationale
Cause, confirmed locally with a YAML parser: line 35, `run: echo 'skipped: ...' >> ...`, is a plain scalar containing `: `, which YAML rejects ("mapping values are not allowed in this context at line 35 column 27"). `scripts/deploy-guard` pins the exact text of `deploy.yml`, including this line, so the guard enforced the defect. No check parses workflow YAML. Every push to `main` now produces a failed deploy run.

## Relevant decisions
- R-0003 §3.4 (`docs/research/R-0003-init003-increment1-design.md`) defines the deploy workflow, the step gating and the static guard. Keep every guarded property; change only what the fix needs.
- R-0003 §8 decision 3: push to `main` → deploy → smoke → automatic rollback; no human gate (AP-024).
- FDN-008 and FDN-017: repository tooling is Bash for Linux bash 5, using POSIX utilities plus `git` and `jq`. A YAML parser is a new dependency: prefer one already present on `ubuntu-latest` runners and on macOS (for example Ruby's Psych, `ruby -ryaml`), or pin `actionlint` with checksum verification. State the choice and why in `result.md`. If neither is acceptable, stop and report.
- AP-017: tests exercise meaningful behaviour; fixtures must fail on the defect.
- AP-025: no deploys, no Cloudflare access, no `wrangler` remote commands.

## Scope
- Fix line 35 of `deploy.yml` (for example a block scalar or a fully quoted string) and the matching canonical text in `scripts/deploy-guard`.
- Add a `ci-local` step that parses every `.github/workflows/*.yml` and `*.yaml` file and fails on a syntax error. Add a fixture: a workflow containing the original line 35 makes it fail.
- If `actionlint` is chosen, also run it on all workflows and fix any genuine findings.
- Audit the other `run:` lines in all workflows for the same defect.

## Non-goals
- Any other change to the pipeline's behaviour, steps, conditions or timeouts.
- Triggering or rerunning a deploy. The merge itself triggers the deploy; the executive monitors it.

## Acceptance criteria
1. `deploy.yml` parses as valid YAML, and the parsed structure matches the guarded shape: the same steps in the same order, with the same `if` conditions.
2. `scripts/ci-local` parses every workflow file. Restoring the original line 35 makes `ci-local` fail, and the fixture or test proving this runs in CI.
3. `scripts/deploy-guard` still passes on the fixed file, and all of its existing fixtures still fail as before.
4. `scripts/ci-local` passes locally and on GitHub.
5. `result.md` lists the new dependency and how it was chosen.

## Dependencies
- T-0012 (merged, dc0d188). The founder's bootstrap is complete. The account's workers.dev subdomain is now `spectral-plane`.

## Threat model (optional; required for verification-heavy work)
In scope: a parse check that never runs in CI, a check that passes on invalid YAML (for example, checking only that the file exists), or a fix that weakens a guarded property. Out of scope: GitHub-side expression validation beyond YAML syntax, unless actionlint is adopted.

## Reviewer definition of done (optional)
Reintroduce the original line and confirm `ci-local` fails. Confirm the deploy-guard fixtures still fail. Confirm the parser exists on `ubuntu-latest` (CI log) or is pinned and verified. Blocking: any criterion unmet. Everything else is a suggestion.

## Budget / stopping condition
About 40 tool steps. Merge when the reviewer passes it and CI is green, then report the merge commit so the executive can watch the deploy run.

## Changes
none
