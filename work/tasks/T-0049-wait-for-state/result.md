---
task: T-0049
author: worker
---

**Everything in the contract was run, with one limit: criterion 6 (a Claude Code terminal session woken by a change) is for the executive and the founder after merge, and I did not test any real client.** All five worker checks ran: `npm run check` (clean), `npx vitest run --project workers` (13 files, 491 tests passed), `--project view` (10 files, 395 passed), `--project smoke` (1 file, 41 passed), `shellcheck scripts/smoke` (clean).

## The main risk: settled

The library (`@modelcontextprotocol/server` 2.4.0) can, on the Workers runtime, answer a `tools/call` with a task and answer `tasks/get`. Proven in workerd by `workers/api/test/wait.test.ts` before anything else was built. Two things the library gives and one it does not:

- It passes a `tools/call` result's `resultType` through untouched on revision 2026-07-28 (`EXTENDED_RESULT_TYPE_METHODS` in its source), so `{resultType: "task", ...}` goes out as written. Its TypeScript types do not know that result, so `wait.ts` casts it, with a comment.
- Its 2026 registry has no `tasks/*` methods, but `mcp.server.setRequestHandler("tasks/get", {params: schema}, handler)` registers it as a custom method and it works. No hand-rolled protocol.
- The 2026 envelope is required: the headers `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` (the tool name, or the `taskId` for `tasks/get`), and `_meta` with `protocolVersion`, `clientInfo` and `clientCapabilities`. Claude Code sends all of these (R-0008 §3).

## What I built

- `workers/api/src/wait.ts` (new, the one place for the pattern, said in its header comment and in the README): the tool `wait_for_state` and the `tasks/get` handler. Wired in `workers/api/src/mcp.ts` with one line.
- `packages/core/src/log-guard.ts`: `"spectral-wait"` added to `FlagKey`. No capability, no store, no migration, no HTTP route, no timer. `context.ts` untouched.
- Behaviour: every check is `isFlagEnabled("spectral-wait")` (only when a key is present, as `spectral-state` does), then `readState` with that request's key. Changes already there: `read_state`'s result at once. Nothing new and the caller offers tasks: a task. Nothing new, no tasks offered: `read_state`'s result (no changes) at once. `afterSeq` is required by the tool: left out, the answer is `invalid_request` "afterSeq is required to wait" (otherwise it would wait for ever; `read_state` itself is unchanged).
- Docs: `workers/api/README.md` (a section, the flag, the smoke step). Tests: `workers/api/test/wait.test.ts` (16 tests), `api.test.ts` (tool list), smoke tests.

## Protocol revision and message shapes

Revision 2026-07-28 with the tasks extension `io.modelcontextprotocol/tasks`; a caller offers tasks by naming it in `_meta["io.modelcontextprotocol/clientCapabilities"].extensions`.

- Start: `{"resultType":"task","taskId":"w1.<artifactId>.<afterSeq>.<startSeconds>","status":"working","createdAt","lastUpdatedAt","ttlMs":null,"pollIntervalMs":30000,"statusMessage"}` (same shape as the experiment's toy server, which Claude Code woke on; the id is 74 characters).
- `tasks/get`: the same fields, `status` `working`, or `completed` with `result` = the tool result (`content`, `structuredContent`, `isError`) exactly as `read_state` returns it. Seven days after the start: `completed` with whatever `read_state` then returns (no changes).
- Choice for the executive: a refusal on `tasks/get` (no key, wrong key, other key's page, flag off, a made-up id) is `completed` with `result` the same error `read_state` gives (`isError: true`), not `status: "failed"` or a JSON-RPC error. I chose it so that the agent sees the same tool error either way. Not tested against a real client.
- 2025-era callers (no tasks extension) get the ordinary answer. I did not build the 2025-11-25 `params.task` form: R-0008 chose the new revision, and Claude Code uses it.

## Criteria

1. Met in workerd: `wait.test.ts` "answers a caller that offers tasks with a task, and tasks/get with the change once there is one": `working` task (`pollIntervalMs` 30000), `tasks/get` still `working`, a slot changes, `tasks/get` is `completed` and `result` `toEqual`s `read_state` for that `afterSeq`. Also: seven days; changes already there; a made-up id.
2. Met: "answers a caller that does not offer tasks at once, with no changes, equal to read_state", plus the 2025-era path through `tool()`.
3. Met: three `it.each` cases (no key, wrong key, `e2e` key on another key's page) compare the first call and `tasks/get` with `read_state`'s refusal; an Origin request is keyless; with the flag off (and when PostHog answers 500) the tool says "waiting is switched off right now" on both; without a key PostHog is not asked (0 requests).
4. Met: `scripts/smoke` has the wait step after the state checks (task `working`; `tasks/get` `working`; no-tasks caller gets no changes; change a slot; `tasks/get` `completed` with exactly that change; changed-already answers at once). `smoke.test.mjs`: one passing run (5 `smoke: ok: wait:` lines), one run with the flag off (skips, passes), and two failing cases ("a wait that is never woken", "a wait that offers no task"). Output of `--project smoke`: 41 passed.
5. One check that finds no change, measured in `wait.test.ts` "what one check costs" (D1's `rows_read`, summed over the `batch` and `first` calls): **5 rows read** on a page with one slot (the page's row and its link check, the newest change number, the slots, the changes after `afterSeq`; the slots read grows with the number of slots, 105 at the worst case in R-0007). **PostHog requests: 1 for the first check in a Worker instance, 0 for checks within the next 30 seconds** (the flag cache). At the 30-second poll interval the cache has just expired (`FLAG_TTL_MS` is 30,000 and the cache reuses a value only when younger), so in production expect **about 1 PostHog request per check**: up to 172,800 a month for two open waits, as R-0008 §6 estimated. I did not read PostHog's allowance, and I did not lengthen the cache for this tool (a change to `flags.ts` that the contract does not ask for); the choice is open and cheap.

## Flag state for the smoke

`spectral-wait` must be **on for `e2e`** for the smoke to check the wait step. While it is off the first call answers exactly "waiting is switched off right now", the smoke retries up to 5 attempts like the other flagged steps, then prints `smoke: wait: OFF, not checked` and passes (tested). The step also needs `spectral-state` on for `e2e`, as the state steps do, and is skipped otherwise. I created no flag.

## Not done

- Criterion 6 (real Claude Code, over HTTP): after merge.
- No test with a real client of the `completed` refusal shape or of Claude Code's handling of `pollIntervalMs`.
- The flag is not lengthened-cached (see 5).

## Suggestions

- If PostHog requests become a concern, cache `spectral-wait` for 60 seconds in `flags.ts`, for this key only.
- `tasks/cancel`, `tasks/list` and `tasks/result` are not served (a client that sends them gets method-not-found).
