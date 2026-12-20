# T-0187 result

## Files changed
- `workers/api/app/src/components/ui/popover.tsx` (new): shadcn-style Popover, Anchor, Content over `radix-ui` (already a dependency, 1.8.4; nothing added).
- `workers/api/app/src/lib/comment-view.ts`: `popover` in the view state, `acceptRect`, `press`, `closePopover`, `speckAt`/`speckAway` handling, exported `NARROW`.
- `workers/api/app/src/routes/page-comments.tsx`: the popover, and `Thread` made reusable (`inPopover`).
- `workers/api/src/page-comments-lib.js` (frame script): bubble box in `speckBubble`, `speckWhere` answer, `speckAway`.
- `workers/api/README.md`: two lines.
- Tests: `workers/view/browser-test/app-comments-react.test.mjs`, `app-comment-write-react.test.mjs`.

## Design
- Placing: an invisible `PopoverAnchor` (absolutely positioned in the page-area box at the bubble's clamped box) and Radix `PopoverContent` (`side=bottom`, flips and shifts, `collisionBoundary` = the page-area box, held with `useState` as a ref callback). No effect, no timer; open/close are event handlers (`onOpenChange`, close button, store messages); transitions are Radix's CSS animation classes.
- Closing: Escape and outside press by Radix (`onOpenChange`); a press on the page inside the frame (which the parent document cannot see) by the frame's `speckAway`; close button; another bubble replaces the thread (content keyed by thread, so focus re-enters); Show on page, Comment, Reload and a page with no frame close it. A reply being written is not dismissed by an outside press (the frame is the still copy then); Escape/close drops it.
- Reuse: the same `Thread` component (reply, resolve/reopen, Copy request); "Show on page" is hidden in the popover. A reply box shows only where its thread is shown (popover while it holds that thread). Refusal of a resolve shows in the popover.
- Focus: Radix moves focus into the content on open; on close Radix returns it to the previously focused element.
- Saved comment (executive's reading, as the contract says): on a wide screen the thread opens in a popover at its bubble (frame asked `speckWhere` after scrolling; whole-page comment: top middle) and the sidebar is left as it was. Phone: unchanged (sheet).
- The popover content is looked up by thread number in the app's loaded threads; the frame only gives a number it drew and a box.

## What the frame sends and how it is checked
`{speckBubble: N, at}`: only the live frame's window; N only if drawn (`acceptPress`); `at` through `acceptRect`: four finite numbers, w/h not negative, else null (popover at top middle); x/y clamped to the frame's `clientWidth/Height`, w/h to what is left. `{speckAt}`: believed once, only for the number asked, and drawn. `{speckAway}`: carries nothing; closes only. All text comes from the app's own threads; nothing from the frame is rendered.

## Criteria
1. Browser test (new, `app-comments-react`): popover within 40 px of the bubble and inside the frame box, focus in it, comments toggle `aria-expanded=false`; with the list open it stays open and the popover shows.
2. Reply and Resolve/Reopen from the popover in `app-comment-write-react` (reply uses T-0185's still copy; passes).
3. Escape, press on the page, close button; another bubble switches (new test and updated ones).
4. Saved comments (several tests) show `[data-popover-thread]`; list stays closed.
5. Phone test unchanged and passing.
6. New test: press from the app's own window, unknown thread, unasked `speckAt`, `speckAway` open nothing; huge/negative/Infinity/NaN/string boxes keep the popover inside the frame's box; no markup, no shell violations.
7. One main-path test added; tests that expected the sidebar after a bubble press or save updated, none deleted (details below).
8. See commands.

## Tests changed
- `app-comments-react`: "works both ways" now expects a popover on a bubble press and the list closed; list-open case added; "Show on page" closes the popover; the revise test opens the list itself.
- `app-comment-write-react`: after Save the thread is read in the popover; reply and Resolve/Reopen exercised there, then the list path as before; writes count 5 -> 7 (one more resolve/reopen cycle); the forged-focus and copy-request tests look in the popover.

## Commands
- `npm run build:app` (after last source change), `npm run lint:react` clean, `npm run check` clean.
- `npx vitest run --project workers`: 58 files, 1523 tests passed.
- Browser: `app-comments-react` 6 tests pass, `app-comment-write-react` 13 pass; `page-view-react`, `comments`, `comment-library`, `save-comment` pass (one 6-file run: 81 passed, 3 skipped, plus the one failure fixed afterwards and re-run green).

## Not done / notes
- A popover stays where it was opened if the page scrolls (it is not following the bubble); it moves to the bubble again when the frame is redrawn after a reply.
- While a reply is written the still copy has a one-line note above it, so the popover sits about one line off from the bubble.
- `page-preview.html` and the viewer untouched.
