---
task: T-0207
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 58bba9542352ea0c69afba8c136bd2f3ce68c812
verdict: pass
---

# T-0207 verification

Reviewed `git diff origin/main..5ae3443` in the worktree: `workers/api/src/page-preview.html` (`tellPage()` on the frame's `load`), `packages/core/src/templates/board.ts` (a listener only in the "anywhere else" branch), one case in `workers/view/browser-test/chat-preview.test.mjs`, one README paragraph.

## What I ran

| Command | Result |
| --- | --- |
| `npm run check` | pass |
| `npm run lint:react` | pass (0 warnings) |
| `npm run build:app` | pass |
| `npx vitest run --project workers` | 58 files, 1532 tests pass |
| `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/chat-preview.test.mjs` | 44 pass |
| `… browse-react.test.mjs` | 4 pass |
| `… page-state-react.test.mjs` (the other browser file that uses the board template) | 1 pass |
| My own probe (Playwright, scratch only): the built template html in a sandboxed `srcdoc` frame under a parent page, plus top-level loads at `/a/…`, `/_frame/pages/<id>`, `/elsewhere` | all checks below as stated |
| A temporary extra case in `chat-preview.test.mjs` (run with `-t`, then the file restored byte for byte; `git status` clean): publish a board titled "First", draw it, revise to version 2 titled "Second" through `POST /v1/artifacts/{id}/versions`, press Reload, Reload again; then a plain non-board page with its own `message` listener | pass in both host shapes |

`sdk.test.mjs` and the other browser files were not run (they do not touch the board template or the chat preview).

## Acceptance criteria

1. **Pass.** In the real chat-preview stack the board's prompt reads `titled "<title>", with the page id <id>` and no "paste this page" (worker's case, re-run). My temporary case shows the message is sent again on Reload and on a newer version: after revising to version 2 with title "Second" and pressing Reload the prompt names "Second"; a second Reload redraws and names it again. `tellPage()` runs from the frame's `load` listener, no timer.
2. **Pass.** Probe with the title `Q"4" '5' <b>x</b> <img src=x onerror=alert(1)> PAGE_ID PAGE_TITLE PAGE_ADDRESS $& $' ${x}`: shown verbatim inside `titled "…"`, the id appears once in its place, `#board-prompt *` matches 0 elements. Substitution is `split/join` (no `$` patterns), id first, title last, then `textContent`. The id is `[0-9a-fA-F-]{36}`, so it cannot contain a token; the title, put in last, is never scanned for tokens.
3. **Pass.** Probe, each against the paste-the-link start text, none changed it: id of 37 and 35 characters, id with a trailing newline (the regex is anchored `^…$` without the `m` flag), non-hex id, title of 501 characters, title as an array, title as an object with `toString`, `{speckTitle}` alone (the app frame's shape), a string, `null`, `{speckMark}`, and a valid message posted by a sibling frame (source not the parent). A title of exactly 500 is accepted. The worker's browser case also covers a self-post from the page.
4. **Pass.** `/a/`: the listener is registered only under `if(!pub&&!fid)`; probe at top level `/a/abcdefghij` posting a valid message to itself: prompt unchanged, still the page's address. `/_frame/pages/<id>`: the frame branch is byte for byte as before (only that branch's `{speckTitle}` listener reacts, as on main). All existing tests pass with none changed (`app-templates.test.ts` included).
5. **Pass.** One case in `chat-preview.test.mjs` with an odd title; refusal rules in the same case (workerd has no DOM, so a browser is the cheapest place that runs the script). Check, lint and build pass. About 1 s per host shape added.

Copy: probe stubs `navigator.clipboard.writeText` inside the frame, sends a message titled "CopyMe", opens the dialog and presses Copy: the copied text equals the shown prompt and names "CopyMe" (the handler reads `pre.textContent` at click time).

## Other checks from the brief

- **Messages do not collide.** `page-comments-lib.js`'s frame listener is an `else if` chain on `speckPick`, `speckMark`, `speckBubbles`, `speckGo`, `speckPlace`, `speckWhere`, `speckFocus`, `speckGoTo`; `{speckPageId, speckTitle}` matches none and is ignored. The preview's own listener only reads messages from its frame, and the new message goes the other way. The reused key `speckTitle`: in the chat preview the board's frame branch (the only code that reads `speckTitle` alone) never runs (the path is `about:srcdoc`), and the new listener requires `speckPageId` too; in the app's frame the new listener is not registered, so the app's `{speckTitle}` is handled exactly as before. A plain page with its own listener in the preview receives the message and is otherwise unaffected (temporary case).
- **Other embeddings.** `/a/` is served with `frame-ancestors 'none'` and registers no listener anyway; the app's frame is `frame-ancestors 'self'`. In a chat the `srcdoc` frame's parent is the preview. The only other way to feed it is to host a copy of the html elsewhere (a downloaded file or another site framing its own copy) and post a message from the parent; at top level `window.parent === window`, so only the page's own scripts can (probe at `/elsewhere`: a self-post is accepted, like the existing frame branch at top level on main). The worst result is a wrong id or title in text the person copies to their own agent; the agent then fails to find the page or finds one the person owns. No key, link or visibility is carried. Not a boundary.
- **Size.** The template html is 30,891 bytes; the limit on a page's html is `MAX_HTML_BYTES` = 1,048,576. No other size limit on a template.
- **Docs.** The README paragraph matches the code (parent only, 36 hex characters and dashes, at most 500 characters, `textContent`, nothing else carried).
- **Scope item 4.** "Existing copies need the new html; they do not pick it up" is correct: a copy is an ordinary page (`templates/index.ts`: "A copy never changes when a template does"), as T-0189 found. The statement about the founder's own board is not quite right, see suggestion 1.

## Blocking findings

None.

## Non-blocking suggestions

1. **Result, scope item 4: the founder's board has no prompt to change.** The reference copy of the founder's board (`work/board/page.html`, `page.js`, version 23) has no "How it works" prompt, no `board-prompt` and no `message` listener (`grep -c "board-prompt\|PAGE_ADDRESS\|message" work/board/page.js` → 0). So "the same one-line listener" would do nothing there: the founder's board would need the whole prompt dialog first, or the founder could use a fresh copy from Browse. I did not read the live page (no production access), so if a later version added the prompt, the result's wording holds.
2. **Stale id in one race.** `tellPage()` reads the module-level `artifactId`, which a new `tool-result` sets before `load()` finishes. If a second tool result for another page arrived while the first page's frame was still loading, the old page could be told the new id with the old title. MCP Apps hosts give each tool call its own frame, so no real client does this today; storing the id in `stored` (set together with the title) would remove it.
3. **Shared code.** `FRAME_PROMPT` is inlined twice (~2.5 KB). A `say(id, title)` defined once before the branches would keep both prompts identical by construction; the worker's reason (keep the frame branch's text and its assertions untouched) is fair, so this is optional.
4. **Template version.** `Template.version` is documented as "raised when the template's page … changes" and stays 1 here (T-0189 and T-0197 did not raise it either). Either raise it on page changes or change the comment.
5. An empty title is accepted (`titled ""`). The preview only sends the stored title, which a publish requires to be 1 to 200 code points (`MAX_TITLE_CODE_POINTS`), so it does not arise; 200 code points are at most 400 UTF-16 units, so every real title passes the 500 check.

## Note from the executive
The branch was replayed onto `main` after T-0206 merged (no conflict); `reviewed_head` names the replayed commit, whose change is the one reviewed. The checks named below were run again on it. Suggestion 1 is taken to the founder: boards already published do not pick this up, and the reference copy of the founder's board has no prompt dialog. Suggestions 2 to 5 are left as notes.
