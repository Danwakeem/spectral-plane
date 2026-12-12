---
id: T-0058
title: Manual: lessons from the first real key replacement
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-014, AP-017]
risk: standard
---

## Objective
On 2026-12-12 the founder replaced the `e2e` key and added the cloud key. Two deploys failed and rolled back, because the instructions the founder followed did not say that the password generator's symbols must be off. The manual should say it where the key is made, say what a 401 in the smoke means, and record what the two rollbacks showed.

## Scope
- `infra/MANUAL.md`, section "Publish keys", only: the symbols warning in "Replace the `e2e` key" step 2; a note after step 6 on `HTTP publish: status 401`; "Before you change any key" item 3 records what was seen; migration checklist steps 0, 4 and 5 ticked, step 6 marked as put off.
- Out: code, scripts, everything else.

## Acceptance criteria
1. A founder who follows "Replace the `e2e` key" is told, at the step that makes the key, to turn symbols off and not to reuse a key.
2. No changed sentence contradicts `packages/core/src/auth.ts`, and the rollback text claims only what `result.md` records as seen.
3. `scripts/work-check lint` passes.

## Budget / stopping condition
About 15 tool steps.
Review rounds: 1
