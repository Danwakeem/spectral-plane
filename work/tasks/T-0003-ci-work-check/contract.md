---
id: T-0003
title: Run work-check and its tests in CI on Linux, with shellcheck, and fix review notes from T-0001
status: in-progress
objective: INIT-001
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-024, AP-007, AP-025]
---

## Objective
Every push and PR runs `scripts/work-check lint` and `scripts/work-check.test.sh` on Linux bash 5 and macOS bash 3.2, plus shellcheck, so task-record validity and tool portability are enforced deterministically instead of by agent reasoning.

## Rationale
T-0001's verification (pass-with-notes) noted it has never run on Linux or under shellcheck. CI is also the prerequisite the executive recommended in FDN-001 for autonomous merges (AP-024).

## Relevant decisions
- AP-017: convert repeatable verification to deterministic scripts to avoid recurring token costs.
- AP-024: confidence for autonomous delivery comes from automated checks and independent verification.
- AP-007: actionable errors, deterministic tools.
- AP-025: no new charges. GitHub Actions on a public repository with standard hosted runners is expected to be free; confirm before relying on it.

## Scope
- A GitHub Actions workflow running on `ubuntu-latest` and `macos-latest`: `scripts/work-check lint`, the test suite under the default bash, and under `/bin/bash` on macOS.
- Shellcheck over `scripts/` (fix findings or document justified suppressions inline).
- T-0001 review notes: treat `~~~` fences like backtick fences when detecting headings; give clear errors when DIR is a regular file and when a contract starts with a UTF-8 BOM; describe the suite's count as "checks".
- Contract integrity guard (FDN-001): a `scripts/work-check contract-diff BASE_REF` subcommand. It fails if any `work/tasks/*/contract.md` that exists at `BASE_REF` was changed in any line other than `status:`, and names the file and line. Newly added contracts are allowed. CI runs it on pull requests against the PR base. This enforces deterministically that assignees can't rewrite their own scope or acceptance criteria.

## Non-goals
- Deployment, branch protection, secrets or required-check configuration (these are repository administration and need founder approval).
- Paid runners.

## Acceptance criteria
1. The workflow passes on both runners for the current repository.
2. A deliberately broken contract (demonstrated in a fixture test, not a committed broken file) makes `lint` fail, so CI would fail.
3. Shellcheck reports no unsuppressed findings.
4. Each of the three review notes has a test that fails before the fix and passes after.
5. `contract-diff` has fixture tests (temporary git repos) for: status-only change → pass; acceptance-criteria edit → fail with file and line; new contract → pass; deleted contract → fail. CI runs it on pull requests.
6. This task's own PR passes all new checks and is merged by the worker under the delivery rules in `work/README.md`.

## Dependencies
- FDN-001: resolved 2026-12-02. Agents own their PRs and merge when green.
- The baseline bootstrap must be merged to `main` first.

## Budget / stopping condition
At most 60 agent steps. If anything requires paid runners or repository settings changes, stop and report.

## Changes
None.
