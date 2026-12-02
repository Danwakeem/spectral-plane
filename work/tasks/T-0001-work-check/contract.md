---
id: T-0001
title: Build scripts/work-check to lint task contracts and show the work board
status: done
objective: INIT-001
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-007, AP-021, AP-022, AP-012]
---

## Objective
Give the organization a deterministic tool that (a) validates task records in `work/tasks/` against the work contract convention and (b) prints a board of tasks by status. This is the first task to go through the full delegated workflow: contract → worker → independent review → integration → knowledge capture.

## Rationale
Task state lives in the repo so any harness can resume work. Without enforcement, contracts drift and the executive spends inference re-reading files to know what's in flight. A script turns a recurring reasoning task into a deterministic check that can later run in CI.

## Relevant decisions
- AP-017 Meaningful, deterministic, independent verification: favor fast, meaningful behavioral tests; avoid trivial tests; convert repeatable verification to deterministic scripts.
- AP-007 Agent-first engineering environment: explicitness, actionable errors, deterministic tools, verifiable behavior.
- AP-021 Own orchestration incrementally; reuse harnesses: learn what orchestration requires before building proprietary task coordination. Keep this a small lint/report tool, not a task system.
- AP-022 Separate persistent responsibility from task execution: persistent responsibility need not imply continuous inference.
- AP-012 Select languages empirically: the backend language is open. Per `AGENTS.md`, repo tooling is temporary portable Bash; this task does not choose a language.

## Scope
- `scripts/work-check` (executable, `#!/usr/bin/env bash`) with two subcommands:
  - `lint [DIR]`: validate every `DIR/*/contract.md` (default `DIR` = `work/tasks` relative to the repo root, found via `git rev-parse --show-toplevel`).
  - `board [DIR]`: print tasks grouped or sorted by status, one line per task, showing id, status, assignee and title.
  - `-h`/`--help` and no-argument usage text.
- Lint rules, per task directory:
  1. `contract.md` exists and starts with a YAML frontmatter block delimited by `---` lines.
  2. Frontmatter has non-empty `id`, `title`, `status`, `objective`, `assignee`, `reviewer`, `aps`.
  3. `id` matches `T-` plus four digits and equals the directory-name prefix (`T-0001-work-check` → `T-0001`). IDs are unique across the directory.
  4. `status` is one of: proposed, ready, in-progress, in-review, done, blocked, escalated, cancelled.
  5. `reviewer` is one of: reviewer, founder, none.
  6. The body contains these `## ` headings: Objective, Rationale, Relevant decisions, Scope, Non-goals, Acceptance criteria, Dependencies, Budget / stopping condition.
  7. If `status` is `in-review` or `done`, `result.md` exists.
  8. If `status` is `done` and `reviewer` is not `none`, `verification.md` exists and its frontmatter `verdict` is `pass` or `pass-with-notes`.
- `scripts/work-check.test.sh`: a self-contained behavioral test suite that builds fixture task directories in a temp dir (`mktemp -d`, cleaned up on exit) and asserts exit codes and key output for passing and failing cases.
- A short "Tooling" section in `work/README.md` documenting the commands.

## Non-goals
- No task creation/mutation commands, no scheduling, no Notion integration, no CI configuration (separate future task).
- No dependencies beyond bash, POSIX utilities (awk, sed, grep, find, sort) and git. No `jq`, `yq`, Python or Node.
- No full YAML parser; supporting simple `key: value` lines (values may be `[A, B]` lists or have trailing `# comments`) is sufficient.

## Acceptance criteria
1. `scripts/work-check lint` exits 0 on this repository's current `work/tasks/`.
2. For each lint rule (1–8), the test suite includes at least one fixture that violates it, and `lint` exits non-zero with a message naming the file and the specific problem (actionable per AP-007).
3. `lint` reports all violations in one run (does not stop at the first), then exits 1. Exit code 2 is reserved for usage errors.
4. `board` prints every task with id, status, assignee and title, and works on this repo.
5. Runs under macOS stock `/bin/bash` (3.2) as well as bash 5: no associative arrays, `mapfile`, `${var,,}` or other bash 4+ features. The test suite passes when run with `/bin/bash scripts/work-check.test.sh` and with `bash scripts/work-check.test.sh`.
6. The test suite exits 0 when all tests pass, non-zero otherwise, and prints a pass/fail count.
7. `work/README.md` documents both commands.

## Dependencies
None.

## Budget / stopping condition
At most 80 agent steps. If acceptance criterion 5 can't be met cleanly, stop and report why rather than dropping portability.

## Changes
None.
