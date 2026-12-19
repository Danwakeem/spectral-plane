---
id: T-0182
title: AGENTS.md says the one exception to the secrets rule: a new invite link
status: in-review
objective: INIT-003
assignee: executive
reviewer: founder
aps: [AP-003]
risk: standard
---

## Objective
FDN-087 (founder, 2026-12-19): a new invite link is shown in a dialog in the app, for invite links only. T-0181 built it (#235). `AGENTS.md` still says every change that creates or shows a secret stays a plain form post, which no longer matches the code.

AP-003: the instructions and the code say the same thing.

## Scope
- `AGENTS.md`, the `workers/api/src/app.ts`, `oauth.ts` row of the code map: name the exception, and list the invite accept pages among the server-rendered pages. The wording is the one T-0181's `result.md` proposed.
- Out: every other line of `AGENTS.md`; any code.
- A governance file: the executive proposes the change in this pull request and the founder merges it.

## Acceptance criteria
1. The row says publish keys and other secrets stay plain form posts, with a new invite link as the one exception.
2. `scripts/work-check lint` passes.

## Budget / stopping condition
About 10 tool steps.
Review rounds: 0
