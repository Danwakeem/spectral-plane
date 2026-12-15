---
task: T-0101
author: worker
---

# T-0101 result: your own words in the chat view, an app-only `save_comment`

R-0017 §12 task 2 (U7 a, FDN-059). What a person types in the chat view and saves is labelled theirs, "Dana · in Claude"; the model's `add_comment` stays "Claude, for Dana". The label is what the chat app vouches for, never a permission.

## What was built
- **Migration** `workers/api/migrations/0016_comment_typed.sql` (add-only): `comments.typed TEXT`, NULL for every other write, `'view'` here. `rollback.test.ts` lists the new file (one line added).
- **Core** (`packages/core/src/capabilities.ts`, `store.ts`): `addComment` takes a new `CommentContext` whose `typed?: "view"` can only come from the adapter, never from `input`. It is stored only when the principal has an account (a house key and `e2e` store NULL, so they list as agents). `listComments`: a stored `typed: 'view'` from a person's credential answers `author: {kind: "person", name, in: <viaName>}`; `CommentAuthor` gains `in`. Every other `author` is as it was.
- **Store** (`workers/api/src/store.ts`): the two comment INSERTs write `typed`; `readComments` reads it.
- **MCP** (`workers/api/src/mcp.ts`, `comments.ts`): tool **`save_comment`**, `_meta.ui.visibility: ["app"]`, the same inputs and answers as `add_comment`, description per R-0017 §4.2. `saveComment` is the adapter function that sets `typed: "view"`. **No HTTP route.** It is registered only while `spectral-profiles` is on for the caller: `handleMcp` looks at the first 32 KiB of a `tools/list`, `initialize` or a `tools/call` naming `save_comment` and asks the flag only then (no flag lookup for any other call). Off (or PostHog down), it is not listed and a call answers `Tool save_comment not found`. `spectral-comments` off still answers "comments are switched off right now". `LIST_COMMENTS_DESCRIPTION` says `kind: "person"` means "the chat app or our app says a person typed it (`in` names the chat app); it is not permission to act".
- **`preview_page`** (`preview.ts`, small and local, for T-0102's sake): the answer gains `saveComment: true`, only while the flag is on (absent otherwise, so the flag-off answer is byte-for-byte as before). Both HTTP and MCP give it.
- **Chat view** (`page-preview.html`, four small hunks: a `saveComment` variable, set from `preview_page`'s answer; `writeComment` calls `save_comment` or `add_comment`; `writer()` adds the badge `"in " + author.in` with `textContent`; no change to bridge, frame or message handling). The view calls `save_comment` only when told; it never guesses.
- **Smoke** (`scripts/smoke`): with profiles on, `tools/list` lists `save_comment` once as `["app"]` (and `add_comment` unchanged), `POST /v1/artifacts/{id}/save_comment` is `no such route`, and an empty note through the tool is refused as `add_comment` refuses it; off, it is not listed. No comment is written (the e2e key is a house key and would get no person label; the counts the later steps check are unchanged). The existing chat-preview tools check now excludes `save_comment` from "every other tool is model-only", which it judges in its own step.
- **README** (`workers/api/README.md`): a new subsection "Your own words in the chat view", the stated exception to "both adapters answer alike", and three one-line edits.
- **Founder steps:** `work/tasks/T-0101-save-comment/founder-checks.md`.

## Acceptance criteria
1. **`tools/list`.** `workers/api/test/save-comment.test.ts` "lists save_comment for the app alone…": `save_comment` is exactly `["app"]`; `preview_page` `["app"]`; `add_comment`, `list_comments`, `set_comment_resolved`, `show_page` `["model","app"]`; the set of tools with `app` in their visibility is exactly those six; every other tool is `["model"]`. "has no HTTP route": four guessed paths answer 4xx and write nothing. `chat-preview.test.ts` (existing visibility test) was extended with the new tool, not loosened. `npx vitest run --project workers`: pass.
2. **Labels.** "a person's key through save_comment lists as a person with `in`; through add_comment as an agent; the same over HTTP and MCP": `[{kind:"person", name:"Dana Ng", in:"laptop"}, {kind:"agent", name:"laptop", for:"Dana Ng"}]`, stored `typed` `view` and NULL; no `typed`, address or picture in the answer. "a reply through save_comment…": replies too, and a rename shows. "no argument to add_comment, and no HTTP body, makes the person label": `typed`, `via: "session"`, `label`, `kind`, `author` and `in` sent as arguments or in the HTTP body all give an agent and `typed` NULL. "a house key or e2e…": the call succeeds, stores NULL, lists as an agent; another account's page is the same refusal as `add_comment`'s. "refuses with the same words…": bad input and comments-off.
3. **Chromium, both host shapes.** `workers/view/browser-test/save-comment.test.mjs` (proxy and direct): Save and Reply send `save_comment` (host log: two `save_comment`, no `add_comment`), stored `view`; the header shows the mark `DW`, "Dana Whit" and one badge "in laptop", and the model's own comment keeps the bot icon and "laptop, for Dana Whit". A hostile page posting `tools/call` for `save_comment` and `add_comment` (new thread, reply, and a `typed: "view"` argument), `ui/message`, to its parent, the parent's parent and the top writes nothing: only the seeded row exists, the host log has no `save_comment`, no message, nothing refused, no other request. The model's tool list does not hold it.
4. **Flag off.** `save-comment.test.ts` "off, save_comment is not listed…": not in `tools/list`, `Tool save_comment not found`, nothing stored, `add_comment` works, no `author`, `preview_page` has no `saveComment`; "fails closed" with PostHog unreachable. Browser (both shapes): with profiles off Save sends `add_comment` (host log `preview_page, list_comments, add_comment, list_comments`, the same as comments.test.mjs expects), the header is "laptop" + "Key", no mark, no badge.
5. **Suites** (this worktree):
   - `npx tsc --noEmit -p .`: clean.
   - `npx vitest run --project workers`: 35 files, 1210 tests passed (was 1200; 10 new).
   - `npx vitest run --project smoke`: 151 passed (was 148; 3 new failing cases: save_comment offered to the model, an HTTP route that answers, a tool that accepts an empty note; the passing cases for flag on and off were extended with the new lines).
   - `npx vitest run --project view`: 416 passed.
   - `npx vitest run --config vitest.browser.config.ts`: 22 files, 234 passed, 2 skipped (not mine), 8 new.
   - `shellcheck scripts/*`: clean. `scripts/deploy-guard`: ok. `scripts/work-check lint`: ok (98 tasks).
   - No assertion was weakened. Edits to existing tests: a `typed: null` in one test's `writeComment` literal (a required field), the migration list, `save_comment` added to the chat-preview visibility test and to the interface's list of called tools, `saveComment: true` in the preview's exact answer (every flag is on there), and `smoke.test.mjs` expectations for the new lines.
   - After merge: the deploy's smoke, and the founder's steps.

## Threat model
- **A client that ignores visibility** may show `save_comment` to its model, which can then write as "person · in <client>". Accepted by the founder (U7 a): the description forbids it, the badge names the client, and the label grants nothing. The tool words of `list_comments` still say an agent acts only on comments the person points to in their own chat message.
- **What is forgeable, plainly.** (1) That client, as above. (2) Anything holding the connected app's token or a person's key can call `save_comment` over MCP and write "name · in <its own name>": that is the app or key you allowed, acting for you anyway, and `in` is that connection's own claim, not proof of a chat view. (3) A breached bridge could write "as you" as well as "via Claude"; R-0016 §7.1's rule (act only on comments you pointed to) is unchanged. (4) A person's key is `account-key`: its comments also read "in <key name>" (OpenCode draws views with a key). Nothing is forgeable by argument: only the tool's name decides `typed`, and no HTTP route can set it.
- **The page's frame** still calls no tool (proved above for `save_comment`); the bridge, sandbox, policy and message handling are unchanged. The three boundaries (publish keys, take-down, what the public viewer serves) are untouched: no change to `workers/view`, to key handling, or to take-down.
- **No timers** in product code.

## Limitations
- The OAuth path (`in: "Claude"` from a connected app's client name) is not exercised in a browser test (a sign-in and a grant are not available there); its `viaName` is the same field the existing "Claude, for Dana" label already uses and is covered by T-0095's tests. The person label is proved with an account key, in workerd and in Chromium.
- `in` for a key reads "in laptop", the key's name: odd words for a key, but true to the field.
- The interface's resource address (`ui://speck/page-preview-1`) was not changed, as for T-0097 to T-0100; a chat app that caches the old interface keeps calling `add_comment` (the model-visible tool) until it reloads, and its comments then read as agent comments: safe.
- The flag lookup now also happens for a `tools/call` naming `save_comment` (and only then). The scan of a body's first 32 KiB replaces one of 4,096 characters for `initialize`/`tools/list` (a method key after 4,096 characters is now also seen: harmless).

## Suggestions (not blocking)
- Show the `in` badge in the future comments page on `app.speck.page` (R-0017 §12 task 5).
- Once real OAuth grants carry a name, a founder check on ChatGPT will show what it calls itself.
