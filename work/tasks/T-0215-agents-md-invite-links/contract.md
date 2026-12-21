---
id: T-0215
title: "AGENTS.md: a secret shown once may be shown in the app, the standard way"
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
- `AGENTS.md`, the `workers/api/src/app.ts`, `oauth.ts` row of the code map: the rule that a secret must be shown by a server-rendered form post is removed. The founder, same day: "there's standard ways to do this that's secure. We should just take advantage of those." The row now says what the standard way is: a secret shown once (a new publish key, a new invite link) is answered once to a session-only `POST` with the form token and `Origin` checks and `no-store`, held in memory only, never in browser storage, an address or a log, never copied by Copy link. Where it is drawn (a server-rendered page or the React app) is no longer a rule.
- Out: every other line of `AGENTS.md`; any code (the "Make a key" screen stays as it is until a task changes it). Cookies and browser storage were never banned for the app (its session is an `HttpOnly` cookie; the theme is in `localStorage`); only published pages run without them, in their sandbox, and that stays.
- A governance file: the executive proposes the change in this pull request and the founder merges it.

## Acceptance criteria
1. The row no longer requires a server-rendered page and names no exceptions.
2. `scripts/work-check lint` passes.

## Budget / stopping condition
About 10 tool steps.
Review rounds: 0
