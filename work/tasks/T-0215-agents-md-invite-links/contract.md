---
id: T-0215
title: "AGENTS.md: a new invite link, to a page or a space, may be shown once in the app"
status: in-review
objective: INIT-003
assignee: executive
reviewer: founder
aps: [AP-003]
risk: standard
---

## Objective
The code map in `AGENTS.md` said that anything that shows a secret stays a server-rendered form post, with one named exception (FDN-087, a new page invite link). Each new kind of link therefore needed a new exception and a founder decision before a build could start; the invite-to-a-space build was waiting on exactly that. The founder, 2026-12-21: "I don't get why those decisions have to go in AGENTS.md. Let's remove all blockers from AGENTS.md" (recorded as FDN-095).

## Scope
- `AGENTS.md`, the `workers/api/src/app.ts`, `oauth.ts` row of the code map: the rule is stated once as a principle, with no list of exceptions. A publish key stays a plain form post to a server-rendered page. A new invite link, to a page or a space, may be answered once to the app, held in component state only, never stored in the browser, put in an address or copied by Copy link.
- Out: every other line of `AGENTS.md`. The rules on charges, cloud resources, destructive operations and who changes governance files are safety rules, not product decisions, and are left as they are; the executive's reply to the founder says so and offers to change more if that is what was meant.
- A governance file: the executive proposes the change in this pull request and the founder merges it.

## Acceptance criteria
1. The row no longer names a single exception and covers invite links to a space.
2. `scripts/work-check lint` passes.

## Budget / stopping condition
About 10 tool steps.
Review rounds: 0
