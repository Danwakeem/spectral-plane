---
task: T-0049
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 6ea82744e18f94a6f1dd60e09e025b2c6bbc19fa
verdict: pass-with-notes
---

## Round 2 (head `6ea82744e18f94a6f1dd60e09e025b2c6bbc19fa`)

I checked only `git diff f6fe49f 6ea8274`: 2 files, +10/−1.

- `workers/api/src/mcp.ts` now passes `{capabilities: {extensions: {"io.modelcontextprotocol/tasks": {}}}}` as `McpServer`'s second argument, with a comment saying why. This is suggestion 1 as I tested it in round 1. It type-checks without a cast, and no other line changed.
- `workers/api/test/wait.test.ts` adds one test: `server/discover` (2026-07-28) lists the extension.

```
npm run check                      -> tsc -p tsconfig.json, exit 0, no errors
npx vitest run --project workers   -> Test Files 13 passed (13); Tests 492 passed (492)
```

That is 491 plus the new test. The 2025-era tests in the suite (`initialize`, `tools/list`, `tool()`) still pass. Risk 1 of criterion 6 is closed on the server side. Risk 2, the HTTP envelope headers, is still open and is settled only by criterion 6. The verdict stays pass-with-notes, and the round-1 findings below still apply to the rest of the diff, which did not change.

## Scope of the review

Head `f6fe49f785f9462006cb91c231eefa118da55738` (`git rev-parse HEAD`). `git status --short` was empty before this file. I read AGENTS.md, the contract, `result.md`, R-0008 §2.2, §3, §5.1 to §5.3, "Task W2" and §9, and `experiments/T-0045/toy-server.mjs` and `results.txt`. I reviewed `git diff origin/main...HEAD` (10 files, +564/−3). `context.ts`, `http.ts`, the migrations, `wrangler.jsonc` and `infra/` are untouched. I did not call the production API or speck.page.

My probes ran in a `git archive HEAD` copy at `/tmp/spectral-plane/T-0049/probe.0EprYx/` (with the worktree's `node_modules` linked in), in `workers/api/test/probe.test.ts`, in workerd.

## Commands and real results

All run in `/home/user/spectral-plane/.worktrees/T-0049`.

```
npm run check                      -> tsc -p tsconfig.json, exit 0, no errors
npx vitest run --project workers   -> Test Files 13 passed (13); Tests 491 passed (491)
npx vitest run --project view      -> Test Files 10 passed (10); Tests 395 passed (395)
npx vitest run --project smoke     -> Test Files 1 passed (1);  Tests 41 passed (41)
shellcheck scripts/smoke           -> no output, exit 0
```

Probe file (10 probes, all passed as assertions, results below):

- **Tampered `taskId` on `tasks/get` with the `e2e` key on another key's page that has a slot with the value `"secret"`.** I tried these ids: a current start time; start `1` (far past); start `999999999999` (far future); `afterSeq` `999999999999999`; the artifact id in upper case; `x` × 100,000; `""`; `w1.../.0.0`; and 36 zeros or 36 dashes as the id. Every one came back HTTP 200 with `completed` and `isError: true`, and no response held `secret`. With a current start time the result `toEqual`s what `read_state` gives the `e2e` key. A non-string `taskId` (`123`, `null`, an object) gets JSON-RPC `-32602` "Invalid params" with HTTP 200, not a 500.
- **The owner's own key:** a far-future start stays `working`, because readState authorizes every check. A far-past start is `completed` with what `read_state` returns.
- **Headers.** `Origin: https://speck.page`, `Sec-Fetch-Site: same-site` and `Sec-Fetch-Site: none`, each with a valid key, make both the `tools/call` and the `tasks/get` answer `unauthorized` with no `slots`.
- **Take-down.** A wait is started, then the page is taken down. `tasks/get` is still `working`, as `read_state` shows no changes. After a change, `tasks/get` is `completed` with a `result` `toEqual` to `read_state`'s. A new `tools/call` on the taken-down page matches `read_state`.
- **Flag off, `e2e` key.** Another key's page and a nonexistent id get the identical "waiting is switched off right now". With no key or a wrong key the answer is `unauthorized`, so the flag answer tells nobody whether a page exists.
- **Bad input** (`afterSeq` −1, `"1"`, 1.5; `artifactId` 5) gets exactly `read_state`'s `invalid_request`.
- **What the server advertises.** `server/discover` answers `capabilities: {"tools":{"listChanged":true}}` and nothing more. It does **not** list `extensions: {"io.modelcontextprotocol/tasks": {}}`, which the toy server that woke Claude Code did. In the scratch copy, passing `{capabilities: {extensions: {"io.modelcontextprotocol/tasks": {}}}}` as the second argument of `new McpServer(…)` in `mcp.ts` made discover list it, and all 491 workers tests still passed.
- **Envelope headers.** A `tasks/get` with no `Mcp-Name`, or with an `Mcp-Name` that is not the taskId, gets HTTP 400 `-32020` "the request headers and body disagree". The library enforces this, not `wait.ts`.
- **Shapes on the wire.** The task answer is `{"content":[],"resultType":"task","taskId",…,"pollIntervalMs":30000,…,"_meta":{serverInfo}}`; the library adds `content: []`. `tasks/get` carries `resultType: "complete"` and `_meta.serverInfo`, as the toy server's did.

## Acceptance criteria

1. **Met (workerd).** `wait.test.ts` covers it: a `working` task with `pollIntervalMs` 30000 and an id under 128 characters; `tasks/get` still `working`; a slot changes; `completed` with `result` `toEqual` to `read_state(afterSeq)`. The seven-day end is tested, both expired and just short of it.
2. **Met.** A modern caller with no tasks offered, and a 2025-era call through `tool()`, each get `read_state`'s answer (`toMatchObject`, with `resultType: "complete"` added by the library).
3. **Met.** Three `it.each` cases cover no key, a wrong key, and `e2e` on another key's page. Each checks both the first call and `tasks/get` against `read_state`. The flag off gives "switched off" on both. PostHog answering 500 means off. With no key, PostHog is not asked. My probes add the tampered ids, `Sec-Fetch-Site`, and `Origin` on `tasks/get`, which the worker's tests did not cover.
4. **Met.** The smoke step does start → `working`; `tasks/get` → `working` with no `result`; a no-tasks caller gets `changes == []`; it changes a slot; `tasks/get` → `completed` with exactly `[[seq+1,"wait",{n:1}]]`; and changed-already → `complete`. Every check runs through `check`/`die`, so a wrong answer fails the deploy. `smoke.test.mjs` fails in both directions: "never woken" (completed rewritten to working) and "offers no task" (task rewritten to complete). With the flag off it skips with `smoke: wait: OFF, not checked` and passes. The step runs only when state is on.
5. **Met.** One check costs 5 rows read for a page with one slot, measured with D1 `rows_read`. The first check in an isolate makes 1 PostHog request, and checks within 30 s make none. At a 30 s poll that is about 1 request per check.
6. **Not checked (after merge, by the executive and founder).** See the risks below.

Other checks:

- **Authorization:** met. Every path calls `check()`. `check()` runs `context(request, env)` on the same request, then the flag (only when there is a principal), then `readState(input, ctx)`. The `tasks/get` handler parses the id with a strict regex, and anything else is a fixed `not_found` that reads nothing.
- **No timer, storage, HTTP route or Durable Object:** met. `wait.ts` has no `setTimeout`, `setInterval` or store call of its own.
- **The cast is contained in `wait.ts`:** met. It is `task as unknown as Body`, plus `any` on `ctx`, `envelope` and `advertised`.
- **Existing tools and the stateless transport are unchanged:** met. The whole workers project passes, and the tools-list test grew by one entry.
- **The description carries the R-0007 decision 3 line:** met (tested in `api.test.ts`).

## The worker's three choices

- **A refusal on `tasks/get` comes back as `completed` carrying `read_state`'s error: sound.** In MCP a tool error is a result with `isError`, not a protocol failure. The agent is woken with the same text it would get from `read_state`, and the wait ends either way. A JSON-RPC error might instead leave Claude Code retrying or show a generic failure; `failed` would also wake it but drop the message. One side effect: a PostHog outage during a long wait fails closed, which ends the wait with "switched off". The agent must start a new wait (see the suggestions).
- **`afterSeq` is required: sound.** Without it `readState` never returns changes, so the wait could end only at seven days.
- **No 2025-11-25 `params.task` form: sound.** Our server answers `server/discover` with `supportedVersions: ["2026-07-28"]`, which is what made Claude Code use the new revision with the toy server.

**Criterion 6: none of the three choices would stop it, but I cannot tell whether it will work.** There are two open risks, neither created by those choices:

1. **The server does not advertise the tasks extension** (above). The toy server did, and it is the only server Claude Code was seen to wake on. If Claude Code offers tasks only to a server that lists the extension (MCP capabilities are normally negotiated that way), every `tools/call` arrives without the offer and the wait answers at once, so nothing wakes. I could not test Claude Code here. The fix is one line and I tested it (above).
2. **HTTP envelope headers.** The library refuses a `tasks/get` whose `Mcp-Name` is not the taskId. R-0008's experiment ran over stdio, so nobody has yet seen which headers Claude Code sends over HTTP. `result.md`'s line "Claude Code sends all of these (R-0008 §3)" is not shown by §3.

## Blocking findings

None. Criteria 1 to 5 hold when the tool is used as a person or agent would use it. Nothing that worked before breaks. The three boundaries hold: every check is authorized by `readState` with the request's own key, and a request with `Origin` or `Sec-Fetch-Site` is keyless on both calls. Take-down is answered as `read_state` answers it. The viewer is untouched.

## Suggestions

1. **Before the founder tries criterion 6, advertise the extension:** `new McpServer({…}, {capabilities: {extensions: {"io.modelcontextprotocol/tasks": {}}}})` in `workers/api/src/mcp.ts:51`. Otherwise, if criterion 6 fails, check this first. If you add it, consider also answering `tasks/cancel` with an empty result, as the toy server did, since Claude Code's TaskStop may send it.
2. In criterion 6, log the headers that Claude Code sends on `tasks/get` over HTTP (`Mcp-Name`, `Mcp-Method`, `Origin`, `Sec-Fetch-Site`).
3. The "switched off" refusal on `tasks/get` also ends a wait when PostHog merely failed to answer (fail closed). The agent sees "switched off" and may not wait again. Consider saying so in the tool description, for example "if a wait ends with an error, read_state and wait again".
4. `afterSeq` between 10^15 and 2^53−1 is valid for `readState`, but the taskId regex allows 15 digits (`wait.ts:25`), so such a task's `tasks/get` says "no such task". No real client sends this; `\d{1,16}` would cover it.
5. Add the `Sec-Fetch-Site` case and an `Origin` on `tasks/get` to `wait.test.ts`. The probes above show both work.
6. The PostHog cost is about one request per check at a 30 s poll. A longer cache for `spectral-wait` only, as `result.md` suggests, is cheap if it ever matters.
