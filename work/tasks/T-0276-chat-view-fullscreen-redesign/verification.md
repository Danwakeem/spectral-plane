---
task: T-0276
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 4d6f87764c0789892245c01d8133aadbd6a665a2
verdict: pass
---

# Verification of T-0276

No blocking findings. Not checked by anyone yet: a real Claude app (a phone's own touch scrolling and its keyboard). The host here is AppBridge in Chromium, with touch at 390×844 and insets 59/34.

## Criteria

1. **Full screen looks like the app's bar over a page that fills the screen: pass.** Seen in Chromium, light and dark. At 390 and at 320 the bar is one row (49px, a very long title cut with an ellipsis, no sideways scroll), the frame runs from the bar to the bottom inset and nothing is under it. The worker's screenshots are in `shots/` (untracked).
2. **Everything inline can be done in full screen, with the same messages: pass.** Reply, Ask the agent, Resolve, Reopen, add a comment (a part and the whole page), Show resolved and Reload work; they are the same elements and the same calls (`writeComment`, `tellAgent`, `setResolved`). A thread off screen is reached from Comments (N).
3. **Inline unchanged: pass.** `origin/main` and HEAD compared at 390 and 800 wide in four states (as drawn, bubble chosen, reply open with a resolved thread shown, writing). The box, font, colours, border and shadow of all 79 visible elements, as drawn, are identical. The stable screenshot differences are at most 1/255 in a colour channel. Only one existing test changed, T-0275's own full-screen test. Its changed assertions pin the layout this task replaces; the inline ones in it are untouched.
4. **No timers, checks pass: pass.** The diff adds no `setTimeout`, `setInterval` or animation frame, and nothing polls.
5. **README: pass.** It matches what the view did here.

## What I ran

In a scratch clone of the reviewed head, after `npm ci` and `npm run build:app`. All exit 0:

- `npm run check`, `npm run lint:react`, `scripts/deploy-guard`.
- `npx vitest run --project workers`, `--project view`, `--project smoke`.
- Browser files chat-preview, sizing, comments, save-comment and comment-library: 105 passed, 3 skipped.
- `scripts/work-check lint` in the worktree: ok.

My own browser script (not committed), as a person would use it:

- **Touch scroll with a thread open:** closes the sheet and scrolls the page. A half-written reply is still there when the thread is opened again, also after a trip to inline and back.
- **Host change of theme or size with a sheet open:** the sheet and the draft stay.
- **Menu, then a press on the page:** the menu closes. To inline and back: nothing is open.
- **Writing:** Save ends at y=798, above the inset (810), with no scrolling. A press on the bar or on another part keeps the form and the note, as does going to inline and back. The close button, Cancel and Escape close it.
- **No comments; 25 threads; a very long note:** the sheet scrolls and its close button stays in view.
- **700×900:** the popover follows its bubble on scroll and stays on screen when the bubble has left it.
- **Keyboard:** Tab, arrows, Enter and Escape work. Focus returns to ⋯ from the menu, and to the Comments tag from a thread or the list.

## Security

- The page frame's `sandbox="allow-scripts"`, its policy, `mcp.ts`, `page-comments-lib.js`, the smoke script, tool visibility and `PAGE_PREVIEW_URI` are unchanged.
- The view acts on three more messages from the frame (a press, a scroll, a bubble's place). They only close or move our own box: the numbers are checked for being finite and kept inside the frame.
- A title and a note with `"><img src=x onerror=…>` and quotes show as text in the bar, list and sheet; nothing ran.
- The new icons are constant path data.

## Mutations

Caught (chat-preview fails): the comment bar's hiding rule leaking into inline; Ask the agent sending other words in full screen; a press on the page closing the comment form.

Survived:

- A press on the **bar** closing the comment form.
- A theme-only or size-only host change closing an open sheet (the new test makes that change with nothing open).

Both behaviours are correct today.

## Blocking issues

None.

## Suggestions

The first two are what the founder is most likely to notice on the phone.

1. **Send reply is off screen.** At 390×844, pressing Reply on a one-note thread shows only the top line of the text field; Send reply is at y=868–908, below the sheet's fold (810), until the sheet is scrolled. The writing form has the fix already: a taller sheet and a sticky button row.
2. **A part chosen from the Comments list lands behind the sheet.** At 390×844 the part was at y=432–486 and the sheet starts at 435. Show on page reveals it, by closing the sheet. The contract ruled out new scrolling machinery, and the worker disclosed it.
3. **A reply draft can still be lost.** It goes when the threads are redrawn: resolving another thread, or Show resolved (both tried); by the code also saving a comment, or Reload. Inline does the same, but there the draft is in sight; here it may be in a closed sheet.
4. While a note is being written, a press on Comments (N) does nothing and says nothing.
5. Add the two surviving mutations as one assertion each in the existing test.
