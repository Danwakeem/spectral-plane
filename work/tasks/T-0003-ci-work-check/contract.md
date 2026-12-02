---
id: T-0003
title: Run work-check and its tests in CI on Linux, with shellcheck, and fix review notes from T-0001
status: proposed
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

## Non-goals
- Deployment, branch protection, secrets or required-check configuration (these are repository administration and need founder approval).
- Paid runners.

## Acceptance criteria
1. The workflow passes on both runners for the current repository.
2. A deliberately broken contract (demonstrated in a fixture test, not a committed broken file) makes `lint` fail, so CI would fail.
3. Shellcheck reports no unsuppressed findings.
4. Each of the three review notes has a test that fails before the fix and passes after.

## Dependencies
- FDN-001 (authorization to push to the public repository). CI does nothing until the code is pushed.

## Budget / stopping condition
At most 60 agent steps. If anything requires paid runners or repository settings changes, stop and report.

## Changes
None.
