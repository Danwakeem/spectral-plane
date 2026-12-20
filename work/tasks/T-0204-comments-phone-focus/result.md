---
task: T-0204
author: worker
---

## Summary
Did not reproduce in Chromium. No product code was changed (contract: no change on a guess).

## What was tried
A throwaway browser test (kept in scratch, not committed: `$TMPDIR/spectral-plane/T-0204/repro.test.mjs`), built on the stack and sign-in of `page-view-react.test.mjs`. It publishes a page with a tall body (80 paragraphs) and an input at the bottom, opens `/pages/<id>` in a 390 by 844 context (`isMobile`, `hasTouch`, deviceScaleFactor 2), waits 1.5 s, and reads the app's document. Seven pages, each taking focus a different way:
`focus()` inline; `autofocus` attribute; `scrollIntoView()`; `scrollIntoView({block:"center"})`; `focus()` after 700 ms; `focus()` on `load`; `scrollIntoView()` on `load`.

## Numbers (identical for all seven)
`window.scrollY` 0, `documentElement.scrollTop` 0, `body.scrollTop` 0, header `getBoundingClientRect().top` 0, `scrollHeight` 844 = `innerHeight` 844, and no element in the app's document with `scrollTop > 0`. The app's document does not scroll at all at this width (the shell fills the window), and the top bar stays at the top. The before screenshot shows the bar in place: `$TMPDIR/spectral-plane/T-0204/before-focus.png` (and `before-<variant>.png` for the others).

## Not tried / limits
- Only Chromium (headless, emulated phone); the original note may come from iOS Safari or Android Chrome with a real keyboard, which this machine cannot show. With the comments sheet open, or with the on-screen keyboard (visual viewport resize), was not tried.
- Acceptance criteria 1 to 4 are not worked: nothing was changed, so no assertion was added and the browser files were not re-run.

## Suggestion
If the founder still sees the jump, a screen recording or device and browser name would let the task be reopened against the real case.

## Note from the executive

Closed with no change (status `cancelled`): the contract says to stop if it does not reproduce. The board card says what was and was not tried, and asks the founder for the device and browser if the jump is seen on a real phone.
