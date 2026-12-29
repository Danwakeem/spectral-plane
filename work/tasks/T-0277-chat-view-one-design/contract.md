---
id: T-0277
title: "The page view in a chat: one design for inline and full screen, with the same controls and one shared state"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

# T-0277: inline works the same as full screen

## Objective

T-0276 redesigned the full-screen layout of `workers/api/src/page-preview.html`: one slim bar (title with an ellipsis, version tag, Comments (N), ⋯ menu), the page filling the rest, comments as bubbles that open a sheet (a popover at 40rem and wider). The founder then said (2026-12-29): "Let's have the inline view work the same" and "We should have the same bubble toggles and what not on the full screen and inline view."

Make inline the same design, with the same controls, and one state shared by both modes. After this task the only differences between inline and full screen are the height the host gives the view, the safe-area insets, and the Expand button.

## Scope

1. **Inline uses the same bar, bubbles, sheet/popover, Comments (N) list and ⋯ menu** as full screen. Nothing is shown under the page inline: the Comment button, the "N open" tag, the Show bubbles and Show resolved checkboxes and the thread cards under the frame go away. Remove the inline-only markup, CSS and code paths that this makes dead; do not leave two implementations.
2. **Inline height**: the page frame stays 640px tall inline (the height the view reports to the host must stay stable: no growing or shrinking when a sheet opens, since the sheet lies over the bottom of the frame as in full screen). If the bar makes the reported total height differ from today's, that is fine; say the new figure in `result.md`.
3. **One state**: bubbles shown or hidden, Show resolved, the open thread, a half-written comment or reply, and a notice all carry over when the host switches between inline and full screen. Bubbles are on by default in both. Remove the separate full-screen bubble state T-0276 added.
4. **Expand**: when the host offers full screen and the view is inline, an Expand control is in the bar (an icon button with an accessible name; if the bar is too narrow for it at 320px, it is the first item of the ⋯ menu instead — one or the other, by CSS). It sends `ui/request-display-mode` straight from the click, as today. Never shown in full screen or when the host does not offer it.
5. **Fix what T-0276's review found** (they apply to both modes now):
   a. After pressing Reply, the text field and **Send reply are visible without scrolling the sheet** at 390×844 and inline at 390 wide (as the comment form's Save already is).
   b. A part chosen from the Comments list, or with Show on page, is **not left behind the sheet**: it ends up in the visible part of the page above the sheet (use the existing scroll call with an offset or close the sheet to a smaller height; no new scrolling machinery, no timers).
   c. **A half-written reply is never lost silently**: actions that rebuild the threads (resolving another thread, Show resolved, saving a new comment, Reload) keep the draft, or the view asks before discarding it.
   d. Pressing **Comments (N) while a note is being written** either works (shows the list and keeps the draft) or the tag is visibly disabled with a reason available to assistive technology.
   e. Tests for the two mutations that survived: a press on the bar must not close the comment form; a theme-only or size-only host change must not close an open sheet.
6. Hosts that offer nothing (ChatGPT, OpenCode, a Claude organization without the side panel) get the new inline design with no Expand control and no errors.
7. Update `workers/api/README.md` ("interface" section) and anything else that describes the cards under the page (`DESIGN.md` if it does).

Unchanged: every message the view sends to the host and when (reply, resolve, reopen, ask the agent, save, reload, size reports' meaning); the view's content security policy; the sandbox of the page inside the view; `mcp.ts`; `PAGE_PREVIEW_URI`; `scripts/smoke`; `page-comments-lib.js` unless a fix in item 5 truly needs it (say why); the public viewer; the React app.

## Tests

The inline comment tests (`workers/view/browser-test/chat-preview.test.mjs`, `comments`, `save-comment`, `sizing`, and others that drive the chat view) are pinned to the cards under the page. Rewrite them to drive the same behaviour through the new design; **do not delete a behaviour's test because its markup went away** — each existing case either still passes, is rewritten to assert the same behaviour (same host messages, same saved result) through bubbles/sheet/menu, or is listed in `result.md` with the reason it no longer applies. Keep browser time roughly where it is (AGENTS.md: a contract that adds more than 15 s of browser time says why). Add: the shared state across a mode switch (bubbles hidden and Show resolved survive; an open thread and a draft survive); the five items of scope 5; Expand in the bar and, at 320px, in the menu.

Run browser files as `npx vitest run --config vitest.browser.config.ts <files>` (never `npm run test:browser` or `playwright install`), plus `npx vitest run --project workers`, `--project view`, `--project smoke`.

## Acceptance criteria

1. Inline and full screen look and behave the same in the test host, at 390 wide and at about 700 wide; screenshots for the founder (untracked, `shots/` in the task folder; made-up page with two open threads and one resolved; dark and light): inline with bubbles; inline with a thread open; inline with the ⋯ menu; inline replying with Send visible; full screen replying with Send visible.
2. Every comment action that worked inline before works now, sending the same host messages; the list of rewritten and retired test cases is in `result.md`.
3. State is shared across a mode switch, and nothing in scope 5 is left.
4. No `setTimeout`/`setInterval` added; no dead inline-only code left; `npm run check`, `scripts/deploy-guard`, `npm run lint:react` pass.
5. Docs updated.

## Budget / stopping condition

Stop and report if keeping the frame at 640px inline cannot be reconciled with the sheet, if any item needs a timer, or if a host message would have to change. If the work is too large for one pass, finish scope 1–4 and 6 with their tests first and report which parts of 5 remain.

## Amendment (2026-12-29, executive, on the founder's request)

The founder tried the live full-screen bar and asked: "I think we should replace the comments chip with an add comment chip. That way it's obvious how to interact with the page immediately, and then you open the menu to view additional information."

1. The bar, inline and full screen, is: title (ellipsis), version tag, an **Add comment** chip (the comment icon and the words "Add comment"; under about 22rem the words may shorten to "Comment", or the icon alone with an accessible name), then ⋯. Pressing the chip starts the existing pick-a-part flow, what the menu's "Add a comment" did. While a comment is being picked or written the chip is in a pressed or disabled state.
2. The ⋯ menu is: **Comments (N)** first (opens the list of threads that the chip used to open; N is the number of open threads), then Hide/Show bubbles, Show resolved (checked item), Reload; plus Expand first when it lives in the menu. "Add a comment" is no longer in the menu.
3. Scope item 5d applies to the menu item: choosing Comments (N) while a note is being written works and keeps the draft, or the item is disabled with a reason.
4. Tests, README and screenshots match; one screenshot of the bar at 390 wide and one of the open menu.

Review rounds: 2
