---
id: T-0216
title: "AGENTS.md: a secret shown once may be shown in the app, the standard way"
status: in-review
objective: INIT-003
assignee: executive
reviewer: founder
aps: [AP-003]
risk: standard
---

## Objective
T-0215 (#268) widened one exception: a new invite link, to a page or a space, may be shown in the app. It still required a publish key to be shown by a server-rendered form post. The founder, 2026-12-21, after #268 was opened: "there's standard ways to do this that's secure. We should just take advantage of those." Server rendering is not what makes showing a secret safe; it was kept when the app moved to React (R-0018, choice A5 a) so that the publish-key code did not have to change, and then became a rule.

## Scope
- `AGENTS.md`, the `workers/api/src/app.ts`, `oauth.ts` row of the code map: the requirement of a server-rendered form post is removed. The row says the standard way instead: a secret shown once (a new publish key, a new invite link) is answered once to a session-only `POST` with the form token and `Origin` checks and `no-store`, held in memory only, never in browser storage, an address or a log, never copied by Copy link. Where it is drawn (a server-rendered page or the React app) is no longer a rule.
- Out: every other line of `AGENTS.md`; any code (the "Make a key" screen stays as it is until a task changes it). Cookies and browser storage were never banned for the app (its session is an `HttpOnly` cookie; the theme is in `localStorage`); only published pages run without them, in their sandbox, and that stays.
- A governance file: the executive proposes the change in this pull request and the founder merges it.

## Acceptance criteria
1. The row no longer requires a server-rendered page and names no exceptions.
2. `scripts/work-check lint` passes.

## Budget / stopping condition
About 10 tool steps.
Review rounds: 0
