# T-0207 result

## What changed
- `workers/api/src/page-preview.html`: new `tellPage()`, called from the frame's `load` event (so on the first draw, Reload and a newer version, since each sets `srcdoc` again). It posts `{speckPageId: <artifact id>, speckTitle: <title>}` to the frame, plain text, nothing else. No timer.
- `packages/core/src/templates/board.ts`: for "anywhere else" (not `/a/`, not `/_frame/pages/<id>`) the start text is unchanged; a new listener (`if(!pub&&!fid){…}`) accepts a message only from `window.parent`, with `speckPageId` a string of exactly `[0-9a-fA-F-]{36}` and `speckTitle` a string of at most 500 characters, and then sets the `FRAME_PROMPT` with the id and, put in last, the title, by `textContent`. Anything else is ignored. The frame branch is untouched.
- `workers/view/browser-test/chat-preview.test.mjs`: one case (run in both host shapes).
- `workers/api/README.md`: the board prompt sentence says what the preview posts and the rules.

Not shared with the frame branch: `FRAME_PROMPT` is inlined a second time in the board's script (about 2.5 KB more html) so that the frame branch's text, and the existing assertions in `app-templates.test.ts` that match it, stay byte for byte as they were.

## Acceptance criteria
1. Met. Browser test: a board published through the API and drawn in the chat host shows `titled "<title>", with the page id <id>`, no "paste this page".
2. Met. The test title is `Q"4" <b>PAGE_ID</b> PAGE_TITLE PAGE_ADDRESS`: shown verbatim, no `<b>` element in the prompt.
3. Met, in the same test: from the parent, a short id, a non-text title, a 600-character title, a non-string id, a missing id; from the page itself (not the parent), a valid message: none changes the prompt. A valid message sent after them shows ("Fine"), proving the earlier ones were read and ignored. Not mutation-tested.
4. Met. `app-templates.test.ts` (17) and the whole workers project pass with no test changed; `browse-react.test.mjs` passes.
5. Met: one case in `chat-preview.test.mjs`; refusal rules in the same case (the cheapest place that runs the template's script; workerd has no DOM). Extra time: about 1 s per host shape. `npm run check`, `npm run lint:react`, `npm run build:app` pass.

## Scope item 4: do existing boards pick this up?
No, they need the template applied again. The preview now posts the message to every page, but a page ignores it unless its own script has the new listener. A copy of the template is an ordinary page and "never changes when a template does" (`templates/index.ts`); T-0189 likewise changed only the template and the founder's board was fixed separately (revised to version 23, reference in `work/board/`). New boards made from Browse after this merges work in chat. The founder's own board (and any older copy) needs a `revise_artifact` with the new script (the same one-line listener; also in `work/board/page.js`/`page.html`, which I did not change: not in scope and it is a published page). Until then it keeps showing "(paste this page's public link here)" in a chat.

## Commands
- `npm run build:app`: ok.
- `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/chat-preview.test.mjs`: 44 passed (first run of the new case failed on my test's wait for a hidden `<pre>`; fixed with `state: "attached"`).
- `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/browse-react.test.mjs`: 4 passed.
- `npx vitest run --project workers`: all pass (see report for count).
- `npm run check`, `npm run lint:react`: pass.

## Not done
`work/board/page.*` and the founder's published board not changed. `sdk.test.mjs` not run.
