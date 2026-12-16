---
id: T-0133
title: The app never scrolls sideways on a tablet
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16, on an iPad in Safari: on the management pages of app.speck.page, "when I'm scrolling sometimes it starts to scroll on the X axis there doesn't seem to be anything on the X axis worth scrolling to so it doesn't scroll that much. Could we fix it so it won't scroll on the X axis. I don't know if there's an overflow element or not but if there is, we should fix it."

Find what is wider than the screen and fix that element. Then make sure the app's document cannot pan sideways at any width.

Read first: `AGENTS.md` (FDN-027); `workers/api/DESIGN.md`; the app's shell and routes under `workers/api/app/src/` (Pages, a folder, search results, Archived, Access, Account, a page's Comments view); how the browser tests start the stack (`workers/view/browser-test/`).

## Scope
- **Find the cause first.** In Chromium, on each screen of the app (Pages with pages, folders and pinned pages; inside a folder; search results; Archived; Access; Account; the Comments view; the phone menu open; a card's menu open; a dialog open; a tick-box selection with its bar showing; during a drag), at widths 744, 768, 820, 834, 1024, 1180 and 1366 (iPad portrait and landscape) and 390, in light and dark and both themes where the layout differs: list every element whose right edge passes the viewport or whose left edge is negative, and whether `document.documentElement.scrollWidth` exceeds the viewport. Also look for what Safari on iPad treats differently from Chromium: an element positioned or translated off-screen (a closed sheet or menu, a drag overlay, a visually hidden input, a skeleton), `100vw` widths (which include the scrollbar), negative margins, long unbroken text. Write what you found in `result.md`, with the element and the rule, even if Chromium shows no overflow.
- **Fix each cause at its source** (the element that is too wide or parked off-screen), not by hiding it.
- **Then a guard on the document:** the app's root does not pan sideways (for example `overflow-x: clip` on the root element with `overscroll-behavior-x: none`, chosen so that sticky positioning, the dialogs and menus, the drag overlay and the sideways-scrolling strips inside the page still work). Say why the property you chose is safe for those. The guard is in addition to the fixes, not in place of them.
- This applies to the React app and its skeleton (`workers/api/src/skeleton.ts`, `app-style.ts`) alike, so the first paint and the app agree. Not the server-rendered sign-in pages unless they show the same fault, and not `speck.page` (the viewer).
- **Tests:** one browser test that walks the screens above at 820 and 1180 wide (and 390) and asserts no element extends past the viewport and the document does not scroll sideways, including after trying to scroll it sideways (`window.scrollTo` / a wheel event with deltaX) and reading `scrollX` back as 0. It must fail on the cause you found when the fix is taken out.
- **Docs:** a line in `workers/api/DESIGN.md` (no element wider than the screen; the root guard).
- Out of scope: governance files, any policy or header, the viewer.

## Acceptance criteria
1. `result.md` names the element(s) that were wider than the screen or parked off-screen, with evidence, or says plainly that none was found in Chromium and what was done instead.
2. At 390, 820 and 1180 wide, on every screen listed, no element extends past the viewport and the document cannot be scrolled sideways. Tested in Chromium; the test fails without the fix.
3. Menus, dialogs, the phone sheet, the drag overlay, sticky elements and any sideways-scrolling row inside the page still work (the existing browser tests pass).
4. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `npm run test:browser`, `scripts/deploy-guard .`, `shellcheck scripts/*` and `scripts/work-check lint` pass.
5. `result.md` also has the founder's step and says that Safari on an iPad itself was not run (only Chromium), so the founder's check is the proof.

## Budget / stopping condition
About 120 tool steps. Stop and report if the only way to stop the sideways scroll is a timer, an effect hook or a script that fights the browser's scrolling.
Review rounds: 1
