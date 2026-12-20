---
task: T-0185
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 31a903ea829e0f892452d4b03e1b76fa42a5c78a
verdict: pass-with-notes
---

# T-0185 independent review

## What I ran (worktree `.worktrees/T-0185`, head `31a903e`)
- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `.worktrees/T-0185/…` (not the main checkout).
- `npm run lint:react`: pass (0 warnings). `npm run check`: pass.
- `npx vitest run --project workers`: 58 files, 1519 passed.
- `npx vitest run --project view`: 444 passed, 1 failed: `sdk.test.mjs` "the vendored files are byte for byte the package's browser build", `ENOENT …/.worktrees/T-0185/node_modules/@ui-sdk/web/browser/`. That test reads a hard-coded path in the worktree's own partial `node_modules`, which has no `@ui-sdk` (Node resolves the package from the parent checkout). An environment gap. The diff touches nothing in `workers/view/src`, `workers/view/test` or the package files.
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts`: 35 files, 318 passed, 31 failed, 3 skipped. All 31 failures were in `isolation.test.mjs` (the public viewer, untouched by this change): published pages answered 404, and two tests hit the 30 s timeout. The log shows no `ERR_ADDRESS_IN_USE`. When I ran that file alone it passed 35/35. `app-comment-write-react.test.mjs` passed in the full run (the phone case too), and passed again alone: 11/11.
- A scratch attack test (`$TMPDIR/spectral-plane/T-0185/review/still-attack.test.mjs`, the same stack, Chromium) had 3 cases. All ran, and their findings are below.

## Acceptance criteria
1. **Met in letter; partly met in spirit (S1).** Writing shows `[data-frame-still]` with the note "The page is shown without its scripts while you write." beside the compose card and the reply box. Nothing says "put away" on screen any more; the phrase survives only in two code comments. Screenshot taken at 1280 px. But the still copy opens at the top and cannot be scrolled (see S1).
2. **Met.** The focus-thief test now has `autofocus` and a refresh. It asserts the still frame is present and the live frame is absent, then types the note and the reply with no pause, and both arrive complete. I also tried a bare refresh, outside `<noscript>` (below).
3. **Met.** The new test in `app-comment-view.test.ts` checks the policy (bare `sandbox`, no `allow-`, `script-src 'none'`, `frame-src 'none'`), checks every other header against the live frame's, and checks each refusal byte for byte: dest, site, version, query forms, no session or a stale one, a key alone or beside a session, another account's page, archived, removed, unknown, POST, other hosts.
4. **Met.** The existing tests of bubbles, Show on page and the new thread's part pass unchanged. The live branch of `frameRoute` and the live React branch are unchanged in the diff.
5. **Met.** The phone case passed in the full run and in the rerun.
6. **Met.** The order was build first, then the whole suite. See the counts above and the isolation note.

## Threat model
- **Keystrokes: holds.** No character reached the page in any of these:
  - `autofocus` together with `onfocus`: no focus, no handler ran.
  - A walk of 40 Tab presses and 40 Shift+Tab presses from the reply box: focus never entered the still frame (`document.hasFocus()` was false in it every time). The walk only cycled through app controls.
  - Text typed into the reply box: it all landed there, and the page's field stayed empty.
- **Script by any route: holds.** Each of these tried to signal with `top.postMessage`, and the app window received nothing:
  - inline `<script>`;
  - `<script src="data:…">`;
  - `img onerror`;
  - SVG `onload`, an SVG `<script>`, SVG `<animate onbegin>`;
  - `<details ontoggle>`;
  - `<iframe srcdoc>` with script: the frame exists (`about:srcdoc`) but inherits the sandbox and ran nothing;
  - `<iframe src>`, `<embed>` and `<object>` aimed at the live address: blocked (`chrome-error://`), no request answered;
  - `<object data="data:text/html,<script>">`;
  - a full-cover `javascript:` link, clicked twice over the frame;
  - `<link rel=prefetch>` and `<link rel=preload as=document>` aimed at the live address: no live-address request came from the still frame.
- **Navigation to a scripted document: holds.**
  - A bare `<meta http-equiv="refresh" content="1;url=<live address>">` outside `<noscript>`: after 4 s the still frame was still at `?v=2&still=1`, and no request was made from it.
  - The same with `url=javascript:…` and with `url=<still address>`: no navigation, nothing ran.
  - Chromium honours the sandbox's automatic-features flag here.
  - Two more layers would hold even if a navigation happened:
    - a navigation started by the sandboxed frame has an opaque initiator, so `Sec-Fetch-Site` would not be `same-origin` and the route refuses it;
    - the element's `sandbox=""` would still apply to whatever loads.
  - Clicks: `elementFromPoint` over the frame returns the parent `DIV` (`pointer-events: none` holds), and no click reached the page.
- **Who can read: holds.** The still form goes through the same `frameRoute` checks before it branches. The regex `^\?v=([1-9][0-9]{0,8})(&still=1)?$` accepts exactly the two forms, and the workers test covers each refusal.
- **Opened directly in a tab: holds.** `Sec-Fetch-Dest: document` is refused (in the workers test).
- **Caching: holds.** The still answer carries the same `Cache-Control: no-store, no-transform` as the live one (asserted).
- **Publish keys, take-down, `speck.page`: untouched.** There is no diff under `workers/view/src`. `stillPolicy` and `stillHeaders` are new functions that derive from `framePolicy` and `frameHeaders` without changing them; `framePolicy`, `previewPolicy` and `CSP` are unchanged.
- **The live frame while not writing: unchanged.** The same code path and the same headers. The page's `<noscript>` is not rendered there, because scripts are allowed.

**`<noscript>` in the still copy.** It is the page's own content, in its own frame, with no script, no forms (no `allow-forms`), no clicks and no focus. A page could make the still copy look different from the live one. It can already draw anything it likes in the live frame, and the compose card shows the recorded snapshot before Save. Not harmful.

## Blocking findings
None.

## Suggestions
- **S1 (the most useful follow-up).** The still copy opens at the top and **cannot be scrolled**: `pointer-events: none` also drops the mouse wheel.
  - Reproduction: a page with 60 paragraphs and then `<section id="far">`. Pick `#far h2`. The still frame's `scrollY` is 0 and `#far` is off screen, both on opening and after `mouse.wheel(0, 3000)`.
  - What a person sees: they pick a part far down a long page, and the page jumps to its top. The part they are writing about is out of sight and out of reach until they save or cancel. The compose card's snapshot still says what the part is.
  - AC1 is met as written, and the contract allowed opening at the top. But the founder's "confusing" is only half answered on long pages.
  - Fix: append `#<id>` from the draft's anchor, or from the thread's anchor for a reply, to the still frame's `src`. A fragment needs no script, is not sent to the server, and leaves the route as it is.
- **S2.** The still document's own `<meta>` policy is `stillPolicy`, not the live meta policy (`previewPolicy`). It therefore says `base-uri <view origin>/` where the live one says `base-uri 'none'`. It also carries `sandbox` and `frame-ancestors`, which a `<meta>` ignores (with a console warning). This is harmless: no fetch directive is widened and the header governs. A meta built as `previewPolicy` with `script-src 'none'` would match the live document exactly.
- **S3.** In the worker's browser test, the nested-frame and `<object>` probes write to `parent.document`. That access would throw across opaque origins even if their script ran, so those two checks cannot fail. `top.postMessage` with a listener in the app is a probe that can fail (that is what I used). They are blocked by `frame-src 'none'` and `object-src 'none'` anyway.
- **S4.** The `<meta>` refresh in the worker's test sits inside `<noscript>`. A bare refresh, outside it, is the stronger case. I checked it by hand (above); the test could carry it too, with a delay long enough not to disturb the live frame.
- **S5 (environment).** `workers/view/test/sdk.test.mjs` fails in a worktree whose `node_modules` lacks `@ui-sdk/web`. This is worth noting for the worktree set-up.
