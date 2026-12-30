---
id: T-0287
title: "The README gives the right advice after an unknown take-down"
status: done
objective: INIT-003
assignee: executive
reviewer: none
aps: [AP-003]
risk: standard
---

# T-0287: the README repeats the old take-down advice

## Objective

The reviewer of T-0286 found that `workers/api/README.md`, in the section on `scripts/agent-artifact`, still says that after an unknown outcome of `take-down` one should take the page down again and use the new number. A page that is already down is refused, so there is no new number. The script's own message is already right: "run `show`: if the page is down and its latest take-down is yours, use that number; if the page is not down, take it down again. A page that is already down is refused. Do not guess a number."

## Scope

Two sentences in `workers/api/README.md` are made to say what the script's message says. Documentation only: no code, script or test changes.

## Acceptance criteria

1. The two README sentences agree with the message in `scripts/agent-artifact` and with `takeDownArtifact`'s refusal of a page that is already down.

## Budget / stopping condition

Documentation only. No independent review (`reviewer: none`): two sentences of documentation copied from the script's own message.

Review rounds: 0
