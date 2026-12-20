---
task: T-0185
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: e8767917bab6cd163a63fa20b583fa9e49ac1215
verdict: pass-with-notes
---

# T-0185 independent review

## Round 2

I reviewed head `4c8ba0b`: four commits rebased onto `clanker/practical-clarke-it48ap`. I read the diff `clanker/practical-clarke-it48ap...HEAD`. The product changes are in five places:
- `preview-policy.ts`;
- `app-react.ts` (`frameRoute`);
- `comment-view.ts` (`acceptScroll`, `pageScroll`);
- `page-comments.tsx` (`StillCopy`);
- `page-comments-lib.js` (`reportScroll`).

The rebase shows no unrelated product changes.

### What I ran (worktree root, in this order)
- **`ls -la node_modules/@spectral`:** `api`, `core` and `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0185/…`.
- **`npm run lint:react`:** pass, 0 warnings. **`npm run check`:** pass.
- **`npx vitest run --project workers`:** 58 files, 1523 passed. This includes `chat-preview.test.ts`, which forbids timers and `requestAnimationFrame` in the shared library.
- **`npx vitest run --project view`:** 444 passed, 1 failed. The failure is `sdk.test.mjs` with `ENOENT …/.worktrees/T-0185/node_modules/@ui-sdk/web/browser/`, the same worktree gap round 1 saw. The diff touches nothing under `workers/view/src`, `workers/view/test` or `workers/view/assets`; its only `workers/view` file is the browser test.
- **`npm run build:app`, then the whole browser suite** (`npx vitest run --config vitest.browser.config.ts`): 35 files, 349 passed, 2 failed, 3 skipped, in 461 s.
  - Both failures are in `visitors-react.test.mjs`: the card's visitors mark (`page-card`), and the "Stop visitors changing data" item of the pages-list menu.
  - Rerun alone, the same 2 of 4 failed again.
  - This diff touches neither the pages list nor the card. The pages list draws no page frame, and the viewer does not load the shared library. So the failures come from the base branch (likely the T-0188/T-0184 menu and card changes), not from T-0185. **I did not run the base branch to confirm.** The executive should check it on the PR branch.
  - No `ERR_ADDRESS_IN_USE`.
- **`app-comment-write-react.test.mjs`:** passed in the full run, and alone, verbose: 13/13, the phone case included (10.7 s).
  - The new cases: the bare-refresh watch 5.6 s, the long page 1.4 s.
  - The extended focus thief takes 7.0 s.
  - Round 2 adds about 7 s of browser time, within the 15 s line.
- **Two scratch test files** (`$TMPDIR/spectral-plane/T-0185/review2/r2.test.mjs`, `r3.test.mjs`): the same stack, Chromium; 6 cases, all ran. Screenshots are in the same folder; I looked at each one.

### Acceptance criteria
1. **Met.** At 1280 px, a pick far down a long page opens the compose card beside the still copy. Screenshot `u-desktop-pick`: the picked heading "Far down" sits at y = 391 in the still box, exactly where it was in the live frame, and nothing says "put away". The same holds for Reply (`u-desktop-reply`: offset 4541, heading at 411, as live). A page with a full-height hero is the exception (S1).
2. **Met.** The focus-thief test asserts that the still frame is present and the live frame absent, types a note and a reply with no pause, and both land complete. It now also probes with `top.postMessage` (S3 of round 1), and a separate case covers a bare refresh (S4).
3. **Met.** The workers test covers the still policy (header and `<meta>`) and every refusal case, byte for byte (unchanged from round 1; it passes).
4. **Met.** Bubbles, Show on page and the new thread's part: the existing tests pass.
   - After Save, the live frame comes back at the thread's part (`scrollY` 4541, heading in view), and after Send reply as well.
   - After **Cancel** it comes back at the top (S2; this was so before round 2 too).
5. **Met.** At 390 px (`u-phone-pick`), the sheet covers the bottom half. Above it, the still copy shows "Far down" and its paragraph, in view at 132 px into the box. Nothing scrolls sideways. Typing and a Space land in the note.
6. **Met for this change.** Lint passes; the workers project passes; build, then the whole suite. The only failures are the two `visitors-react` tests outside the diff (above).

### Threat model (each line, what I tried)

**Keystrokes.** No keystroke reached the page. The hostile page had all of these at once:
- a `setInterval(focus)` loop;
- `autofocus` with an `onfocus`;
- a bare refresh (2 s) to its live address;
- a full-cover `javascript:` link;
- a nested `srcdoc` frame, an `<embed>` of the live address and an `<object data:>`;
- a `<textarea>` to drag from.

On that page, with a reply open:
- **Tab and Shift+Tab, 40 presses each.** The app's `activeElement` was only ever a `BUTTON`, an `A`, the `TEXTAREA`, or `BODY` (focus leaving the document at the end of the cycle). It was never the box or the still iframe. The still document's `hasFocus()` was false every time.
- **Typing in the note.** `a b`, then Space, PageDown, PageUp, End, ArrowDown, Home, `x`, all landed in the note: `"xa b "`. The box's `scrollTop` did not change, and the window did not scroll.
- **Pointer actions over the still copy.** I tried a click, a double click, a middle click, a right click, a click on the box's scrollbar edge, a triple click, and a drag from the copy into the note. After each one the focus was still in the note, nothing was selected, and nothing was pasted or dropped. `elementFromPoint` returns the box `DIV[data-frame-still-box]`, never the frame.
- **Not tried:** a touch tap on the copy at desktop width. On a phone, the copy sits behind the Sheet's overlay.

**Script by any route.** None ran. The app window received no `ran:` message from any of these: inline script, `onerror`, `onfocus`, the `javascript:` link, the nested `srcdoc` frame, `<object data:>`, `<embed>`. Round 1's wider set (SVG, `details ontoggle`, `data:` script source, prefetch and preload) is unchanged by round 2: the still frame's element, `sandbox` and header are as before.

**Navigation without a click.** Nothing navigated. During the 2.6 s after typing, the still frame stayed at `?v=2&still=1` and requested no `/_frame/` address. The worker's 4.5 s watch case passes too.

**Who can read; a still address opened in a tab.** Unchanged since round 1, and the workers test passes.
- I compared the live and still policies:
  - **Header:** the still one equals the live `framePolicy`, except `sandbox` is bare where live has `sandbox allow-scripts`, and `script-src 'none'` replaces `script-src 'unsafe-inline' <sdk>`.
  - **`<meta>`:** the still one now equals the live one (`previewPolicy`, with `base-uri 'none'`), except `script-src 'none'`.
  - Both keep `frame-src 'none'`, `object-src 'none'` and `form-action 'none'`. Both are at least as strict as live.

**Keys, take-down, `speck.page`.** Untouched.
- The viewer does not load `page-comments-lib.js`: no file under `workers/view/src` refers to it.
- The chat preview (`page-preview.html`) composes the same library, so its frame now also posts `speckScroll`. Its handler acts only on `speckPick` and `speckBubble`, so it ignores the message.
- `targetOrigin` is `"*"` to `window.parent`, as for every existing message from the frame. The parent is always our own document (the app, or the chat view), which already shows the page. What goes out is two numbers, the scroll offset and the document height. Nothing else about the page leaves the frame.

**The live frame while not writing.** Its policy and its route branch are unchanged. The library only adds a `scroll`, a `resize` and a capture-phase `load` listener and a `ResizeObserver`; there is no timer and no rAF. Picking, bubbles and Show on page pass in the existing tests.

### Forged `speckScroll` messages
The setup: post `{y:123,h:4000}` from the live frame (Playwright `evaluate` in the frame's own window, which is what a page's own script can do), then the forged value, then open Reply (no pick, so the library sends nothing new).

**Values.**
- Each of these was ignored, and the copy stayed at 4000 px tall with offset 123:
  - `NaN` and `Infinity`;
  - negative values;
  - strings;
  - `null`, an array, a bare string;
  - `h: 2n` (a BigInt);
  - an object with `valueOf`, which cannot even be posted (`DataCloneError`).
- `{y:1e308,h:1e308}` became 100,000 px tall, opened at 99,178 (the bottom).
  - The app's window did not scroll: `scrollY` stayed 0 and the document height stayed 900 (`forged-huge`: the toolbar, note and reply box are intact).
  - `elementFromPoint` hits Cancel and Copy link exactly as in the baseline. It misses only the disabled Send reply and Comment buttons, the same as with an ordinary page.
  - A reply typed and sent by a click worked.
- `y > h` was cut to `h`. With `h = 0` the frame keeps `min-h-full`, so it is the box's height.

**Other windows.**
- From the app's own window (`window.postMessage`), from an injected app-side `srcdoc` frame, and from a nested frame inside the live page: all ignored. The gate is `event.source === frame.contentWindow`.
- While the still copy is shown, `frame` is null, so every message is ignored.

**Floods.**
- A burst of 200,000 messages from the live frame took 0.8 s on the frame side, and the app answered 0.6 s later. That is the cost of `postMessage` to any listener, and was so before this change.
- In that time a `MutationObserver` on the app's body counted **0 mutations**: there is no store update or render per message, because the value is a plain variable read only when the copy is drawn.
- A sustained `MessageChannel` flood: app pings stayed at 1 to 3 ms. Reply opened in 47 ms, and typing landed.

**What a forged value can do.** It can set its own copy's height (0 to 100,000 px) and starting offset, so a lying page can open its still copy at the wrong place. That value is used for nothing else, and the compose card shows the recorded snapshot.

### Usability
- **Desktop, long page:** exact. The picked part is at the same place as live, and the wheel scrolls the box (`scrollTop` 4561 → 4752).
- **Phone:** works (AC 5 above).
- **S1, the cost on pages that size things in `vh`: bad on a full-height hero.**
  - A page with `.hero{min-height:100vh}` (look.css; 40 paragraphs, then `#far`): live, the document is 5,997 px tall, with a 855 px viewport.
  - The still iframe is drawn 5,952 px tall, so its `100vh` **is** 5,952 px. The hero grows to 5,952 px, and the still document to 11,094 px. The picked heading is at y = 10,936, **below the iframe's bottom edge**. The frame takes no pointer events, so its inside cannot be scrolled.
  - Screenshot `u-hero-pick`: the whole still box is a flat grey-blue rectangle (the stretched hero). Nothing of the page's text is visible anywhere you can scroll to.
  - With `height:100vh` plus a `50vh` section, the heading lands at 14,193 in a 6,182 px frame: the same result.
  - `body{min-height:100vh}` alone is harmless (the body equals the frame).
  - The default look (`look.css` 0.2.0) uses no `vh`, so pages made as the server instructions say are fine. A custom-styled page with a hero shows a blank-looking slab while you write, which is as confusing as "put away".
  - **Not blocking.** AC1 is met for the pages the product tells agents to write, no boundary is open, and main today hides the page entirely.

### Blocking findings
None.

### Suggestions
- **S1 (vh pages, above).** One option: draw the still iframe at the **box's** height, so `vh` is right, and open it at the picked part's `#id`, or the thread's anchor id for a reply. This uses no script and no change to the route, but gives up wheel scrolling. A second option keeps the tall copy only when the live frame says its height does not depend on its viewport: the library could also report `innerHeight`, and the app could compare a second report after a resize. At least, the README's "Cost" sentence should name `vh`-sized pages. Executive's call.
- **S2.** After **Cancel** or Escape, the live frame reloads at the top: you lose your place on a long page (`u-desktop-after-cancel`). After Save or Send reply it goes to the thread's part. This was so before this task, so it is not a regression. Possible fix: show the draft's part on Cancel, as Save does with the new thread's part.
- **S3.** `pageScroll()` is a mutable value read during render, outside `useSyncExternalStore`. It is deliberate and harmless here: the copy is keyed and read once when drawn, and nothing re-renders on a report. A one-line comment at `StillCopy` saying the read is deliberate would help a later reader.
- **S4 (environment).** As in round 1: `sdk.test.mjs` needs `@ui-sdk/web` in the worktree's `node_modules`.
- **S5 (outside this task).** `visitors-react.test.mjs` fails 2 of 4 alone on this rebased tree (the card's visitors mark, and the "Stop visitors changing data" menu item). Check it on the PR branch before merging.

## Round 1 (history; reviewed before the rebase)

### What I ran (worktree `.worktrees/T-0185`, head `31a903e`)
- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `.worktrees/T-0185/…` (not the main checkout).
- `npm run lint:react`: pass (0 warnings). `npm run check`: pass.
- `npx vitest run --project workers`: 58 files, 1519 passed.
- `npx vitest run --project view`: 444 passed, 1 failed: `sdk.test.mjs` "the vendored files are byte for byte the package's browser build", `ENOENT …/.worktrees/T-0185/node_modules/@ui-sdk/web/browser/`. That test reads a hard-coded path in the worktree's own partial `node_modules`, which has no `@ui-sdk` (Node resolves the package from the parent checkout). An environment gap. The diff touches nothing in `workers/view/src`, `workers/view/test` or the package files.
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts`: 35 files, 318 passed, 31 failed, 3 skipped. All 31 failures were in `isolation.test.mjs` (the public viewer, untouched by this change): published pages answered 404, and two tests hit the 30 s timeout. The log shows no `ERR_ADDRESS_IN_USE`. When I ran that file alone it passed 35/35. `app-comment-write-react.test.mjs` passed in the full run (the phone case too), and passed again alone: 11/11.
- A scratch attack test (`$TMPDIR/spectral-plane/T-0185/review/still-attack.test.mjs`, the same stack, Chromium) had 3 cases. All ran, and their findings are below.

### Acceptance criteria
1. **Met in letter; partly met in spirit (S1).** Writing shows `[data-frame-still]` with the note "The page is shown without its scripts while you write." beside the compose card and the reply box. Nothing says "put away" on screen any more; the phrase survives only in two code comments. Screenshot taken at 1280 px. But the still copy opens at the top and cannot be scrolled (see S1).
2. **Met.** The focus-thief test now has `autofocus` and a refresh. It asserts the still frame is present and the live frame is absent, then types the note and the reply with no pause, and both arrive complete. I also tried a bare refresh, outside `<noscript>` (below).
3. **Met.** The new test in `app-comment-view.test.ts` checks the policy (bare `sandbox`, no `allow-`, `script-src 'none'`, `frame-src 'none'`), checks every other header against the live frame's, and checks each refusal byte for byte: dest, site, version, query forms, no session or a stale one, a key alone or beside a session, another account's page, archived, removed, unknown, POST, other hosts.
4. **Met.** The existing tests of bubbles, Show on page and the new thread's part pass unchanged. The live branch of `frameRoute` and the live React branch are unchanged in the diff.
5. **Met.** The phone case passed in the full run and in the rerun.
6. **Met.** The order was build first, then the whole suite. See the counts above and the isolation note.

### Threat model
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

### Blocking findings
None.

### Suggestions
- **S1 (the most useful follow-up).** The still copy opens at the top and **cannot be scrolled**: `pointer-events: none` also drops the mouse wheel.
  - Reproduction: a page with 60 paragraphs and then `<section id="far">`. Pick `#far h2`. The still frame's `scrollY` is 0 and `#far` is off screen, both on opening and after `mouse.wheel(0, 3000)`.
  - What a person sees: they pick a part far down a long page, and the page jumps to its top. The part they are writing about is out of sight and out of reach until they save or cancel. The compose card's snapshot still says what the part is.
  - AC1 is met as written, and the contract allowed opening at the top. But the founder's "confusing" is only half answered on long pages.
  - Fix: append `#<id>` from the draft's anchor, or from the thread's anchor for a reply, to the still frame's `src`. A fragment needs no script, is not sent to the server, and leaves the route as it is.
- **S2.** The still document's own `<meta>` policy is `stillPolicy`, not the live meta policy (`previewPolicy`). It therefore says `base-uri <view origin>/` where the live one says `base-uri 'none'`. It also carries `sandbox` and `frame-ancestors`, which a `<meta>` ignores (with a console warning). This is harmless: no fetch directive is widened and the header governs. A meta built as `previewPolicy` with `script-src 'none'` would match the live document exactly.
- **S3.** In the worker's browser test, the nested-frame and `<object>` probes write to `parent.document`. That access would throw across opaque origins even if their script ran, so those two checks cannot fail. `top.postMessage` with a listener in the app is a probe that can fail (that is what I used). They are blocked by `frame-src 'none'` and `object-src 'none'` anyway.
- **S4.** The `<meta>` refresh in the worker's test sits inside `<noscript>`. A bare refresh, outside it, is the stronger case. I checked it by hand (above); the test could carry it too, with a delay long enough not to disturb the live frame.
- **S5 (environment).** `workers/view/test/sdk.test.mjs` fails in a worktree whose `node_modules` lacks `@ui-sdk/web`. This is worth noting for the worktree set-up.

## Note from the executive

Main moved while this was in review (#242 T-0188 and #243 T-0191 merged). The gate refuses a merge of main into the branch, so the task's commits were replayed onto main without conflict. The reviewed commit `4c8ba0b6af10b2cfd7bd5bf7199b93c21228f73d` is now `e8767917bab6cd163a63fa20b583fa9e49ac1215`; the difference between the two trees is only what #242's squash and #243 brought to main. Re-run on the replayed tree: `npm run check`, `npm run lint:react`, and after `npm run build:app` the `app-comment-write-react` browser file, 13 of 13 passed. `visitors-react` failed in the same run; it fails the same way on plain `origin/main` in this container under load (load average 17) and passed in CI on #242 and #243; T-0192 is fixing that test. It is not from this task.
