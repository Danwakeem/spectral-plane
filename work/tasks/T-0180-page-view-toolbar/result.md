---
task: T-0180
author: worker
---

## Summary
The page view (`/pages/:artifactId`) is now one toolbar on top and the page's frame filling the rest of the window. The app's top bar and padded column are not drawn on this route. Comments are closed on arrival: a toggle opens them as a panel beside the page (desktop) or a bottom sheet over it (phone). No capability, `/_api/` route, frame message or frame sandbox/source changed. No `useEffect`, no timers, no new dependency.

## What changed (files)
- `workers/api/app/src/routes/page-comments.tsx`: new layout (toolbar, frame, panel/sheet), "More" menu, notices.
- `workers/api/app/src/routes/layout.tsx`, `main.tsx`: the route carries `handle: { bare: true }`; the layout draws only `<Outlet />` for it.
- `workers/api/app/src/lib/comment-view.ts`: `tab` now means comments closed ("page") or open ("comments"); `startPick` no longer forces it; a bubble press and a saved comment open the comments; "Show on page" and replies leave it alone.
- `workers/api/README.md`: the phone/tabs paragraph replaced by the new layout.
- Tests: `workers/view/browser-test/page-view.mjs` (helpers, new), `page-view-react.test.mjs` (new), and the updated tests below.
- Task folder: four PNGs (deviceScaleFactor 2): `desktop-comments-closed`, `desktop-comments-open`, `phone-comments-closed`, `phone-comments-open` (a page with three threads).

## Design choices you made that the contract left open
- Toolbar: back arrow + "Pages" (label hidden on phone, still the accessible name), title (truncated, `title` attribute), visibility badge, "version N", **Comment**, **Comments (n)** (`aria-expanded`), **More** menu. At phone width the order puts back/title/More on row 1 and badge/Comment/Comments on row 2; "version N" is screen-reader-only on a phone to keep two rows.
- More menu: Show bubbles, Show resolved (checkbox items), Reload, Sharing, Make public…/Make private…, Open page. Reload went into the menu too (the contract did not list it).
- Wide: panel is 22.5rem, a flex sibling, so the frame narrows. It is also open while a note is composed (derived, no state). Phone: comments sheet (shadcn Sheet, bottom, 85dvh) with a "Back to the page" button; compose keeps its own sheet.
- Opening by itself: Comment on phone puts the sheet away (so the page can be picked); a bubble press opens the comments; Save opens them on the new thread; Show on page closes the sheet on phone only; replies and goTo do not change it.
- Not remembered across visits: the held store's tab is reset by a ref-callback cleanup (stable via `useCallback`) when the route unmounts.
- Copied-request notice is an overlay at the bottom of the page area (does not push the page), with a close button. The pick hint is one in-flow row above the frame. Visibility/Restore result messages are a one-row strip under the toolbar.
- The "Your page as published…" note is `sr-only` now.
- Page not framed: comments are the main content in a scrolling column (max-w-3xl); no toggle.

## Checks run (exact commands and results, in order, after the last source change)
1. `npm run lint:react`: pass (no output).
2. `npx tsc -p workers/api/app/tsconfig.json`: pass.
3. `npm run build:app`: built.
4. `npx vitest run --config vitest.browser.config.ts`: 35 files; 34 passed, 1 failed; 348 tests passed, 1 failed, 3 skipped. The one failure is `page-invites-react` (see Not checked).
5. `npx vitest run --project workers`: 58 files, 1513 passed, 2 failed (`page-invites.test.ts`, the T-0176 name-first cases; failing without my changes, see below).
6. `scripts/work-check lint`: 175 tasks ok.
`app-comment-write-react`, phone case: it passed here, every time it did not time out (it is the known older-Chromium failure on main; I did not see that failure).

## Tests changed
- `app-comments-react`: toggle and open before reading threads; "3 open" text became the toggle's "Comments (3)"; Open page, Show resolved/bubbles and Reload go through the menu; archived case checks Reload absent in the menu; back link is in `header`; the phone case now checks closed-by-default, two-row toolbar, frame fills the window, sheet and "Back to the page" (replaces the Page/Comments tabs).
- `app-comment-write-react`: Show resolved via the menu; Copy request opens the comments first; phone case rewritten for the sheet (replaces the tabs).
- `no-sideways-scroll-react`: the view check opens the comments (panel or sheet) at every width instead of clicking a tab.
- `page-invites-react`: Sharing via the menu; the guest's absent controls are checked in the menu.
- `restricted-pages`: Open page / Make public… / Make private… via the menu.
- `pins-react`, `page-state-react`, `visitors-react`: no edit needed.
- New `page-view-react.test.mjs` (criterion 6, 1280×800): arrive (frame 1280 wide, bottom at 800, window does not scroll, comments closed), open (frame narrows by 360), comment on a part, see the thread and bubble. With `T0180_SHOTS=<dir>` it also saves the screenshots.

## Not checked
- `page-invites-react` and `page-invites.test.ts` fail on the base commit too (with my work stashed): the guest is not asked for a name before accepting although `display_name` is null. It is the other worker's area. I checked my edits of `page-invites-react` by temporarily skipping that name step: the rest passes.
- Under CPU load from other sessions, unchanged steps (sign-in click, `visitors-react`, `images.test` port clash) timed out in some runs and passed on rerun; the final full run had only the failure above.
- Acceptance 2 "at most two rows" is asserted as header height ≤ 110 px at 390 wide, not by counting rows. No dark-theme or other widths.

## Notes for the reviewer
- `choose(n, false)` (bubble) and `saved` set the tab; `choose(n, true)` does not. The sheet and the panel render the same `comments` element, one at a time.
- The ref-callback reset runs on unmount only; a different artifact gets a new store anyway.

## Round 2

**B1 (fixed).** A refused write now opens the comments wherever the person is: `refused` and the stale-pick `end` in `workers/api/app/src/lib/comment-view.ts` also emit `tab: "comments"` (the panel at desktop width, the sheet on a phone). No effect, no timer. I checked it in a browser at 1280×800: revise the page under an open note, press Save, and after the reload has settled the core's words ("the page is at version 2, not 1…") are still visible in the panel.

**S4 (done, small).** The store already kept the note after the refusal; the comments column now shows it under the refusal ("Your note, kept for when you pick the part again"), and it fills the note box again on the next Comment.

**S1.** On a phone, Escape or "Back to the page" returns focus to the Comments toggle (`onCloseAutoFocus` on the sheet; the toggle has `id="comments-toggle"`). Checked in a browser, both ways.

**S2.** At phone width the pick hint reads "Tap a part, or" next to the existing Whole page button; it is not cut off and the window does not scroll sideways. Desktop wording unchanged.

**S3.** Phone row 1 is now back, title, visibility badge, More; row 2 stays Comment, Comments (n).

S5 left as asked. Pictures: `phone-comments-closed.png` and `phone-comments-open.png` retaken at deviceScaleFactor 2; the desktop PNGs are unchanged in look.

**Checks, in order, after the last source change:**
1. `npm run lint:react`: pass.
2. `npm run build:app`: built.
3. `npx vitest run --project workers`: 58 files, 1517 passed.
4. `app-comment-write-react.test.mjs` run on its own 5 more times (verbose): the refused-write test passed 5 of 5 (and 9 of 9 in earlier runs). The phone case of that file failed in isolation at `signIn`/`openView` timeouts each time, the known environment flake. With my changes taken out (baseline `ad3256a` sources) it fails the same way in isolation, and the refused-write test failed there once in 3, which was B1.
5. `npx vitest run --config vitest.browser.config.ts` (whole suite): 35 files passed, 349 tests passed, 3 skipped, 0 failed (the phone case passed in it).

Not done: no new automated test for S1–S4 (appearance and focus detail; the existing refused-write test covers B1).
