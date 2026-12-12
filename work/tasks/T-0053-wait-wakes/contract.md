---
id: T-0053
title: Make wait_for_state wake Claude Code over HTTP
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
`wait_for_state` (T-0049) is live but does not wake the one client we have. On 2026-12-12 the executive called it from a Claude Code cloud session (the `spectral` server from `.mcp.json`, over HTTP) on a page with nothing new: the answer came back at once as the plain read (`{"artifactId":…,"seq":3,"slots":[],"changes":[]}`), which is what the tool gives a client that does not offer tasks. The page was changed 50 seconds later and the session was not woken. So the server did not see this client offer tasks. Find out why and fix it, so that the tool wakes Claude Code. The founder asked for this on 2026-12-12 ("go").

## Scope
- Find out, with evidence, how Claude Code offers and follows MCP tasks over HTTP: which protocol revision it negotiates, where it states the tasks capability (at `initialize`, in each request's `_meta`, or both), which form a task-starting `tools/call` takes (the 2025-11-25 `params.task` form, or the 2026-07-28 form T-0049 built), and what it sends for `tasks/get` and `tasks/result`. Sources, in this order: the experiment recorded in `docs/research/R-0008-push-delivery.md` and `work/tasks/T-0045-push-delivery/` (a toy server did wake Claude Code over stdio: in which form?), the MCP specification's revisions, the `@modelcontextprotocol/server` version in this repository, and Claude Code's own documentation and changelog. Mark what is read from a source and what is inferred. T-0049 chose not to build the 2025-11-25 form because `server/discover` offers only 2026-07-28; that choice is the first suspect, not a settled fact.
- Fix `workers/api/src/wait.ts` (and `mcp.ts` only as far as needed) so that a client offering tasks in the form Claude Code uses gets a task and can collect its result, while the 2026-07-28 form keeps working. One shared path for deciding "this client follows tasks" (AP-003). Authorization, the flag, take-down and what a task id may reveal stay exactly as T-0049 has them: a task id never lets a caller read a page its key could not read.
- So that this can be checked from a real session without logs: when the tool answers a client that did not offer tasks, the answer says so in one extra field next to the read (for example `"waiting": "your client did not offer MCP tasks (protocol <revision it sent>), so this is a plain read; call again later"`). It repeats only what the caller itself sent. Update the tool's description to match.
- Tests in `workers/api/test/wait.test.ts` for the form you add: start, check with nothing new, check after a change, result collected, and the fallback's new field. Update `scripts/smoke` and its tests only if the live answer's shape changes for the smoke's own client.
- Update `workers/api/README.md` (the wait section) and correct R-0008 where it turns out to be wrong, saying only what your evidence supports.
- Run before you report: `npm run check`, `npx vitest run --project workers`, `npx vitest run --project smoke`, and `shellcheck scripts/smoke` if you touched it.
- Out: the viewer, state capabilities other than waiting, `scripts/agent-artifact`, the claude.ai connector (W3), holding a stream open (R-0008 ruled it out), `.github/`, governance files.

## Acceptance criteria
1. The result names, with its source, the form in which Claude Code offers tasks over HTTP, and says what was inferred.
2. A `tools/call` in that form, with nothing new, is answered with a task; the follow-up requests of that form return "working" and then the change; all existing wait tests pass unchanged.
3. A client that offers no tasks gets the read plus the one field that says so.
4. Authorization, flag and take-down cases behave as in T-0049 for the new form (the same tests, run for both forms where it is cheap).
5. After the deploy the executive calls `wait_for_state` from a Claude Code cloud session on a page with nothing new, changes the page, and is woken with the change. If it is not woken, the new field in the answer shows what the client offered, and the task is not done.

## Budget / stopping condition
About 80 tool steps. If the evidence shows Claude Code cannot follow tasks from an HTTP server at all, stop and report that with the evidence; do not build a form no client uses.
Review rounds: 2
