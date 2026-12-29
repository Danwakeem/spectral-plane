---
task: T-0276
author: worker
---

## Summary

The full-screen layout of `page-preview.html` is now one slim bar (title on one line with an ellipsis, version tag, **Comments (N)**, **⋯**) over a page that fills the screen, with comment bubbles on it. All eight scope items are done. Inline is unchanged.

1. **Bar:** one row from 320px. **Reload** and **Expand** are not in it. On a narrow screen the tags draw closer, and under 22rem the Comments tag loses its icon.
2. **Page:** edge to edge, from the bar to the bottom inset.
3. **Bubbles:** on in full screen (a state of their own; the inline checkbox is untouched). A press opens that thread in the sheet: the same card elements as inline, so reply, Ask the agent, Resolve, Reopen and Show on page call the same code.
4. **Comments tag:** a list of threads by name; choosing one opens it and uses the existing `speckGo` scroll.
5. **⋯:** Reload; Add a comment; Hide/Show bubbles; Show resolved (checked). Arrows, Home, End, Escape, outside press.
6. **Writing:** a strip under the bar while picking, then the form in the sheet with Save and Cancel stuck to its bottom. After Save the sheet shows the new thread with "Saved as comment #N.".
7. **Notices:** inside the sheet, or a small sheet of their own; cleared by the next action.
8. **Back to inline:** menu and sheet closed, layout as before. A comment being written stays in the inline form.

**Positioning, without timers.** The sheet is `#comments`, placed by CSS from `data-sheet` on the root: at the bottom (at most 48% of the screen, 80% while writing), over the page, so the frame does not resize. From 40rem wide it is a popover: the frame's bubble-press message already carries the bubble's rectangle, which becomes two CSS variables; on the frame's `speckScroll` message the view asks `speckWhere` and follows. `page-comments-lib.js` is unchanged.

## Judgment calls to check

- A press outside does **not** close the comment form (a note would be lost, and a press on another part picks it). Its close button, Cancel and Escape do.
- A press on the page closes a thread or the list, and that includes the start of a touch scroll. A reply typed there stays in the card until the threads are next redrawn.
- The sheet covers the lower part of the page. A part scrolled to from the list is centred in the frame, so a tall sheet can cover some of it. **Show on page** closes the sheet first.
- `icons.ts` gained `message-square`, `ellipsis` and `x` (Lucide 1.91.0, compared with the package), and `DESIGN.md` names them, because `comments-look.test.ts` requires the view's icons to come from there.

## Acceptance criteria

1. **Met** in the test host: screenshots in `shots/` (untracked).
2. **Met:** `chat-preview.test.mjs`, "has the comments as bubbles and in one sheet, and the menu": reply, Ask the agent (same message), Resolve, Reopen, add and save, at 390×844 with insets.
3. **Met:** the inline tests pass unchanged. One existing test changed, T-0275's fullscreen one (see below).
4. **Met:** no timer added; `npm run check`, `scripts/deploy-guard` and the smoke project exit 0.
5. **Met:** `workers/api/README.md`.

**Existing assertions changed**, all in "offers Expand…", which pinned T-0275's layout: the bar now starts at the top inset (was inset + 8), the frame ends at the bottom inset (was: a comment bar ended 8px above it), and the comment bar, thread and Reload are hidden (were measured). Added to it: a theme-only and a size-only host change keep full screen.

## How to verify

In a scratch clone after `npm ci` and `npm run build:app` (the shared `node_modules` lacks a package and has an older wrangler); all exit 0:

```bash
npm run check && scripts/deploy-guard && npm run lint:react
npx vitest run --project workers   # 2061 passed
npx vitest run --project view      # 521 passed
npx vitest run --project smoke     # 55 passed
npx vitest run --config vitest.browser.config.ts workers/view/browser-test/{chat-preview,sizing,comments,save-comment,comment-library,profiles,app-comment-write-react}.test.mjs   # 122 passed, 3 skipped
```

## Limitations

- Not tried in a real Claude app: the phone, its touch scrolling and its keyboard are the founder's try-out.
- The popover for wide panels has no automated test (an extra width); it was checked by screenshot at 900px.

## Proposals

none
