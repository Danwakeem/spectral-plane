---
task: T-0053
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 62fe0c87866f8813487b345b2a20f4075011c7b8
verdict: pass-with-notes
---

## Scope of the review

I started at `e39440d962fd7fcf6828fce97faf3c1c6f3dfcf7`. Then the coordinator reported a new head, `62fe0c87866f8813487b345b2a20f4075011c7b8`, and I reviewed that head. `git status --short` was empty before this file.

I read `AGENTS.md`, `work/README.md`, the contract (its "## Changes" narrows the task and replaces criterion 5), `result.md`, `git diff origin/main...HEAD` and `git diff e39440d 62fe0c8`. I read R-0008 §0, §2.1 to §2.4, §3, §8 and §9 on `origin/main`, and `experiments/T-0045/results.txt` and `toy-server.mjs`.

Probes ran in a `git archive HEAD` copy at `/tmp/spectral-plane/T-0053/r.HUDoel/src/` (the worktree's `node_modules` linked in), as `workers/api/test/probe.test.ts`, in workerd. I did not call production.

Scope: the branch touches `docs/research/R-0008-push-delivery.md`, `work/tasks/T-0053-wait-wakes/{contract,result}.md`, `workers/api/README.md`, `workers/api/src/wait.ts` and `workers/api/test/wait.test.ts`. Nothing else changed. `mcp.ts` and `scripts/smoke` are untouched.

## The new head (62fe0c8)

The only change is the regex in `printable`: `/[^\x21-\x7e]/g` became `/[^!-~]/g`. `!` is 0x21 and `~` is 0x7e, so the two are the same set. I also checked every code point mechanically:

```
node -e '... for c in 0..0x10FFFF compare /[^\x21-\x7e]/ and /[^!-~]/ ...'
-> differences: 0 != 21 ~= 7e
scripts/deploy-guard
-> deploy-guard: ok (2 wrangler config(s))   exit 0
```

## Criteria

**1. The finding names the form, with its source, and what was inferred: pass.**

What I read myself:

- **R-0008 on `origin/main`.** §2.2 already quotes Claude Code's documentation [V]: "In cloud sessions, servers from `.mcp.json` or a plugin get no tasks ... Add a remote server as a connector instead". It also says Claude Code follows a task with `tasks/get` and needs revision 2026-07-28. §3.1 and `results.txt` run 3 show Claude Code 2.1.345 over stdio waking on the 2026-07-28 form. The toy server detects that form exactly as `wait.ts` does (`toy-server.mjs:96-97`: `params._meta["io.modelcontextprotocol/clientCapabilities"].extensions["io.modelcontextprotocol/tasks"]`). It saw only `tasks/get` and never `tasks/result`. §3.3 and run 2 show a cloud session, on the same revision, sending a `tools/call` with no tasks offered.
- **Claude Code's documentation.** I fetched it myself: `curl https://code.claude.com/docs/en/mcp.md`, HTTP 200, 190,429 bytes, on 2026-12-12. Each sentence the worker quotes is there:
  - line 601: "In cloud sessions, servers from `.mcp.json` or a plugin get no tasks, so a tool that works only as a task returns the server's error. Add a remote server as a connector instead."
  - line 676 ("MCP tasks for server authors"): "On a protocol revision 2026-07-28 connection, each request carries Claude Code's client capabilities at `params._meta["io.modelcontextprotocol/clientCapabilities"]`, with `"io.modelcontextprotocol/tasks": {}` under `extensions`. A `tools/call` request that can't become a task omits that extension."
  - line 545 ("What a call needs to become an MCP task"): the server must be connected on protocol revision 2026-07-28.
  - line 714: "Right after the task answer, Claude Code sends `tasks/get` ...".
  - line 743: "`tasks/result`, `tasks/list`, `notifications/tasks` | Not used".
  - lines 700 and 708: `taskId` may be up to 1,024 characters, and was limited to 128 before v2.1.332.
  - line 583 onward ("MCP tasks in cloud sessions and claude.ai chats"): tasks work in the cloud only with claude.ai connectors.

What is inferred, not read:

- The page never mentions the 2025-11-25 `params.task` form. "Claude Code does not use it" follows from the 2026-07-28 requirement (line 545), so it is a sound inference, not a quotation.
- "There is no `initialize` on that revision" comes from R-0008 §2.4 [V]. It is not on the Claude Code page.
- That the live failure on 2026-12-12 was this documented limitation. The server answered with a plain read, so `offersTasks` was false for that request. That much is certain. What the client actually sent was not seen. `result.md` marks this as inferred, correctly.

**2. Met by the existing tests of the existing form (per Changes): pass.**

The task-form tests in `wait.test.ts` are unchanged and pass. The tests run are listed below.

**3. A client that offers no tasks gets the read plus the one field: pass.**

The field appears only where `noChanges(checked.result)` holds, `afterSeq` is present, and `!offersTasks(envelope)`. That means a successful read with no changes. In `plainRead`, an error result returns `checked.body` unchanged. What I confirmed in workerd:

- No field on a refusal. `E2E_KEY` on another key's page and `E2E_KEY` on a page that does not exist give byte-identical results: `{"error":{"code":"not_found","message":"no such artifact"}}`, `isError: true`. A missing page with `KEY` gives the same.
- No field with the flag off (`waiting is switched off right now`).
- No field when there are changes to return.
- No field on the task answer, or in a `tasks/get` result.
- On a taken-down page, and with `KEY` on a page `OTHER_KEY` published, the answer equals `read_state` apart from `waiting`. `read_state` itself returns the read in both cases. That is the existing behaviour from T-0049 and `read_state`, not a change on this branch.

Hostile input: no 500 anywhere. Most malformed envelopes are rejected by `@modelcontextprotocol/server` before the tool runs.

| Input | Result |
| --- | --- |
| `_meta` revision of 200,000 characters with NUL, ESC and U+2028 | 400 from the SDK ("headers and body disagree"); the tool never ran |
| Revision that is an object, array, number, `null` or boolean | 400 (`Invalid _meta envelope`) |
| `extensions` that is a string, array or `null`; `clientCapabilities` a string; `_meta` a string, array or `null` | 400 |
| `"__proto__": {clientCapabilities: tasks}` at the `_meta` level | 400 ("clientCapabilities: missing"); no prototype effect |
| `__proto__` inside `clientCapabilities` | 200, plain read, "extensions it offered: none"; no task |
| 2,002 extension names, including `"__proto__": {"io.modelcontextprotocol/tasks": {}}` and a 5,000-character name containing BEL and LF | 200, plain read, no task. The field lists exactly 5 names: `__proto__, x??BBBB…` (cut to 40 characters, control characters replaced by `?`), `ext.0, ext.1, ext.2`. Field length is under 400 and all printable. |
| `MCP-Protocol-Version` header of 8,000 characters, `<script>…`, or with a tab, and no `_meta` | 400 from the SDK |
| Header `2025-06-18` | 200: "protocol 2025-06-18; extensions it offered: none" |

The field repeats only what the caller sent, to that same caller, bounded to 5 names and 40 printable-ASCII characters each.

Can the field mislead when there ARE changes to return? No: it is not emitted then. When it is emitted, its wording ("did not offer ... so this is a plain read; call again later") is accurate for that call.

**4. Authorization, flag and take-down are unchanged: pass.**

`check()`, `offersTasks`, the task path and `tasks/get` are byte-identical to `origin/main`, apart from comments. The refusal and flag-off probes above, and the existing refusal tests, pass.

**5 (replaced). The `waiting` field names the revision and extensions after deploy: not yet checkable.**

This criterion is post-deploy, for the executive. The probes show the field carries both the revision and the extension names when a client sends them.

### Tests

At head 62fe0c8, in the worktree:

```
npm run check                       -> tsc -p tsconfig.json, exit 0, no errors
npx vitest run --project workers    -> Test Files 13 passed (13); Tests 494 passed (494)
npx vitest run --project smoke      -> Test Files 1 passed (1); Tests 41 passed (41)
scripts/deploy-guard                -> deploy-guard: ok (2 wrangler config(s)), exit 0
scripts/work-check lint             -> work-check: 50 task(s) ok
scripts/work-check contract-diff $(git merge-base origin/main HEAD)
                                    -> 49 contract(s) unchanged ... apart from status
```

Probe file in the scratch copy: 9 probe cases plus the dump steps. The two first-draft failures were my own wrong expectations; both are explained under criterion 3. The re-checks passed.

The two loosened tests still prove "the plain read equals `read_state` apart from `waiting`". Each destructures `waiting` out of `structuredContent` and checks `toEqual(read.structuredContent)`. That is stricter than the old `toMatchObject` on `structuredContent`, and it checks that `waiting` is a string. The old assertion compared the whole result, so it also covered `content[0].text` and `isError`. The new ones cover `structuredContent` only. The first test does check that the text's `waiting` equals the structured one. Suggestion 2 below covers this; it does not block.

`scripts/smoke` needs no change. Its "wait: without tasks" step (lines 960-961) checks only `isError == false`, `seq` and `changes == []`, and all three still hold.

## Adversarial checks

The contract is `risk: standard`, so this section is not required. The hostile-input probes are listed under criterion 3 anyway.

## Alignment

- AP-003: still one function decides "follows tasks".
- AP-009: authorization stays in `readState`.
- AP-017: smoke is unchanged and still valid.
- The contract's narrowed scope (field plus corrected documents) is what was built.
- `result.md` marks what was read and what was inferred, as criterion 1 asks.

## Blocking issues

None.

## Suggestions

1. **R-0008 §3.3 overstates one point.** The new paragraph is headed "Confirmed live" and says "nothing in the server's task form is at fault". What was observed live is only that the server answered with a plain read. That the client sent no tasks extension, and that the server's form would work over HTTP with a real Claude Code, are inferences. The second is still R-0008 U1 and has not been run. `result.md` says this correctly; R-0008 should match. Suggested wording: "Seen live ... got the plain read at once, which is consistent with the documentation ... (inferred: the request was not inspected; the HTTP form with a real client is still U1)". Also, "The 2025-11-25 `params.task` form is not used by Claude Code" is an inference from the 2026-07-28 requirement, not a quoted statement. It could say "(inferred: the documentation requires 2026-07-28 for tasks)". This is documentation only and blocks nothing.
2. In the two loosened tests, also assert `isError === false` and that `JSON.parse(content[0].text)` without `waiting` equals the read. That would restore the coverage of the old `toMatchObject` on the text. Not needed now.
3. Pre-existing and outside this diff: when header and body disagree, the SDK's 400 echoes the whole `_meta` protocolVersion, including 200,000 characters and control characters (JSON-escaped). It goes back only to the caller who sent it. Not a boundary issue; worth knowing if the library is ever patched.
