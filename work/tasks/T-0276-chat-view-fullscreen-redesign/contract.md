---
id: T-0276
title: "The page view in a chat, full screen: a slim top bar like the app's, the page fills the rest, comments as bubbles"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

# T-0276: the full-screen page view, redesigned

## Objective

The founder tried T-0275 on the phone (2026-12-29): the view does open full screen over the chat, but "this view gets so cramped on mobile. Could we redesign it so we just see comment bubbles and have a small menu at the top just like we have in the app?" Their screenshot shows, top to bottom: the title wrapping over two lines, a version tag on its own row, a Reload button on its own row, the page in what is left, then Comment / "0 open" / Show bubbles, a Show resolved row, and a "Resolved." notice. Beside it they sent the app's page bar as the model: one row with the title cut short with an ellipsis, small tags (Public, "Comments (0)") and a ⋯ menu.

Make the **full-screen** layout of `workers/api/src/page-preview.html` (the layout T-0275 added, `displayMode: "fullscreen"`) look and work like that. The inline layout does not change in this task.

## Scope

In full screen only:

1. **One slim top bar**, one row at every width from 320px: the page's title on one line, cut with an ellipsis; a small version tag; a **Comments (N)** tag showing the number of open threads, styled like the app's tag; a **⋯ menu**. Nothing else above the page. Copy the look of the app's page bar (`workers/api/app/src/` — the page view's toolbar, its tags and its ⋯ menu) as plain CSS in the view; the view cannot load the app's styles. Honour the safe-area insets as T-0275 does.
2. **The page fills everything below the bar**, to the bottom inset. No bar, checkbox row or thread list under it.
3. **Comments are bubbles on the page**, on by default in full screen (the existing bubbles the "Show bubbles" checkbox turns on). Pressing a bubble opens that thread in a **popover** anchored to the bubble (on a narrow screen, a sheet from the bottom that leaves the top of the page visible): the thread's notes, the reply box, Resolve/Reopen, "Ask the agent" — everything the thread card under the page offers today, with the same behaviour and the same messages to the host. Close with a close button, Escape, or a press outside. One thread open at a time.
4. **The Comments (N) tag** opens a compact list of threads (same popover/sheet) for threads that have no bubble on screen and as the way to reach any thread by name; choosing one opens it and scrolls its part into view if the existing code can already do that (do not build new scrolling machinery).
5. **The ⋯ menu** holds: Add a comment (starts the existing "pick a part" flow), Show resolved (a checked menu item), Hide bubbles / Show bubbles, Reload. Grouped the way the app's menu groups things, keyboard reachable, closes on Escape and outside press.
6. **Writing a comment** in full screen uses the same sheet/popover, so the page stays visible above it; Save must be visible without scrolling at 390×844 with a bottom inset (the review of T-0275 found it under the inset).
7. Status notices that today appear under the page ("Resolved.", errors, "Saved") appear in full screen as a small notice inside the sheet that caused them, or as a quiet line in the bar; never as a block that takes height from the page. No timers (FDN-027): a notice goes away on the next action, not after a delay.
8. Leaving full screen (the host reports `inline`) restores today's inline layout exactly, with any open popover closed.

Unchanged: inline layout and behaviour (the frame stays 640px, the bar, the thread cards under the page); every message the view sends to the host; the view's content security policy and the sandbox of the page inside it; `mcp.ts`; the public viewer; the React app.

Also in this task (the surviving mutation from T-0275's review): one test that a host change without `displayMode` (theme only, or size only) keeps the view in full screen.

## Tests

- Browser (`workers/view/browser-test/chat-preview.test.mjs` or a new file beside it, same test host): in full screen at 390×844 with insets — the bar is one row; the frame's bottom is at the container's bottom less the inset; no thread list or checkbox row is visible; a bubble press opens its thread in the sheet, a reply is sent with the same host message as inline, closing works; the ⋯ menu's four items do what they say; Add a comment ends with Save visible and the comment saved; back to inline restores the 640px layout. One width only for these; plus one assertion at 320px that the bar is still one row.
- The existing inline tests (chat-preview, sizing, comments, save-comment, comment-library) pass with their assertions unchanged. List any existing assertion you change and why.
- Run browser files as `npx vitest run --config vitest.browser.config.ts <files>` (never `npm run test:browser` or `playwright install`), and `npx vitest run --project workers`.

## Acceptance criteria

1. Full screen at phone size looks like the app's bar over a page that fills the screen, with bubbles on the page; nothing below the page. Screenshots for the founder (untracked, `shots/` in the task folder; made-up page with at least two open threads and one resolved; light and dark; 390×844 with insets, and one at a side-panel size about 480×900): the page with bubbles; a thread open; the ⋯ menu open; writing a comment.
2. Everything a person can do with comments inline can be done in full screen, sending the same host messages.
3. Inline is unchanged (existing tests untouched and passing).
4. No `setTimeout`/`setInterval` added; `npm run check`, `scripts/deploy-guard` and the smoke project pass.
5. `workers/api/README.md` "interface" section describes the full-screen layout.

## Budget / stopping condition

Stop and report, with what you found, if bubbles cannot be shown or anchored reliably for pages in the view (say why), if any item needs a timer, or if the change cannot be kept out of the inline layout. If the work is larger than about 600 changed lines in `page-preview.html`, finish items 1–3, 5 and 8 first and report the rest as not done rather than half-doing all of it.

Review rounds: 2
