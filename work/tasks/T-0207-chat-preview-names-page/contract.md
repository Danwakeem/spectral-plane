---
id: T-0207
title: The board's prompt names its page when shown inside a chat
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
The board template (`packages/core/src/templates/board.ts`) shows a "How it works" prompt for the person to paste into their agent. On the public link it names the page's address; in the app's frame it names the page id and title (the `FRAME_PROMPT`, filled from the frame's path and a `speckTitle` message). Inside a chat (the MCP Apps preview, `workers/api/src/page-preview.html`) the page runs from `srcdoc` and cannot know which page it is, so the prompt says "(paste this page's public link here)". The preview does know the page's id and title. Tell the page, so the prompt names the page there too.

## Scope
1. `page-preview.html`: after the page's frame has loaded (and again when the page is reloaded or a newer version is shown), post one message to the frame that carries the page's id and its title, as plain text values. Follow the pattern of the existing messages to the frame (`speckMark`, `speckPick`, …) and of the app's `speckTitle`. Wait for the frame's load event; no timer (FDN-027).
2. `board.ts`: in the branch for "anywhere else" (not `/a/`, not the app's frame), keep the paste-the-link wording as the start state, and on a message from `window.parent` that carries an id of exactly the 36-character id shape the frame branch already accepts and a title that is text of at most 500 characters, show the `FRAME_PROMPT` with that id and title, the title put in last and set with `textContent` exactly as the frame branch does (T-0197 made the chat preview safe for odd titles; do not weaken it). Anything else in a message is ignored. Share the code with the frame branch where that is simple.
3. The message says nothing about who can see the page and carries no link, key or secret. A page other than the board that ignores the message is unaffected.
4. Say in the result whether boards already made from the template pick this up by themselves or need the template applied again (read how T-0189 answered this for the "updated" time), and what the founder's own board would need. Do not change any published page.
5. Docs: one or two sentences in `workers/api/README.md` where the chat preview's messages to the page, or the board template, are described.
- Out of scope: the public viewer, the app's frame behaviour, the prompt's wording apart from which variant is shown.

## Acceptance criteria
1. In the chat preview, a board made from the template shows the prompt naming the page id and the page's title in place of "(paste this page's public link here)".
2. A title with quotes, angle brackets or the token words (`PAGE_ID`, `PAGE_TITLE`, `PAGE_ADDRESS`) is shown as text and not read as a token or markup.
3. A message with a wrong-shaped id, a non-text or over-long title, or from a source other than the parent, changes nothing.
4. On `/a/` and in the app's frame the board behaves as before; existing tests pass unchanged.
5. Tests: one case in the existing chat-preview browser test (`workers/view/browser-test/chat-preview.test.mjs`, with its host under `chat-preview-host`) for criterion 1 with an odd title; the refusal rules (criterion 3) in the cheapest existing place that runs the template's script (see `workers/api/test/app-templates.test.ts` and how T-0189/T-0197 tested the template). `npm run check`, `npm run lint:react`, `npm run build:app` pass.

## Budget / stopping condition
About 60 tool steps. If the preview cannot tell the frame without a timer, stop and report. Do not use `git stash`. Never run `playwright install`; run browser files with `npx vitest run --config vitest.browser.config.ts <file>`, one run at a time (another worker may be running browser tests at the same time: if a browser test times out once, run that file again alone before treating it as a failure).
Review rounds: 0
