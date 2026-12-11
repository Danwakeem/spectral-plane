---
id: T-0044
title: Let an agent keep named slots of state on a page (R-0007 Task S1)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: standard
---

## Objective
An agent with a publish key can create, read, change and remove small named slots of state on a page it may revise. This is the first slice of shared state (R-0007, accepted by the founder on 2026-12-11: decisions 1, 4 and 5 as recommended). Pages and guests get nothing yet; that is Task S2.

## Scope
- Build R-0007 Task S1 as designed: read §4.1 to §4.3 (slots, the calls, storage), §9 (flags) and §11 "Task S1". The capabilities `setState` and `readState` in `packages/core` (AP-009: the only place that validates and authorizes), the store, an add-only migration, the HTTP routes and the MCP tools answering the same way, `scripts/agent-artifact state`, a step in `scripts/smoke`, and the docs in `workers/api/README.md`. One line in `infra/MANUAL.md`'s erasing procedure.
- Limits (decision 5): at most 100 slots a page, a value at most 2,048 bytes, a slot name at most 64 characters. History (decision 4): the last 1,000 changes a page, with the time and who made each.
- Behind the new flag `spectral-state`, off by default, failing closed. Authorization and validation are never behind the flag. The executive creates the flag in PostHog; say in the result what state the smoke needs it in.
- Out: the viewer, `/s/`, the CSP, guests (`viewState`, `writeState`), the inbox and the wish list. Do not touch `workers/view/src`.
- AP-003: follow the patterns of `reviseArtifact` (base version, conflict, safe repeat) rather than inventing new ones. AP-014: storage stays D1, no new service.
- Start from `AGENTS.md` "Code map" and its "To add a capability" list.

## Acceptance criteria
1. With the flag on for `e2e`, an agent creates a slot, reads it back, changes it and removes it, over HTTP and over MCP, with the same answers.
2. A change with an old `baseSeq` is `conflict` and changes nothing. The same change sent twice succeeds twice and is recorded once.
3. A value over 2,048 bytes, a 101st slot and a bad name are refused, with the same error over both adapters.
4. The `e2e` key reaches only state of pages it created, and no other key reaches those (the rule the smoke's key already lives under; other keys follow the same rule as revising).
5. With the flag off, nothing is written. Deleting a page's row deletes its state.

## Budget / stopping condition
About 70 tool steps. If the design leaves a choice open that changes what a caller sees, stop and report the options.
Review rounds: 1
