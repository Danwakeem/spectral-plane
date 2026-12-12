---
id: T-0057
title: Manual fixes from the T-0056 review
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-014, AP-017]
risk: standard
---

## Objective
The T-0056 review left suggestions S2 to S5 about `infra/MANUAL.md` "Publish keys". The founder will follow that section for the real key migration, so they are fixed before any migration step is run.

## Scope
- `infra/MANUAL.md` only: the add-a-key step that writes `publish-key` keeps an existing file as `publish-key.old` until `whoami` proves the new key (S5); the way back after migration step 10 says that K-3 must be reverted first (S2); the note on rollbacks says an automatic rollback may itself fail after a key change (S3); `KEY_FOUNDER` is marked Secret and "replace a leaked key" starts with "check no deploy is running" (S4); checklist step 2 is ticked.
- Out: code, scripts, everything else. S1 and S6 (script output) stay open.

## Acceptance criteria
1. Each of S2 to S5 in `work/tasks/T-0056-key-scripts/verification.md` is answered in the manual, and no changed sentence contradicts `packages/core/src/auth.ts` or R-0009 §6.
2. The shell lines added are correct bash and never show or overwrite a key without a copy.
3. `scripts/work-check lint` passes.

## Budget / stopping condition
About 20 tool steps.
Review rounds: 2

## Changes
- 2026-12-12 (executive): the review's round 1 failed on one line (a second run of the block overwrote `publish-key.old`); fixed, so a second round is needed.
