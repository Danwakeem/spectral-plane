---
task: T-0163
author: worker
---

## Summary
**Not fixed in product code: the console error could not be reproduced here, so there is no cause to stop.** I found no product defect and changed none. The only change is in the Browse browser test: the console watch now also covers the private copy's page view in the app (the board has its own `<style>`), where before nothing was asserted after that visit.

## What I did to reproduce
- Opened a page with its own `<style>` (in head and body, a `style=""` attribute, and the look stylesheet link) at `/pages/<id>` in the app, directly and from Browse (the private board copy, which also has a `<style>`), with and without a comment thread, once in the headless shell and once in the full Chromium of the sandbox (HeadlessChrome 158). I logged every console message, every request failure and every `securitypolicyviolation` event in the shell and its frame, and also ran `new DOMParser().parseFromString(<html with style>)` inside the shell.
- Result: **no "Applying inline style violates …" message, no policy violation event, nothing from the shell.** The only console errors were `Unrecognized Content-Security-Policy directive 'webrtc'`, reported against `/_frame/pages/<id>?v=1` (the frame's own response header; also against the viewer's `/a/<link>`), and a 404 for the page's screenshot (`/_api/pages/<id>/picture?v=1`). They come with or without a `<style>` and do not match the watch's pattern.
- The one place the page's html is parsed in the shell is `setPage` in `workers/api/app/src/lib/comment-view.ts` (`new DOMParser()`, never attached). The T-0152 verification blamed the shell's policy there; in this Chromium a parsed, unattached document does not report a violation. A browser that does would be the founder's own, which I cannot run.
- T-0152 recorded the message against "the app shell's policy" for a page with `<style>`. Since then only T-0157 touched the comment view and the frame route, and not in a way that bears on styles.

## How the console watch was narrowed (history)
- T-0152 (`771a1d6`) gated the watch with a `browsing` flag, on only up to the click on Make my copy, with a comment naming this error.
- T-0156 (`9eace65`) removed the flag: the watch covered the whole run, because the public copy never visited the framed view.
- T-0158 (`3960a69`) added the private-copy test, which visits the framed view, but asserts nothing about `violations` after it.

## What changed
- `workers/view/browser-test/browse-react.test.mjs`: `expect(violations).toEqual([])` at the end of the private-copy test, and the comment on the watch now says it covers that visit.

## Acceptance criteria
1. **Not shown as written.** The watch is widened and passes (`browse-react`: 4 tests passed), but because the error did not occur in this Chromium, the test would have passed before any fix too. It proves only that nothing matching `content security policy|refused to` is logged in this browser.
2. No security header, policy or product file changed (`git diff --stat` shows only the test and this task's files).
3. `npm run check`, `npm run lint:react`: no errors. `npx vitest run --config vitest.browser.config.ts browse-react`: 1 file, 4 tests passed. `scripts/work-check lint`: see the task's commit.

## Limitations / proposals
- If the founder still sees the message, the next step is the exact text and source line from their browser's console. If it is the `'webrtc'` line, that is the frame's own policy (out of scope here, and it belongs to a newer directive that this Chrome does not know).
- The 404 for `/_api/pages/<id>/picture?v=1` appears on every page view of a page with no screenshot yet; it was not part of this task.
