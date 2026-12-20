# T-0200 result

## What changed
- `workers/api/app/src/routes/page-comments.tsx`: the popover's `onEscapeKeyDown` and the page's Escape handler leave a reply with text alone; Send reply and Cancel in the popover move focus to the popover first; the close autofocus asks for the bubble.
- `workers/api/app/src/lib/comment-view.ts`: `focusFrame(bubble?)` focuses the frame, then posts `{ speckFocus: n }` for a bubble that was drawn.
- `workers/api/src/page-comments-lib.js`: the frame handles one new message from its parent (`speckFocus`): a number looked up among its own drawn bubbles, whose button is focused. Nothing is taken from the message but the number, and only from the app's window (the existing `event.source` check).
- Tests: popover test in `app-comments-react.test.mjs` (one width) and the reply flow in `app-comment-write-react.test.mjs` (its old "Escape closes a reply box and the popover" step now expects the new rule).

## N1: the rule chosen
With text in the popover's reply box (`replyText.trim() !== ""`), Escape does **not** close the popover and does not cancel the reply; an outside press already did not (T-0198). With no text, Escape closes as before. The **close button** closes the popover and drops the draft (as before). Cancel drops it too. No draft is kept per thread.

## N2
Send reply and Cancel move focus to the popover element (Radix gives it tabindex -1) in the click handler, before the reply box leaves, so `document.activeElement` is the popover, not `<body>`.

## N3
After Escape (or close button) with focus on `<body>`, the app focuses the frame and sends `speckFocus: <thread number>`; the frame focuses that bubble's button (inside its open shadow root). If no live frame is in the document, focus goes to the Comments toggle as before.

## Commands (all after the last source change)
- `npm run build:app`, `npm run lint:react`, `npm run check`: clean.
- `npx vitest run --project workers`: 58 files, 1525 passed.
- Browser, each file alone: `app-comments-react` 12 passed; `app-comment-write-react` 13 passed; `page-view-react` 1 passed; `page-invites-react` 1 passed.
- Earlier runs failed while I was fixing my own tests (page Escape handler cancelled the reply; shadow-root focus check; a wrong locator); no flaky failures seen.

## Limits
- The popover's Escape with text needs the person to clear the box, Cancel, or press Close; a second Escape does not close it.
- The new `speckFocus` path is asserted only in the popover test (bubble 2 focused after Escape).
