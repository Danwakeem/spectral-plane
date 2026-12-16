# T-0133 result

## What was wider than the screen (criterion 1)

Found with a Playwright probe (signed in, five pages, one with a title that is one 90-character word, a folder named with one long word, two pinned pages), measuring every element's rectangle, every element whose content is wider than itself, and `document.documentElement.scrollWidth`, at 390, 744, 820, 1024, 1180 and 1366, light and dark, Normal and Arcade, on Pages, a folder, search, Archived, Access, Account, the commenting view, the phone menu, the appearance and account menus, a card's menu, dialogs, the bar of ticked items, a drag to each edge, and the skeleton (app script blocked). A title, a folder name and a notice are any text, and that text is what overflowed:

| # | What | Rule | Evidence (Chromium) | Fix |
| --- | --- | --- | --- | --- |
| 1 | **The notice after a change**, with a page title in it ("Pinned “Supercali…”.") | `p[role=status]` in `routes/pages.tsx` (also `Said` in `list-row.tsx`, the commenting view's notice): `overflow` visible, no `overflow-wrap`, so one long word spills out of its box | `document.documentElement.scrollWidth` 697 at 390 wide (text 680 px in a 356 px box); back to 390 when the `<p>` is removed. This is the founder's symptom: a real sideways scroll of a few hundred pixels with nothing to see. | `[overflow-wrap:anywhere]` on the three notices |
| 2 | **Dialog titles and words** that carry a title or a folder name (Move to…, Archive, Delete folder, Rename, visibility) | `AlertDialogHeader` is a grid whose track grows to the longest word, so the dialog's header, words and footer were 1012 px wide on a 390 or 820 px screen (`header 41→1053` at 390) | measured at 390, 820, 1180 | `overflow-wrap: anywhere` on `alert-dialog-title`, `alert-dialog-description`, `sheet-title`, `sheet-description` in `app.css` (one place, the shadcn files stay as written) |
| 3 | **The path above the folders inside a folder** (current folder's name; the earlier steps) | `li` / `span` with `px-2 py-1.5` and no wrapping | `scrollWidth` 410 at 390 wide with a 46-character folder name | `min-w-0` on the items and `[overflow-wrap:anywhere]` on the name and the links |
| 4 | **The drag overlay** | `DragOverlay`: a `position: fixed` wrapper as wide as the dragged card (376 px) with a narrower pill in it, translated by the pointer | wrapper at -144 to 232 when dragged to the left edge, 629 to 1005 on an 820 px screen when dragged to the right | `lib/drag.ts` (`keepInWindow`, the arithmetic of `restrictToWindowEdges`, which is not a dependency) as the overlay's modifier, and the wrapper is `max-content` wide so it is as wide as the pill |
| 5 | **Screen-reader text after a truncated title** (`sr-only` " (opens in a new tab)", " (folder)", " comments, open the commenting view") | `position: absolute` with no offset: it sits where the text ends, and the `truncate` heading is not its containing block, so the heading's `overflow: hidden` does not cut it. It is at x = 769 on a 390 px screen. | Chromium does not count it (scrollWidth stays 390: removing it changes nothing), but this is the classic Safari fault of a 1 px clipped element far to the right | `top-0 left-0` on those spans, so they sit at the card's corner |
| 6 | **Arcade's starfield** | `.sky::before { inset: -2.5rem -1rem … }` is 2 rem wider than its box and, at 390, reaches exactly the screen edge | no scroll in Chromium; the test's "content wider than its own box" rule flags it | `inset: -2.5rem 0 -0.5rem`: as wide as the box. The stars lose a 1 rem bleed into the page margin, which is not visible |
| 7 | **Not a cause, but parked off-screen** | dnd-kit's live region (`position: fixed; margin: -1px`, 1 px, clipped) and the skeleton's `.vh` "Loading" | at -1 to 0 on every Pages screen; fixed or clipped and one pixel, so neither adds scroll width | left as is; the test ignores 1 px visually hidden things |

Nothing else was wider than the screen in Chromium: the top bar, the phone sheet (it is unmounted when closed, and measured after its slide), menus, the bar of ticked items, Access, Account, the commenting view with a long title, the skeleton at 390, 820 and 1180, and no `100vw` or negative margin exists in the app.

## The guard (criterion 2)

`app.css`: `overscroll-behavior-x: none` on `html`, and `overflow-x: clip` on `body` and on `#root`. The skeleton's sheet (`app-style.ts`, `SKELETON_CSS`) has the same for `body:has(.sk-shell)`, `#root:has(> .sk-shell)` and `html:has(.sk-shell)`, so the first paint and the app agree. The server-rendered sign-in pages and the viewer are untouched.

Why this is safe:
- **`clip`, not `hidden`:** it makes no scroll container, so `position: sticky` (the top bar, the bar of ticked items) keeps working, and a `fixed` element (a dialog, a menu, the sheet, the drag overlay) is never cut by an ancestor's `overflow`. The sideways-scrolling strips inside the page (T-0131's Pinned strip) scroll in their own box, which `clip` on an ancestor does not touch.
- **On `body` and `#root`, not on `html`:** the value of `body` is the viewport's (the user cannot pan), and `#root` makes sure nothing inside the app can make the document wider for a script that scrolls it. On `html` it broke menus: with `overflow-x: clip` there, floating-ui (Radix menus) took the page for a scroll container and, after scrolling a page's height on a phone, put the Appearance menu 2000 px above its button. `pins-react.test.mjs` found that on the first full run; moving the guard off `html` fixed it (measured: menu top 79 px with the guard on `body` only, -1623 px with `html`).
- **`overscroll-behavior-x: none`** stops the rubber band at the side. It does not touch vertical scrolling.
- The guard is in addition to fixes 1 to 6 and not instead of them: with the guard and not the fixes, the new test still fails (the dialogs and the drag overlay are wider than the screen even if the page can't pan).

## Test (criterion 2)

`workers/view/browser-test/no-sideways-scroll-react.test.mjs`: 42 tests (390, 820, 1180 wide, light/Normal and dark/Arcade). A person with a page whose title is one long word, a folder whose name is one long word, a pinned page and an archived page walks Pages, inside a folder, search, Archived, Access, Account, the phone menu (below 768) or account menu, the appearance menu, a card's menu, the Archive, New folder, Delete folder and Move dialogs, the bar of ticked items, the notice after pinning, a drag to each edge, and the commenting view (with its Comments tab on a phone). On each screen no seen element reaches past the viewport or sticks out of its own box (1 px hidden things ignored), `scrollWidth` equals the viewport, and on Pages, Access, Account and the commenting view a 4000 px element is added in `#root` and `window.scrollTo`, `scrollLeft`, `scrollBy` and a wheel with `deltaX` leave `scrollX`, `documentElement.scrollLeft` and `body.scrollLeft` at 0.

It fails without the fix: with the app's changes taken out (`git apply -R`, the test kept), 28 of 42 fail (the notice, the Archive and Move dialogs, the path inside a folder, the drag, Arcade's starfield, the menus' measured box); with only the guard taken out, the six "Access and Account" tests fail on `scrollX` 1200 instead of 0.

## What changed

- `workers/api/app/src/app.css`: the guard, the dialog wrapping, the starfield.
- `workers/api/app/src/lib/drag.ts` (new), `routes/pages.tsx` (the overlay's modifier and width, the notice, the path: seven lines), `components/list-row.tsx`, `routes/page-comments.tsx`, `components/page-card.tsx`, `components/folder-card.tsx`.
- `workers/api/src/app-style.ts`: the guard for the skeleton.
- `workers/api/DESIGN.md`: the rule and the guard, with why not `html`.
- `workers/view/browser-test/no-sideways-scroll-react.test.mjs` (new).

No policy, header or `/_api/` rule, no effect hook, no timer in product code. The test waits on locators, `document.getAnimations()` finishing and two animation frames.

## Checks (criterion 4)

- `npm run check`: pass. `npm run lint:react`: pass. `scripts/deploy-guard .`: ok. `shellcheck scripts/*`: pass. `scripts/work-check lint`: ok.
- `npx vitest run --project workers`: 47 files, 1279 tests pass.
- `npm run test:browser`: 33 files, 390 tests pass, 3 skipped (as before). The first full run, with the guard on `html`, had `folders-react` and `pins-react` (phone) fail on the menu position described above, and `log-guard` fail once under load; the guard was moved off `html`, and the second full run passes everything, `log-guard` included.

## For the founder (criterion 5)

Safari on an iPad itself was **not run**: only Chromium. The cause that is certain to have produced your symptom in any browser is the first row (a notice carrying a long page title is wider than the screen, so the page pans by a few hundred pixels). Rows 2 to 5 are real in Chromium too but only show with a long title or name, or in a drag; row 5 is the thing that Safari treats differently from Chromium. Your check, which is the proof:

1. On the iPad in Safari (with the new version live), open app.speck.page/pages and scroll up and down a few times, in portrait and in landscape: the page should never move sideways, even a little.
2. Pin a page that has a long title and open a "Move to…" or "Archive" dialog for it: the dialog fits the screen and nothing pans.
3. Open a folder with a long name: the path above the cards does not run off the screen.
4. Drag a card to the edge of the screen: the card follows and stays on the screen.
5. Open the menu after you have scrolled down a page: it opens next to its button.

If it still pans, tell me what you were doing when it happened (the screen, and whether a menu, a dialog or a drag was open) and the width of the iPad.

## After review (executive, 2026-12-16)
The work was rebuilt on a main that has the pinned strip (T-0131) and bulk actions (T-0135). The reviewer found the new test failed there, and two fixes were applied: the test's selector for a pinned page is now `[data-pin-tile]` (was `[data-pinned-card]`), and the strip's `-mx-1` in `pinned-strip.tsx` is removed (it made its parents' content 4 px wider than their box; so the line above that says no negative margin exists was true only before the strip). The strip's screen-reader spans also got `top-0 left-0`. Test counts above are from before the rebuild; the reviewer's record has the current ones.

## Founder proof (2026-12-16)
The founder, on the iPad in Safari (the work was tested in Chromium only): "Sideways scroll on the iPad is working great."
