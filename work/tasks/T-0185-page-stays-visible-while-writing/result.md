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

## Round 2 (reviewer S1 to S4)

### What changed
- `workers/api/src/page-comments-lib.js`: the live frame's library script now says `{ speckScroll: { y, h } }` (scroll offset, document height) to the app on a pick (before the pick message), on `scroll`, `resize`, `load` and a size change of the document (`ResizeObserver`). No timer and no `requestAnimationFrame` (the chat view's test forbids it, and the browser already fires each of these at most once a frame).
- `workers/api/app/src/lib/comment-view.ts`: `acceptScroll` takes it only as two finite, non-negative numbers; height cut to 100,000 px, offset cut to the height; kept outside the state (`pageScroll()`), reset when a frame attaches.
- `workers/api/app/src/routes/page-comments.tsx`: new `StillCopy`: an app-owned box (`overflow-y: auto`, `tabIndex=-1`, `mousedown` default prevented) holding the same still iframe (`sandbox=""`, `tabIndex=-1`, `aria-hidden`, `pointer-events: none`) drawn at the reported document height. The box's `scrollTop` is set by a stable ref callback (`useCallback`) when it is made. No effect, no timer.
- `workers/api/src/app-react.ts` (S2): the still document's `<meta>` policy is now the live one with `script-src 'none'` (so `base-uri 'none'`-style directives match live); the header is unchanged.
- `workers/api/README.md`: "Keyboard focus" bullet.
- Tests (S3, S4, new): `workers/view/browser-test/app-comment-write-react.test.mjs`.

### How each required behaviour is met
1. Same part: a pick, a whole-page comment and a reply all find a fresh report (scroll reports are continuous, the pick adds one). The box opens at that offset; the test scrolls a long page to `#far` (offset > 3,000 px), picks it, and asserts the box's `scrollTop` is within 60 px of the live offset and the picked heading is inside the visible part of the box.
2. Scrolling: wheel, touch and scrollbar act on the app's box (the frame inside has pointer events off). Test: a wheel over the still copy moves `scrollTop`; then a click on it leaves the focus in the note and typing still lands there.
- No report (not expected): the copy is as tall as the box and opens at the top.
- Phone: same component, same rule (not separately tested; the phone case of the write test still passes).

### Threat model
- Nothing in the still frame changed: same sandbox, policy, no script, no focus, no clicks. The only new input is two numbers from the untrusted live frame, validated as above and used for the still iframe's height and the box's scroll offset only; a lying page misplaces its own copy. The box is focusable only by script or click, a click's focus change is prevented, and it is out of the tab order.
- S3: the nested `srcdoc`, `<object>`, `onerror`, `onload` and `javascript:` probes now `top.postMessage({stillRan})`; the test listens in the app window from the moment only the still copy exists, and asserts nothing arrived.
- S4: a new case with a bare `<meta http-equiv="refresh" content="3;url=<live address>">` (outside `<noscript>`), slow enough that the pick happens before the live frame would reload; the still copy is watched 4.5 s: it stays on its address and makes no `/_frame/` request. Cost: about 7 s of browser time, one new test; the long-page test is about 6 s.

### Commands (from the worktree root, in this order)
- `npm run lint:react`: pass. `npm run check`: pass.
- `npx vitest run --project workers`: 58 files, 1519 passed. (An earlier run failed `chat-preview.test.ts` because I had used `requestAnimationFrame` in the shared library; removed.)
- `npm run build:app` after the last source change, then `npx vitest run --config vitest.browser.config.ts`: 35 files, 348 passed, 3 failed, 3 skipped. The 3 failures were in `account.test.mjs` (2) and `visitors-react.test.mjs` (1), both outside this change and under load from other agents; an earlier whole run had 3 different `visitors-react` failures. Rerun alone: `visitors-react.test.mjs` 4/4 passed (twice), `account.test.mjs` and `app-comment-write-react.test.mjs` passed (the latter 13/13, phone case included). One of the combined rerun's `visitors-react` tests failed again once and passed alone, so it is load flakiness there. No `ERR_ADDRESS_IN_USE`.
