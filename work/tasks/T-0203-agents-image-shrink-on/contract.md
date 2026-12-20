---
id: T-0203
title: AGENTS.md says picture shrinking is on, as the code has been since T-0132
status: in-progress
objective: INIT-003
assignee: executive
reviewer: founder
aps: [AP-003]
risk: standard
---

## Objective
The code map in `AGENTS.md` says "`IMAGE_SHRINK` is off; turning it on uses Cloudflare Images and needs the founder's go-ahead." It has been on since T-0132 (#182, 2026-12-16), after the founder's check that day: `IMAGE_SHRINK = { on: true }` in `workers/api/src/images.ts`, and `infra/MANUAL.md` ("Cloudflare Images") says the same. An agent that reads the row today is told the opposite of what runs.

AP-003: the instructions and the code say the same thing.

## Scope
- `AGENTS.md`, the `workers/api/src/images.ts` row of the code map: say that shrinking is on, on the Images Free allowance, and that the paid plan is what needs the founder's decision.
- Out: every other line of `AGENTS.md`; any code.
- A governance file: the executive proposes the change in this pull request and the founder merges it.

## Acceptance criteria
1. The row matches `workers/api/src/images.ts` and `infra/MANUAL.md`.
2. `scripts/work-check lint` passes.

## Budget / stopping condition
About 10 tool steps.
Review rounds: 0
