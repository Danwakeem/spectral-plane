---
task: T-0187
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: bbd169cc8edf1ecaaa85945d17e2b0932b15880e
verdict: pass-with-notes
---

# T-0187 independent review

I reviewed head `5e43f09`, branch `t-0187-bubble-popover`, rebased onto `origin/main` = `57f17ca`. I read `git diff origin/main...HEAD`. The product changes are:
- `components/ui/popover.tsx` (new, Radix over the existing `radix-ui`);
- `lib/comment-view.ts` (`popover` state, `acceptRect`, `press`, `closePopover`, `speckAt`/`speckAway`);
- `routes/page-comments.tsx` (the popover, and `Thread` with `inPopover`);
- `src/page-comments-lib.js` (the frame script: `at` on `speckBubble`, the `speckWhere` answer, `speckAway` on a trusted `pointerdown`);
- the README.

There is no other product change.

## What I ran (worktree root)
- **`ls -la node_modules/@spectral`:** `api`, `core` and `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0187/…`.
- **`npm run check`:** pass. **`npm run lint:react`:** pass, 0 warnings.
- **`npx vitest run --project workers`:** 58 files, 1523 passed.
- **`npm run build:app`, then the six comment browser files together:**
  - files: `app-comments-react`, `app-comment-write-react`, `page-view-react`, `comments`, `comment-library`, `save-comment`;
  - result: 6 files, 82 passed, 3 skipped, 0 failed.
- **Effects and timers:** I grepped the product diff for `useEffect|useLayoutEffect|useInsertionEffect|setTimeout|setInterval|requestAnimationFrame|innerHTML|dangerouslySetInnerHTML` and found nothing. Open and close happen in handlers (`onOpenChange`, the close button, store messages). The collision boundary is a `useState` ref callback. Animations are Radix's CSS classes. Only the new test uses `setTimeout` (a 300 ms settle), which tests may do.
- **Scratch Playwright runs against the test stack** (`startStack` with a GitHub stand-in, Chromium, 1280×800, light):
  - four runs: `$TMPDIR/spectral-plane/T-0187/review{,2,3,4}.mjs`, with logs beside them;
  - screenshots in `$TMPDIR/spectral-plane/T-0187/shots/`;
  - the test page: a long page with a bubble on the header, one at the right edge (`fx 0.99`), one on a part with an 11-note thread, and one at the very bottom.

## Acceptance criteria
1. **Pass.** With the sidebar closed, a bubble opens its thread in a popover 8 px from the bubble, inside the frame's box, with focus on its close button. `aria-expanded` stays `false`.
   - With the sidebar open, it stays open and the popover shows. The thread is also `aria-current` in the list.
   - Right-edge bubble: the popover shifts left and stays inside, with the list open (`02-right-edge-sidebar-open.png`) and closed.
   - Bottom bubble: the popover flips above.
   - Long thread: the popover is capped at the available height and scrolls inside (scrollHeight 1900 / client 504; the wheel scrolls it).
2. **Pass.** I wrote a reply in the popover:
   - The live frame left the document and the still copy (T-0185) was in place.
   - A press on the still copy and a press on the toolbar title both kept the draft.
   - Send saved the row, the reply appeared in the popover, and the popover re-anchored 8 px from the bubble after the live frame came back.
   - The sidebar stayed closed throughout.
   - Resolve and Reopen work from the popover.
   - In a reopen loop (see Attacks), typing a reply in the sidebar landed every character.
3. **Pass.** Each of these closes the popover: Escape, the close button, a press on the app's toolbar, and a press on the page inside the frame (`speckAway`).
   - Another bubble switches the thread.
   - A press on the Comments toggle or More while the popover is open does what it says with one click, and closes the popover.
4. **Pass.** Saving a comment on `#p8` showed its thread in the popover 8 px from its new bubble, with focus in it. The sidebar stayed closed.
5. **Pass.** At 390 px a bubble opens the sheet's list with the thread. There is no popover and no sideways scroll. The phone test is unchanged and passes.
6. **Pass, with one gap** (suggestion S1). These opened nothing:
   - from the frame: `"1"`, `1.5`, `NaN`, `-1`, `99999`, `[1]`, `null`, a markup string, an unasked `speckAt`, and a bare string or number;
   - from another window (a popup on another origin calling `opener.postMessage`).

   Boxes that were negative, huge (1e9), `Infinity`, `w/h` below 0, strings with markup, `"<script>"`, `null`, or partly outside the frame all kept the anchor inside the frame and the popover inside the frame's box. No markup ran (`window.pwned` undefined), and the shell logged no policy violations. The gap is a box whose height reaches the frame's bottom, such as `{x:0,y:0,w:10,h:755}` or `{x:600,y:0,w:10,h:2000}`: the anchor is clamped inside the frame, but Radix can't fit the popover on either side, so it is drawn at y = 808, just below the 800 px window (off-screen, never over the toolbar or the list). Slightly shorter tall boxes squash it to 26 to 44 px high. Only a page's own script can send such a box, it affects only that page's own view, and Escape closes the popover. A legitimate bubble is 22 px.
7. **Pass.**
   - New test: the T-0187 case in `app-comments-react` covers placement, focus, the closes, the switch, the list-open case and forged boxes. It waits on `[data-popover-thread]`, which doesn't exist without the feature, so it would fail on `origin/main`.
   - Updated tests: those that expected the sidebar after a bubble press or a save now read the popover, then still exercise the list path ("Show on page", `aria-current`, resolve in the list, Show resolved). Nothing was deleted.
   - The write count goes from 5 to 7 because of the extra resolve/reopen in the popover, and the test says so.
   - The revise test opens the list itself.
8. **Pass**, as listed under "What I ran".

## Attacks and results
- **Wrong thread:** the popover's content is looked up by number in the app's own loaded threads. A forged `speckBubble` can only name a number in `drawn`, which means this page's own threads that the person can already see. Numbers with no thread opened nothing.
- **Bursts:** 2000 `speckBubble` messages in one task settle to one popover, inside the frame box. The app stays responsive.
- **Reopen loop** (page `setInterval` posting `speckBubble` every 300 ms):
  - the toggle, More and a sidebar reply keep working;
  - while a note is written the live frame is gone, so the loop stops reaching the app.
  - **But** with the Sharing dialog open, each reopen puts the popover above the modal overlay and takes the focus from the dialog (screenshot `10-sharing-under-loop.png`). Keys then go to the popover's own buttons, never into the page.
  - How bad: a page that does this makes its own view tiresome. It is no worse than what T-0185 already records: a page can `focus()` itself even behind a modal, which is worse because the keys go into the page. A real press can't reach a bubble while a modal is open. Suggestion S2.
- **`speckAway` spam** (every 50 ms): no popover can stay open for that page. The sidebar still shows every thread. This affects only the page's own view.
- **Page calls `focus()` while the popover is open:** focus moves to the iframe and the popover stays open, so Escape then goes to the page. This is the known T-0185 limit and adds no new exposure.
- **Markup:** nothing from the frame is rendered. `at` is reduced to four clamped numbers, and the thread text comes from the app's own data.

## Focus
- **On open:** the close button in the popover. Tab and Shift+Tab inside it loop through Close, Reply, Copy request, Resolve, and never reach the frame.
- **On close:** focus goes to `<body>`, for Escape, the close button, an outside press and Resolve alike. `result.md` says that Radix "returns it to the previously focused element"; it doesn't, because there is no trigger to go back to. Body is usable (the next Tab starts at the toolbar), but a keyboard person loses their place on the page. Suggestion S3.
- **Same bubble again:** pressing the open thread's bubble leaves focus in the frame, and then Shift+Tab leaves the popover and closes it. This is minor.

## The worker's two open points
- **Page scrolls with the popover open:** it stays open where it was, pointing at nothing. The bubble scrolled to y = −244 while the popover stayed put (`04-after-page-scroll.png`). The thread stays readable and closable, and a press on the page closes it. No criterion covers scrolling, so this is a suggestion (S4): close it on the frame's next `speckScroll` while no reply is being written, or re-anchor it.
- **About one line off while a reply is written:** confirmed (`06-replying.png`). The still copy sits below a 33 px note, and the still copy draws no bubbles, so there is nothing to misalign against. After sending, it re-anchors 8 px from the bubble. This is cosmetic, not a criterion failure.

## Usability
- Placement looks right: below the bubble, shifted at the right edge, flipped at the bottom, and inside the narrowed page area when the list is open.
- It also looks right in Arcade dark (`08-arcade-dark-long-thread.png`): an opaque dark card with a readable thread.
- Screenshots taken during the 150 ms fade-in show the page through the card. After the animation it is opaque.
- Resizing from wide to phone with the popover open hides it without opening the sheet. Widening again brings it back. This is harmless.

## Blocking findings
None.

## Suggestions
- **S1.** Cap the box in `acceptRect` at a bubble's size (for example `w`, `h` ≤ 64), or anchor on the box's centre point. Then a box as tall as the frame can't push the popover below the window or squash it. This is a one-line change; the criterion 6 wording ("moves nothing outside the frame's box") holds today for the anchor, but not for the popover in that one case.
- **S2.** Ignore `speckBubble` while a modal dialog of the app is open (or while one is open, don't move focus on a message-driven open). Then a page's message loop can't pull focus out of Sharing or Visibility.
- **S3.** On close, return focus to the iframe (where the bubble is), or to the Comments toggle, rather than `<body>`. Also correct the focus sentence in `result.md`.
- **S4.** Close or re-anchor the popover when the frame reports a scroll (`speckScroll`) while no reply is being written.

## Note from the executive

Main moved during this review (#246, T-0194, merged). The gate refuses a merge of main into the branch, so the task's commits were replayed onto main without conflict. The reviewed commit `5e43f0974b433ed0a78c3bfed5921ab0084eb729` is now `de61fe7a7cc6d32360dc2301a58fe23606163cc3`; the difference between the two trees is only what #246 brought to main. Re-run on the replayed tree: `npm run check`, `npm run lint:react`, and after `npm run build:app` the `app-comments-react`, `app-comment-write-react` and `app-react` browser files, 3 files and 37 tests passed. Suggestions S1 to S4 go to a follow-up task.

## Second note from the executive: CI failure on #247 and its fix

CI's `browser-tests` failed on #247 in one test neither the worker nor the review ran: `page-invites-react.test.mjs` waited for an invited person's saved comment in the comments list (`li[data-thread="1"]`). Under this task a saved comment shows in the popover and the list stays closed (criterion 4), so the test's expectation was the old behaviour. The executive changed that one line to look in the popover (`[data-popover-thread="1"]`); the next line's check that an invited viewer has no Resolve button still holds and now covers the popover. No product code changed. Run after the change: `page-invites-react`, 1 of 1 passed. The rest of CI's browser suite had passed (34 files, 352 tests).

## Re-review after the CI fix

Reviewed head `bbd169cc8edf1ecaaa85945d17e2b0932b15880e`. `git diff de61fe7 HEAD -- . ':!work'` is one line in `workers/view/browser-test/page-invites-react.test.mjs` plus a comment: after an invited viewer saves a comment, the test waits for it in `[data-popover-thread="1"]` instead of `li[data-thread="1"]`. No product code changed.

- **Judgment:** the new expectation is the right one. Criterion 4 says a saved comment shows in the popover and the list does not open; the old line waited for the list. The CI failure was the old expectation, not a break for an invited viewer: the viewer's comment shows in the popover, and the test still checks that one row was stored.
- **The Resolve check still means something.** The popover renders the same `Thread` with `canResolve={role !== "view"}` as the list (`page-comments.tsx`, the list and the popover), and `count(Resolve, 0)` polls after the thread is visible, so it now checks that a viewer sees no Resolve in the popover. Before, it checked the list.
- **Other stale expectations:** I grepped the browser tests for `li[data-thread` after a Save or a bubble press. None remain at desktop width with the list closed: `page-view-react` saves with the list already open, the `app-comment-write-react` phone case keeps the sheet (criterion 5), and the `app-comments-react` wide case at the "looks right" test presses a bubble with the list open. `comments.test.mjs` is the chat preview, out of scope.
- **Ran:** `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts` on `page-invites-react` and `app-comments-react`: 2 files, 13 tests passed, 0 failed.

Verdict unchanged: pass-with-notes (S1 to S4 stand).
