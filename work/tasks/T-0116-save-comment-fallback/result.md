# T-0116 result

## What changed
- `workers/api/src/page-preview.html`: `writeComment` now tries `save_comment` and, only when the host refuses it, retries once through `add_comment`, then remembers (`saveGone`) for the rest of the view's life. Failures of Save and Reply show: "The comment was not saved. You can try again, or ask the agent in the chat to add it." followed by the host's or server's message. The typed text stays in the box (Save does not clear it on failure; Reply's field is kept).
- `workers/view/browser-test/chat-preview-host/host.js`: new `hostRefuses` option; a listed tool is answered with a JSON-RPC error ("MCP Resource not found"), like ChatGPT.
- `workers/view/browser-test/save-comment.test.mjs`: two tests per shape (proxy and direct): a refusing host (Save then Reply, exactly one stored comment each, `typed` NULL as `add_comment` leaves it, `save_comment` asked once only) and a server refusal (4001 characters: shown once, text kept, one `save_comment` call, no `add_comment`, nothing stored). The existing tests are unchanged and pass.
- `workers/api/README.md`: one paragraph on the fallback.
- Server code untouched; `save_comment` visibility unchanged.

## How a host refusal is told from a server refusal, and a lost answer
Our server refuses a write only as a tool result with `isError` (shown, never retried). A JSON-RPC `error` answer comes from the host, but it does NOT prove the call never reached us: a host that forwarded `save_comment` and then failed itself (timeout, dropped connection, 5xx) answers the same way after our server wrote (review finding B1). So an `error` answer is never retried blindly:
1. The view asks `list_comments` (`include: "all"`, `afterSeq` = the page seq it last loaded). Reply: the thread has more comments with exactly the typed text (trimmed) than the view's held copy of that thread had. New thread: a thread whose id the view did not know and whose first comment has exactly that text. An older comment with the same words is in the held copy or in a known thread, so it is not counted. Only another writer posting identical words in the same short window could be mistaken for ours.
2. Found: shown as saved, no retry, `save_comment` stays in use.
3. Not found: one retry through `add_comment`, then `save_comment` is dropped for this view.
4. The check fails: no retry; the not-saved message shows and the text stays. The attempt is kept (`unsettled`, keyed by page, thread and text, with its baseline). Pressing Save again with the same words checks first: if the first write landed it is found and shown as saved; if the check works and it is not there, it writes normally. So at most one comment is stored whenever the check can run. Not guaranteed: if the check keeps failing, the person can be shown "not saved" for a comment that is stored, and a different wording or a reload loses the memory of the attempt (a retyped identical note after reloading the view is a new write).

## Fixes after review (B1)
Before: every `error` answer was retried, so a lost answer after the write stored the comment twice. Now as above. Tests added in `save-comment.test.mjs` (both shapes): a host that forwards then throws (new thread and reply: one comment each, `typed: "view"`, no `add_comment`), and a check that fails too (no retry, message, text kept, Save again finds it, one comment). The test host gained `hostLoses` and `listFailsAfterLoss`.

## Commands (on branch t-0116-clean, current main)
- `npm run build:app`, `npx tsc --noEmit -p .`, `npm run lint:react`: clean.
- `npx vitest run --project workers`: 40 files, 1187 tests pass.
- `npm run test:browser`: 24 files, 286 passed, 3 skipped (289). The earlier "28 files, 298" was counted on the original branch, which was based on an older main that still had 4 more browser test files; 24 files is right for current main (282 before this fix, plus 4 new tests).
- `scripts/work-check lint`: 111 tasks ok.

## Other app-only tools
`preview_page` is the only other app-only tool the view calls (`list_comments`, `add_comment` and `set_comment_resolved` are model and app). It has no fallback: the page html comes only through it. In ChatGPT it evidently works (the view loads), so this is a note, not a fix.

## Proposal (not done)
Widen `save_comment` to `["model","app"]`. Pro: hosts that refuse app-only calls would work without a retry. Cost: the model would see it and could write comments labelled as typed by a person, which R-0017 §4 prevents on purpose; it would weaken the "typed" label for every host. The fallback keeps that guarantee and costs one refused call per view. Recommend keeping the fallback.

## Deviations
None. The refusal stand-in refuses named tools (`save_comment`) rather than all app-only ones, because `preview_page` is app-only too and the view must load.

## Not verified
Not tried in the real ChatGPT. The cause (the host refuses the app-only call) is still the working explanation; if ChatGPT's refusal arrives some other way than a JSON-RPC error, the fallback would not trigger.

## Founder steps
In ChatGPT, open a page with the chat view, press Comment, pick a part, type a note and press Save with "Ask the agent to do this now" ticked, then again unticked. Each should show "Saved as comment #N." and the comment appears in the list; with it ticked the agent also gets the message. Reply to a thread too. The comments will show as written by the connection (agent label), not "typed", in that host.

## Founder proof
2026-12-15, the founder in ChatGPT after the deploy of #160: "The comment save works in ChatGPT now". This confirms the fix in the real host; the cause stays an inference (the host refuses the app-only tool).
