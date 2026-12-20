# T-0198 result

## Files changed
- `workers/api/app/src/lib/comment-view.ts`: `MAX_BUBBLE`, capped `acceptRect`, `acceptOffset`, `modalOpen`, `focusFrame`, scroll close.
- `workers/api/app/src/routes/page-comments.tsx`: `onCloseAutoFocus` on the popover.
- `workers/api/src/page-comments-lib.js`: `speckBubble` and `speckAt` also carry `s` (the frame's scroll offset).
- `workers/view/browser-test/app-comments-react.test.mjs`: assertions added to the T-0187 popover test (one test, one width).

## The four items (no effect, no timer)
- **S4, scroll.** The store's `speckScroll` handler (already a message handler) compares the reported offset with the offset the frame had when it placed the bubble (`s` in `speckBubble`/`speckAt`, checked as a finite number >= 0) and calls `closePopover` when it differs. Without `s` the first report is the baseline. The offset is sent because the scroll to a just-saved comment's part fires its scroll event after `speckAt` arrives, and would otherwise close the popover at once.
- **Rule for a draft reply:** if the reply has text (`replyText.trim() !== ""`) the popover stays open and nothing is lost. If it is empty, it closes (as Escape does). The live frame is out of the document while a reply is written (T-0185), so no scroll report normally arrives then; the rule is the safety net.
- **S3, focus.** Radix does not restore focus here: the popover has no trigger, so there is nothing to return to. `onCloseAutoFocus` (a Radix callback, `preventDefault`, then our own focus) puts it on the page's frame (`store.focusFrame()`), or the Comments toggle when no live frame is in the document (a still copy is shown). If the press that closed it put focus on something else (a button, a field), it is left there. Only when focus would be `<body>`/nothing is it moved.
- **S2, dialog.** `press` (wide screens) and `speckAt` ignore the message while `[role=dialog]:not([data-popover])[data-state=open]` or an open alert dialog is in the document (checked in the message handler). The phone path is unchanged.
- **S1, box.** `acceptRect` caps w and h at 64 px (`MAX_BUBBLE`; a real bubble is 22). A box as big as the frame yields the popover at its normal size, inside the window.

## Test
Added to the popover test: focus is the iframe after Escape; scroll closes the popover, focus is the iframe, a bubble opens one again; a 1e5 by 1e5 box gives a popover inside the 900 px window taller than 100 px; with Sharing open a forged bubble opens nothing and focus stays in the dialog. Only `expect.poll` and the existing 300 ms settle.

## Commands
- `npm run lint:react` clean; `npm run check` clean; `npm run build:app` after the last source change.
- `npx vitest run --project workers`: 58 files; two full runs under load each had unrelated `images.test.ts` failures (timeout, byte compare); `images.test.ts` alone: 91 passed. Second full run: 1524 passed, 1 failed (images).
- Browser: `app-comments-react`, `app-comment-write-react`, `page-view-react`: 3 files, 26 passed. Also `comment-library`, `comments`: 2 files, 42 passed, 3 skipped.

## Not done
- Re-anchoring instead of closing. A modal check by DOM query (not by a store flag) so no render-time side effect is needed.
