# T-0283 result

All 26 MCP tools now declare `annotations`: a `title` and all four hints. `tools/list` otherwise is as on main. Not tried in any chat app.

## What changed

- `workers/api/src/mcp.ts` (25 tools) and `workers/api/src/wait.ts` (`wait_for_state`): annotations only.
- `workers/api/test/tool-annotations.test.ts` (new): pins the whole table; a tool without annotations, or a changed hint or title, fails.
- `workers/api/test/chat-preview.test.ts`: **changed expectation.** The T-0282 case said exactly `read_page` and `list_comments` carry annotations; every tool does now. It keeps its other checks, expects `read_page`'s full annotations, and the "which tools" part is replaced by the full table above.
- `scripts/smoke`: its `read_page` check compared `annotations` exactly, so it now expects the five fields. No other smoke or smoke-test line compares a tool's annotations.
- `workers/api/README.md`: the table ("What each MCP tool says it does"), and the T-0282 trial notes corrected to match (they said only two tools had annotations).

## The table and what each judgment rests on

R read-only, D destructive, I idempotent, O open world. `c` = `packages/core/src/capabilities.ts`, `s` = `workers/api/src/store.ts`; numbers are lines at this branch's head.

| Tool | Title | R | D | I | O | Code |
| --- | --- | --- | --- | --- | --- | --- |
| `publish_artifact` | Publish a page | no | no | no | no | c:461 `publishArtifact` makes a new page, id and link each call. |
| `get_artifact` | Look up a page | yes | no | yes | no | c:611; only `findByLink`, `find` (s:397), `readLiveDomain`, `findByName`: SELECTs. |
| `read_artifact` | Read a page's HTML | yes | no | yes | no | c:838; `stateOf` (s:1228), `readVersion`: SELECT and an R2 get. |
| `revise_artifact` | Revise a page | no | yes | yes | no | c:1137 adds the version the link shows; a repeat is answered from c:1237 with nothing written. |
| `add_image` | Add a picture | no | no | no | yes | c:1973 a new `imageId` each call; c:2006 counts the fetch, c:2020 fetches the web address. |
| `take_down_artifact` | Take a page down | no | yes | yes | no | c:1268, s:2514: revokes the link; already down writes nothing (the founder's twice too). |
| `put_back_artifact` | Put a page back | no | no | yes | no | c:1292, s:2725: a repeat matches no open take-down (s:2748) and sets the link as it already is. |
| `set_state` | Change a page's saved data | no | yes | yes | no | c:1333, s:2543: overwrites or deletes a slot; same value, or removing a removed slot, is `unchanged` (s:2597). |
| `read_state` | Read a page's saved data | yes | no | yes | no | c:1392, `readSlots` (s:2707): SELECTs. |
| `wait_for_state` | Wait for saved data to change | yes | no | yes | no | wait.ts:45 calls `readState` only; the task is encoded in its id, no row. |
| `list_artifacts` | List pages | yes | no | yes | no | c:717; `list` (s:447), `listShared` (s:539): SELECTs. |
| `create_account` | Create an account | no | no | no | no | c:2241 new account and key each call. |
| `create_account_key` | Create a publish key | no | no | no | no | c:2257 new key each call. |
| `revoke_account_key` | Revoke a publish key | no | yes | yes | no | c:2286, s:1945: `revoked_at` set only while null; deletes the key's default space. |
| `suspend_account` | Suspend an account | no | yes | yes | no | c:2305, s:1362: `COALESCE` keeps the first time; deletes sessions; then closes chat sockets. |
| `restore_account` | Restore an account | no | no | yes | no | c:2305, s:1362: clears `suspended_at`; removes nothing. |
| `set_default_space` | Set the default space | no | yes | yes | no | c:4516, s:612: DELETE, or an upsert that overwrites. |
| `whoami` | Show who is connected | yes | no | yes | no | c:591; `listSpaces` (s:581), `getDefaultSpace` (s:608), display name: SELECTs. |
| `add_preview_image` | Add a picture (old name) | no | no | no | yes | The same code as `add_image`. |
| `show_page` | Show a page in the chat | yes | no | yes | no | c:871 is `getArtifact` and picks four fields. |
| `preview_page` | Load or save for the shown page | no | yes | yes | no | c:903 and c:927 read; with `write`, c:941 calls `setState`. |
| `read_page` | Read the shown page | yes | no | yes | no | c:964 `refuseWrite`, then c:903 or c:927 (c:969 and the reads are SELECTs and R2 gets; no screenshot). |
| `list_comments` | List comments | yes | no | yes | no | c:1693; `readComments` (s:1281): SELECTs. |
| `add_comment` | Add a comment | no | no | no | no | c:1766 a new comment id each call. |
| `save_comment` | Save a person's comment | no | no | no | no | c:1766, with `typed`. |
| `set_comment_resolved` | Resolve or reopen a comment | no | no | yes | no | c:1824; s:192 adds a change only if the state differs, else `unchanged` (s:292). Threads and comments are kept. |

## Judgment calls

- **Why destructive or not.** Take-down and suspend cut links off; revoke cuts a key off; revise replaces what a link shows; `set_state` and `preview_page` overwrite or remove a slot. Put-back and restore only undo a cut-off. A resolve hides a thread and keeps it (contract). Creating tools only add.
- **`set_default_space` is `destructiveHint: true`**, the least certain one. It only changes a setting and can be set back, but it overwrites or deletes the stored value and no history is kept, which the contract's "remove, overwrite" covers.
- **`revise_artifact` is idempotent** in what it saves. A repeat that succeeds asks for the screenshot again (`screenshotAfterWrite`), so if the first one failed the repeat may take it: the same picture of the same version.
- **`add_image` is `openWorldHint: true`** although only the `imageUrl` form reaches out: a hint is per tool. Publishing is `false` as the contract says, also for a person whose new pages are public.
- **Read-only and counting.** Every MCP request is counted for the limits and abuse signs (`rate-limit.ts`), which the contract excludes. No tool records a last-seen time, a view or anything made lazily. For OAuth callers every request also goes through the OAuth library's `validateToken`; its internals were not read, and it cannot differ by tool.

## Found, not changed

`take_down_artifact`'s description says "call this again and use the number of the new answer: every call is a new take-down". By the code (c:1268, s:2514) a second call on a page already down is refused with `conflict` and gives no number (`get_artifact` shows it). Descriptions are out of scope.

## Acceptance criteria

1. `tool-annotations.test.ts` passes; a one-off script compared the dumped `tools/list` with the README rows: 26 and 26, equal.
2. The table above; no tool that writes has `readOnlyHint: true`.
3. `tools/list` dumped in workerd at `441aef5` (main) and `0b5221c`, `del(.annotations)` on both (`jq -S`), `diff`: **empty, exit 0** (26 tools each). On main only `read_page` and `list_comments` had annotations, both `{readOnlyHint: true}`.
4. Below.

## Checks

Scratch clone at `0b5221c` after `npm ci` and `npm run build:app`; the later commit adds only this record and the status.

| Command | Exit | Count |
| --- | --- | --- |
| `npm run check` | 0 | |
| `scripts/deploy-guard` | 0 | |
| `shellcheck scripts/smoke` | 0 | |
| `bash scripts/test-scripts 441aef5` | 0 | shadowing 50 passed |
| `npx vitest run --project workers` | 0 | 2075 passed |
| `npx vitest run --project view` | 0 | 521 passed |
| `npx vitest run --project smoke` | 0 | 55 passed |
| `npx vitest run --config vitest.browser.config.ts <chat-preview.test.mjs>` | 0 | 70 passed |

No browser or smoke time added.
