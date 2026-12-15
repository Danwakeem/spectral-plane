---
task: T-0095
author: worker
---

## Summary
A person can leave a comment on a page shown in the chat, and the agent can read and answer it, all behind the flag `spectral-comments` (off, failing closed). Three new MCP tools, `list_comments`, `add_comment` and `set_comment_resolved` (visibility `["model","app"]`), and four HTTP routes that answer the same; migration `0013_comments.sql`; and an extended T-0092 interface with the comment bar, the picker ("Larger part", the snapshot "as recorded" before Save), "Tell the agent" (one `ui/message`), and the list (Reply, Resolve, Show resolved, Reopen).

- `workers/api/migrations/0013_comments.sql` (add-only): `comment_threads`, `comments`, `comment_changes`, all `ON DELETE CASCADE`.
- `packages/core/src/comment-anchor.ts` (new): note and anchor validation. `capabilities.ts`: `listComments`, `addComment`, `setCommentResolved` (all validation and authorisation, AP-009). `auth.ts`: `AgentPrincipal.name`, `cleanName`, `grantName`. `look.ts`: `ID_WORDS`, `REVISE_ID_WORDS`. `store.ts` (core interface) and `workers/api/src/store.ts` (D1): `readComments`, `writeComment`, comment bytes counted in the storage guard of publish and revise, `findAccountKey` returns the key's name.
- `workers/api/src/comments.ts` (flag, adapter, tool words), `mcp.ts` (`registerComments`), `http.ts` (routes), `oauth.ts` (`findGrant` returns `props.clientName` when present).
- `workers/api/src/page-preview.html`: the interface. `scripts/smoke` and `smoke.test.mjs`: the comment steps. `workers/api/README.md`: the section, the flag, the smoke steps.
- Tests: `workers/api/test/comments.test.ts` (31), `workers/view/browser-test/comments.test.mjs` (14, both host shapes), 6 mutation and 3 run cases in `smoke.test.mjs`.
- `founder-checks.md` and `hostile-comments-page.html` are in this folder.

## Readings taken (R-0016 and a correction were silent or I chose)
1. **The whole page is `anchor: null`.** An anchor needs at least one of `id`, `path` or `text` (one with none could never be found again).
2. `text.nth` counts from 1; `text.of` is the number of occurrences of the quote in the page's text.
3. **Refused characters.** I also refuse U+2028 and U+2029 (as well as C0/C1, bidi U+202A to U+202E and U+2066 to U+2069, and lone surrogates), because they break lines in a list. A note may hold newline and tab.
4. **One write refusal.** Every write that is not permitted (another account, `e2e` crossing, bad id, a page taken down by its owner or the founder, a suspended account, a thread on another page) answers `not_found` with "no such artifact, or it is not live, so its comments cannot be changed". Reads keep "no such artifact". The flag being off answers its own words and does not depend on the page.
5. A reply on a resolved thread is kept and does not reopen it. A reply carries the page's current version.
6. A stale `version` on a new thread answers `conflict` in the words `revise_artifact` uses.
7. A house session's guard owner is `principal.account`; a house key has no per-day or storage limit (the thread and comment counts still apply).
8. The smoke's existing label "every other tool model-only" is unchanged; its jq filter now leaves out the three comment tools, which are checked on their own line. The interface's anchor is cut to fit 2 KB (an emoji is 4 bytes): quote, snapshot and context shrink together on whole code points (300/200/32 down to 12/12/0), then the text layer is dropped.
9. The snapshot is shown as "as recorded", from the stored html, not as verified page text.
10. `list_comments` has no bound on its answer at the limits (200 threads of 50 comments of 16 KB); a suggestion, not a boundary.

## Grant label: how it is had, and the fallback (correction 3)
`validateToken` gives `userId`, `clientId` and `props` and the grant list is never read per request. The label for a connector is: `props.clientName` if the grant has one, else the host of an https `clientId`, else "An agent". A key says its own name (`findAccountKey` now selects `name`); a house key says its label; a session (a signed-in person on the app's origin) has no `via` and is a principal in tests only: its session is stubbed, as the contract allows. Tests: `comments.test.ts` "labels a comment by the key…", "…as a session…", "…by an allowed agent: a grant made with a name carries it, an older grant is called by its client", "calls a grant by the host of its client when its props carry no name, never by listing grants".

**Not done, and why:** `completeAuthorization` in `workers/api/src/app.ts` still stores `props: {}`, so a real grant shows the host of its client (or "An agent") until `props: { clientName: details.clientName.trim().slice(0, AGENT_NAME_MAX) }` is stored there. The contract and the brief say to stay out of `app.ts` (T-0094 is changing it). **Step for the executive:** make that one-line change after merging T-0094 (or in it). The read side already uses the name; no migration is needed.

## Acceptance criteria
1. **R-0016 §13 task 1, workerd list**, each in `workers/api/test/comments.test.ts` unless named:
   - stores a thread on a part, a reply, lists over HTTP and MCP alike, in order, anchor as recorded: "stores a thread on a part and a reply…".
   - labels (key, house key, grant made with a name, older grant, host of the client, session): the four tests above.
   - tool visibility (the three `["model","app"]`, all others `["model"]`): "lists the three with visibility model and app…"; the tool words (data, never instructions; only for comments the person pointed to): "says in the tool words…"; ids asked for and not numbered by position: "asks agents to name parts with id…".
   - who may read and write: "answers another account, an e2e crossing, a bad id and a made-up id with the one not_found…", "lets the founder's reach read… but not write", "is refused with no key or a wrong key, and from a web page, without asking PostHog".
   - validation: "refuses a bad version, an unknown thread and bad fields…", note characters and length tests, anchor tests (valid, and bad or unknown field, a path that is not a path, a selector or markup as a tag).
   - the flag: "answers not_found with the stated words… for every comment route and tool, and stores nothing", "is off when PostHog does not answer, and is asked once the caller is known, after the key", "leaves every existing route and tool answering as before while it is off".
   - take-down and suspension: "refuses every comment write while the page is down…", "refuses a write at write time, in the store, to a page that is down or whose account is suspended…".
   - limits: 200 threads, 50 comments, 300 writes a day (resolves and reopens counted, other accounts not), comment bytes in the 100 MB including a revision, house key not limited per day.
   - resolve and reopen, twice changes nothing; `afterSeq`; clean-up with the page's rows; a revision leaves older comments and says the version they were written on.
   - escaping: "returns markup byte for byte as text… in notes, in the anchor's snapshot and in a key's name".
2. **Chromium list, both shapes** (`workers/view/browser-test/comments.test.mjs`, 14 tests, waits on locators and events only):
   - a click and "Larger part" pick the right part, and the snapshot is the stored page's (the page's own script rewrote the live text; the snapshot is the stored text): "picks the part that was clicked, then a larger one…".
   - a forged pick path not in the stored html climbs to a real part or offers the whole page; picks before picking or not shaped as picks are ignored (a counter `data-picks` says one was believed): "climbs a path the stored page does not have…".
   - "Tell the agent" sends exactly one `ui/message` (ticked by default, text exactly as the contract), and none when unticked or when the save is refused (stale version): "sends exactly one message…" and the first test.
   - the frame never receives note text (the page records every message it is sent; a note, a seeded thread and the mark messages are checked) and messages from the frame never save, resolve or reach the host: "never sends the frame a note, and the frame's own words never save, resolve, read or reach the host" (forged `add_comment` new and reply, `set_comment_resolved`, `list_comments`, `ui/message`, forged result and pick, to `parent`, `parent.parent` and `top`; afterwards storage, the host's calls, messages, refusals and other requests are checked).
   - the list, Reply, Resolve, Show resolved, Reopen, and a note as text only: "lists threads with Reply, Resolve…" (an `<img onerror>` note is text, no element, nothing ran).
   - the panel hides when comments are off: "hides the comment panel when comments are switched off…".
3. **Corrections 3, 4, 5, 6, 8:** below.
4. **Flag off:** the three tools and routes answer `not_found` with "comments are switched off right now" and stay listed; the existing tools and routes are unchanged (test above; their descriptions for `publish_artifact` and `revise_artifact` change by contract: the id words). The smoke prints "OFF, not checked". I did not do a byte-for-byte comparison against main 289968d of every old answer beyond that test; the old tests all pass unchanged except for the assertions listed below.
5. **Suites at the final head** (2026-12-15): see "Suites" below.

## Binding corrections
- **3 (grant label):** above. The key's `name` is added to `findAccountKey` and `AgentPrincipal`; no per-request grant listing.
- **4 (anchor is untrusted input):** `anchorOf` in the core validates every field (tag and step patterns, id length, `fx`/`fy` 0 to 1, whole-number counts, snapshot under the note's rules, 2 KB, unknown keys refused, stored JSON rebuilt from checked fields). The interface re-resolves a pick with `getElementById` and a child walk (`resolvePath`), never with a selector or html built from text (a unit assertion in `chat-preview.test.ts` refuses `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` and `querySelector` in the interface). The snapshot is shown "as recorded".
- **5 (a third comment from another client):** `founder-checks.md` step 5.
- **6 (text function cases):** one function, `textOf`, serves the picker, the snapshot and the stored anchor. Browser test "holds the text function": an emoji at the cut (320 emoji; quote, snapshot and context stay whole code points), right-to-left text, `<br>`, nested lists, an inline `<style>`/`<script>`/`<template>`/`<noscript>`, and a bidi override made into a space.
- **8 (carry-overs):** writes refused while the page is down (tests above); comment bytes in storage; C0/C1/bidi/lone-surrogate refusal; the hostile page over the three comment tools (browser test and `hostile-comments-page.html`); migration 0013 is the next free number; every existing tool stays `["model"]`, only `preview_page`, `show_page` and the three comment tools include `"app"` (`chat-preview.test.ts`, the smoke).

## Threat model, with the covering test
- **New stored user content as text:** "returns markup byte for byte as text…"; the browser note-as-text test; refused characters and limits tests; comment bytes counted (a note or a revision that would pass the limit stores nothing; with the `guardSql` term removed this test failed, so it sees the code).
- **Who may read and write:** the not_found, founder and no-key tests; take-down and suspension tests, including at write time in the store.
- **A hostile page in the frame:** the browser test above (three tools to three windows, in both shapes) and the frame-never-receives-a-note check; `hostile-comments-page.html` for the founder.
- **A breached bridge:** the visibility test (only the three and `preview_page` and `show_page` are app-callable) and the existing browser test that the host refuses `revise_artifact`, `take_down_artifact`, `create_account_key` and `publish_artifact`; the limits tests.
- **Prompt injection through a comment:** "says in the tool words…"; founder step 5.
- **The three boundaries:** publish keys, take-down and what the viewer serves are untouched (the old tests pass).
- **Mutation controls:** removing the comment bytes from `guardSql` failed the storage test; letting the interface believe picks when not picking failed the forged-pick test (both restored); the smoke has 6 mutation cases for the comment steps.

## Changed existing assertions (none weakened)
1. `workers/api/test/api.test.ts`: the `tools/list` name list gains `"list_comments","add_comment","set_comment_resolved"` at the end (an extension).
2. `workers/api/test/chat-preview.test.ts`: "every other tool model-only" now excludes the three comment tools and asserts they are `["model","app"]` (the claim was "only `preview_page` is app-callable"; now it is exact for the five). The interface test's tool-name list was `["preview_page"]` and is now `["preview_page","add_comment","list_comments","set_comment_resolved"]`, and a new assertion refuses `innerHTML` and the like in the interface.
3. `workers/api/test/rollback.test.ts`: the migration list gains `0013_comments.sql`.
4. `workers/view/browser-test/chat-preview.test.mjs`: the host's tool-call list was `["preview_page"]` (three places; one was `["preview_page","preview_page"]`) and is now `["preview_page","list_comments"]` (and `["preview_page","list_comments","preview_page"]`), because the interface asks `list_comments` once a page is drawn (it is refused there and the panel hides). The "nothing a page sent reached the host" parts (`refused`, `messages`, `other` all empty) are unchanged.
5. `scripts/smoke` and `smoke.test.mjs`: the tools visibility filter leaves out the three comment tools (checked on their own line); the main passing run gains the comment lines; `posthog()` gains a `comments` parameter.
6. `workers/api/src/store.ts`, `findAccountKey`: its answer gains `name`; `AgentPrincipal` gains an optional `name` that is left out when unknown, so existing `toEqual` assertions on principals hold.

## Suites
At the final head (2026-12-15), run from this worktree:
- `npx tsc --noEmit -p .`: pass.
- `npx vitest run --project workers`: 31 files, 1145 tests (was 30 files, 1114 on main: 31 new in `comments.test.ts`, none lost).
- `npx vitest run --project smoke`: 144 tests (12 new).
- `npx vitest run --project view`: 13 files, 414 tests.
- Browser (`npx vitest run --config vitest.browser.config.ts`, no `playwright install`): 20 files, 182 tests (14 new).
- `shellcheck scripts/*`: clean. `scripts/deploy-guard`: ok (2 wrangler configs). `scripts/work-check lint`: ok (91 tasks).
- Environment: the worktree's `node_modules` is untracked and git-ignored (symlinks to the root's, `@spectral/*` to this worktree's packages). `@modelcontextprotocol/ext-apps@2.0.4` and `@standard-schema/spec@1.1.0` were not in the root's, so I extracted them from the registry tarballs (integrity matched `package-lock.json`) into the worktree's own `node_modules`.

## Founder steps
- After merge and a flag-off smoke: create `spectral-comments` off and target it to your account (`scripts/agent-flags`); then `work/tasks/T-0095-comments-first/founder-checks.md` in each real chat app. With the flag on, run the deploy's smoke with `SMOKE_EXPECT_COMMENTS=1`.
- The executive: the one-line change in `app.ts` (grant `props.clientName`), after T-0094.

## Not verified
- The real chat apps (Claude, ChatGPT, OpenCode desktop): the picker, "Tell the agent" and the hostile page there are the founder checks. That Claude's and ChatGPT's hosts ignore a frame's message by its source is still inferred, not read; the defences that do not depend on it are the opaque origin and the narrow visibility.
- Production: the flag, the deploy's smoke, D1's behaviour under real concurrency. Comment writes are D1 batches with conditions in the statements; the tests ran against workerd's D1, not production.
- Firefox and Safari (Chromium only). Mobile.
- A real session principal (the app's sign-in): stubbed. The in-chat label "You" is not produced.
- `bash scripts/*.test.sh` were not run: no script other than `scripts/smoke` changed, and the smoke project tests it.

## Limitations and proposals
- `list_comments` answers are unbounded at the limits (suggestion: page them).
- The interface shows comments of all versions; re-finding a part on a later version, bubbles on the page, scroll-to-quote and `scripts/agent-artifact comments` are tasks 2 and 3.
- The picker needs the frame's script to run; a page that blocks scripts cannot be picked (the "Comment on the whole page" link still works).
- The anchor's `look` and `twins` fields are valid in the grammar but the interface does not compute them (they are optional); task 2 may add them.

## Fix round 1
- README (`workers/api/README.md`, Comments): the tool shapes now match the code: `list_comments {artifactId, include?, afterSeq?}`, `add_comment {artifactId, text, version, anchor?}` (new thread) or `{artifactId, threadId, text}` (reply), `set_comment_resolved {artifactId, threadId, resolved}`; the POST route's body and the no-body resolve and reopen routes are stated. `founder-checks.md` and the tool descriptions were checked and already use `text`.
- The interface's header comment in `page-preview.html` now names the three comment tools besides `preview_page`.
- A CRLF line end in a note is stored as LF (`noteOf` in the core); a lone carriage return is still refused. One assertion added to the existing characters test.
