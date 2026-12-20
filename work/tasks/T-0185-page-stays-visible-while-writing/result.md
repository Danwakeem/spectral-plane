# T-0185 result

## Files changed
- `packages/core/src/preview-policy.ts`, `index.ts`: `stillPolicy`, `stillHeaders` (the frame policy with a bare `sandbox` and `script-src 'none'`; the other headers are the live frame's).
- `workers/api/src/app-react.ts`: `frameRoute` accepts exactly `?v=<n>` or `?v=<n>&still=1`; the still form passes through every refusal check of the live one (same code path, so the same 404 bytes), then answers `stillHeaders`, and the document's own `<meta>` policy is the still policy too.
- `workers/api/app/src/routes/page-comments.tsx` (frame rendering area only): the "put away" box is now a still iframe (`sandbox=""`, `tabIndex={-1}`, `aria-hidden`, `pointer-events-none`, no ref, no load handler) under a one-line note "The page is shown without its scripts while you write." No effect, no timer.
- `workers/api/README.md`: the "Keyboard focus" bullet.
- Tests: `workers/api/test/app-comment-view.test.ts` (new still-address test), `workers/view/browser-test/app-comment-write-react.test.mjs`.

## Acceptance criteria
1. Writing shows `[data-frame-still]` beside the compose card / reply box; `data-frame-paused` is gone (existing assertions updated).
2. Focus-thief test: the hostile page now also has `autofocus`, a `<meta http-equiv="refresh">` aimed at its live frame address (inside `<noscript>`, so it acts only in the still frame; in the live frame it would break the page under test), an `onerror` and `onload` handler, a `javascript:` link, a nested `<iframe srcdoc>` with script and an `<object data=text/html>` with script. The test asserts the still frame is in the document and the live frame is absent while typing, types a note and a reply with no pause (all land), then asserts no handler ran (`dataset.ran` unset), the page's field is not the active element, and no non-still `/_frame/` address was requested.
3. Workers test: `sandbox` without any `allow-`, `script-src 'none'`, `frame-ancestors 'self'`, `frame-src 'none'`; same other headers as live; `<meta>` has `script-src 'none'`; refused byte for byte as the live address (dest, site, version, extra/odd query forms, no session, gone session, key alone/beside, another account's, archived, removed, unknown, POST, other hosts).
4. Live frame returns after Save/Cancel: the existing tests (bubbles, Show on page, new thread's part) pass unchanged.
5. Phone case passes (first run, no retry needed).
6. Order: last source change, then `npm run build:app`, then the whole browser suite.

## Threat model
- Keystrokes: tried a `focus()` timer/message loop, `autofocus`, refresh: every character landed in the app.
- Script by any route: tried event handlers, `javascript:` link (not clickable: pointer events off), nested srcdoc, object: none ran.
- Navigation to a live address: no live-address request was made while writing.
- Negative control: with the still header AND the element's `sandbox` both loosened to allow scripts, the focus-thief test FAILED (note stayed empty), so the test detects a leak. With only the header loosened it passed, since the element's `sandbox=""` alone blocks script; each layer is sufficient alone.
- Refusals equal to live; directly opened still address refused like the live one (no `Sec-Fetch-Dest: iframe`).
- Publish keys, take-down, the public viewer: untouched.

## Commands
- `npm run check`: pass. `npm run lint:react`: pass.
- `npx vitest run --project workers`: 58 files, 1519 passed.
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts`: 35 files, 349 passed, 3 skipped. No port collisions.

## Not done / unsure
- The still frame opens at the top, not at the pinned part (no simple id fragment is at hand in the view state).
- A script-drawn page shows as before its script runs (documented).
- I did not verify in a real browser that a `javascript:` link click is impossible beyond pointer-events off and the sandbox; no click path exists.
