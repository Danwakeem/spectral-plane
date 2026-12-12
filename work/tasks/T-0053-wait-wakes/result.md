---
task: T-0053
status: done
---

# Result: T-0053 wait_for_state and Claude Code

## Criterion 1: the finding (read from sources; inferences marked)

**Read, from Claude Code's own documentation** (https://code.claude.com/docs/en/mcp, fetched 2026-12-12: "MCP tasks for server authors", "What a call needs to become an MCP task", "MCP tasks in cloud sessions and claude.ai chats"):

- Claude Code offers tasks only on **protocol revision 2026-07-28**, in each request's `params._meta["io.modelcontextprotocol/clientCapabilities"].extensions["io.modelcontextprotocol/tasks"]`, and omits it on a `tools/call` that cannot become a task. It does not state it at `initialize` (there is none on that revision). This is the form T-0049 built; the check in `wait.ts` is the one the documentation tells server authors to use.
- A task answer is the `tools/call` result with `resultType: "task"`, `taskId`, `status`; Claude Code then sends `tasks/get` right away and once per `pollIntervalMs`. `tasks/result`, `tasks/list` and `notifications/tasks` are **not used**. The 2025-11-25 `params.task` form is not mentioned for Claude Code. `taskId` may be 1,024 characters (128 before v2.1.332); ours is under 128.
- **"In cloud sessions, servers from `.mcp.json` or a plugin get no tasks"**; only a claude.ai connector gets them. The failed live call was a cloud session using `spectral` from `.mcp.json`.

**Read, from the repository:** R-0008 §3.1 (the toy server woke Claude Code over stdio with exactly this 2026-07-28 form, `tasks/get` every 2 s) and §3.3 (the same toy in a cloud session got a `tools/call` with no tasks offered).

**Conclusion:** the cause is the documented cloud limitation, not a fault in T-0049's form. The first suspect (not building the 2025-11-25 form) is cleared: Claude Code does not use it. **Inferred, not verified:** that the live failure was exactly that limitation (the session's version and whether it sent the extension were not seen; the new `waiting` field makes this visible on the next call); and that a connector in the cloud, or a terminal session on Claude Code 2.1.304 or later, would wake. Neither was tried (no real client here). The documentation says cloud task results are picked up "usually". Waking a cloud session needs the connector (W3, out of scope here, needs founder decision P2). A terminal session over HTTP is the real test of the form (R-0008 U1).

## What changed

- `workers/api/src/wait.ts`: the "client follows tasks" decision stays in the one function `offersTasks` (documented with its source). A caller that does not offer tasks now gets the read plus `waiting`: `your client did not offer MCP tasks (protocol <revision>; extensions it offered: <names or none>), so this is a plain read; call again later`. Only what the caller sent is repeated (revision from `_meta`, else the `MCP-Protocol-Version` header, else "none stated"; at most 5 extension names; non-printable characters replaced, 40 characters each). Errors (refusals, flag off) are unchanged and carry no field. The tool description mentions the field.
- `workers/api/test/wait.test.ts`: new tests for the field (2026-07-28 caller, caller offering another extension, 2025-era caller). **Two existing tests had to change** (contract says unchanged, but criterion 3 requires the new field and they compared the plain read for exact equality): they now compare the read without `waiting` and check `waiting` is a string.
- `workers/api/README.md` (wait section) and `docs/research/R-0008-push-delivery.md` §3.3 (confirmed live over HTTP, form Claude Code follows, connector needed).
- No change to the task form, authorization, flag, take-down, `mcp.ts` or `scripts/smoke` (its "without tasks" step checks only `isError`, `seq` and `changes`, still true).
- Contract: only `status:` set to `in-review`.

## Commands and results

- `npm run check`: `tsc -p tsconfig.json`, no errors.
- `npx vitest run --project workers`: Test Files 13 passed (13); Tests 494 passed (494).
- `npx vitest run --project smoke`: Test Files 1 passed (1); Tests 41 passed (41).
- `shellcheck`: not run (`scripts/smoke` untouched).

## Not done / for the executive

- Criterion 5 (live wake in a cloud session) is not met by this change and, per the documentation, cannot be with `.mcp.json`. After deploy, call `wait_for_state` from the cloud session: the `waiting` field will show what Claude Code offered. The real check of waking is a terminal session over HTTP with the key header (R-0008 U1), or the connector (W3).
- Not tried: a real Claude Code client; the documentation could be wrong or newer than the cloud's build.

## Proof after the merge (2026-12-12)

Merged as `7786bca` (PR #91); the deploy and its smoke succeeded. The executive then called `wait_for_state` from a Claude Code cloud session, through the `spectral` server in `.mcp.json`, on a page with no new changes. The answer came at once, with this `waiting` field:

> your client did not offer MCP tasks (protocol 2026-07-28; extensions it offered: none), so this is a plain read; call again later

So the replaced criterion 5 holds: the field names the revision and the extensions the client offered. It also shows directly what R-0008 §3.3 inferred: a cloud session speaks revision 2026-07-28 but offers no tasks extension to a server from `.mcp.json`.
