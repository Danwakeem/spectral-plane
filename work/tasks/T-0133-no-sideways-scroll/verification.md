---
task: T-0133
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 603b865b7d52050110b6faa908651c6d6da9abad
verdict: pass-with-notes
---

# T-0133 verification

There were two rounds, on risk `standard`. The final head is 603b865, one commit on main 253bde7 (branch `t-0133-main3`).

- **Round 1** was on ce6b8aa, the same work on main 78f9d78, which already had the pinned strip (T-0131). It ended in `fail`, with two blocking findings (below).
- **Round 2** is on 603b865. Main had since gained T-0132 and T-0136 (backend only) and T-0135 (bulk actions: more buttons in the sticky bar of ticked items, a More menu, a dialog that lists titles). The head has the two fixes, the suggested `top-0 left-0` on the strip's screen-reader spans, and an "After review" note in `result.md`.

I changed no tracked file. The only change left in the worktree is this file. `workers/api/app-dist` is ignored, and I rebuilt it from the branch source. Mutations were undone with `git checkout --`. The probes are scratch scripts under `$TMPDIR/spectral-plane/T-0133-review/`, not in the repository. They run Chromium against the local stack (`stack.mjs`).

## Findings, round 1 (blocking, fixed in round 2)

1. **The new test still looked for the pinned card from before the strip.** `no-sideways-scroll-react.test.mjs` lines 153 and 282 used `[data-pinned-card]`. The strip's tiles are `[data-pin-tile]`.
   - Line 153's wait timed out in `beforeAll`, so all 42 tests were skipped and the file failed. Line 282's check would have passed without checking anything.
   - Fixed: both lines now use `[data-pin-tile]`.
2. **The strip's `-mx-1` was caught by the test's "content wider than its own box" rule.** In `pinned-strip.tsx`, the Pinned section, the tabs content and the tabs each held content 4 px wider than themselves (1108 in 1104, 362 in 358).
   - With only fix 1 applied, 30 of 42 tests failed: 25 on this, and 5 as a knock-on.
   - It was not a real sideways scroll: the 4 px sat inside the page padding, and scrollWidth stayed equal to the viewport.
   - Fixed: `-mx-1` is removed and `px-1` kept.

## Checks on 603b865

- `npm ci`, `npm run build:app`: ok.
- `npm run lint:react`: pass.
- `npm run check`: pass.
- `scripts/work-check lint`: 132 tasks ok.
- `npm run test:browser`: 34 files pass; 396 tests pass, 3 skipped (399). This includes `no-sideways-scroll-react` (42), `pins-react` (its test with ten pins), `folders-react` (drags with the mouse, onto a step of the path, by keyboard, by long-press, and of several ticked cards; the bar of ticked items) and `bulk-react`.
- Product code has no new `useEffect` or other effect hook, and no `setTimeout` or `setInterval`.
- `npx vitest run --project workers`, `scripts/deploy-guard .` and `shellcheck`: not re-run. The change touches none of the Workers' logic, wrangler config or scripts (`app-style.ts` is a CSS string), and CI on the pull request runs them.

## Acceptance criteria

1. **Met.** `result.md` names each element, the rule behind it and the evidence: the notice, dialog titles and words, the folder path, the drag overlay, screen-reader spans, Arcade's starfield, and the elements parked off-screen that were left alone.
2. **Met in Chromium.**
   - The test walks every listed screen at 390, 820 and 1180, light/Normal and dark/Arcade, and tries to pan with `scrollTo`, `scrollLeft`, `scrollBy` and a sideways wheel.
   - Mutation checks (made in round 1, with the two fixes applied):
     - Removing `[overflow-wrap:anywhere]` from the notice in `routes/pages.tsx` makes the 6 notice tests fail.
     - Removing `overflow-x: clip` from `body` and `#root` makes the 6 "Access and Account" tests fail (`scrollX` 1200, not 0).
3. **Met.**
   - The existing browser tests pass.
   - Sticky still works:
     - At 390, after scrolling down 600 px, the top bar is `sticky` at top 0, and the Appearance menu opens at y 45, just under its button at y 8 (round 1 probe).
     - The bar of ticked items stays `sticky` at the same place on screen while the page scrolls (round 2 probe).
   - The strip keeps scrolling inside its own box. Round 1 probe with 12 pinned pages with long titles:

     | Width | Strip's scrollWidth | Strip's visible width |
     | --- | --- | --- |
     | 390 | 2252 | 366 |
     | 820 | 2444 | 780 |
     | 1180 | 2444 | 1112 |

     A sideways wheel over the strip moved its `scrollLeft` from 0 to 300 at every width, while `window.scrollX` stayed 0.
   - Drop targets are found from the pointer (`pointerWithin`), so the smaller overlay, now kept inside the window, does not change which folder a mouse or touch drag lands on.
4. **Met**, for the checks run above.
5. **Met.** `result.md` has the founder's steps and says that Safari on an iPad was not run.

## Probes of the whole app

- **Round 1, pinned strip.** 12 pinned pages, a third of their titles one unbroken word, and a folder with a long name. At 390, 820 and 1180, with mouse and touch contexts:
  - `documentElement.scrollWidth` equalled `innerWidth`;
  - `window.scrollTo(500, 0)` left `scrollX` at 0;
  - no element reached past the viewport outside a box that clips it.
- **Round 2, bulk actions.** At 390 wide, five long-titled pages ticked (three titles one unbroken word, 90 characters). The bar, the More menu open, and the Archive dialog that lists the titles open: each time scrollWidth was 390 against innerWidth 390, `scrollX` was 0 after `scrollTo(500, y)`, and nothing reached past the viewport outside a box that clips it. Make public… was not probed: it is disabled when every ticked page is already public. The bulk confirmation dialogs are alert dialogs, so the `overflow-wrap` on `alert-dialog-title` and `alert-dialog-description` covers them.

## Notes (not blocking)

- **Touch was not checked.** Chromium's headless shell ignores synthesized touch scroll gestures: in a plain control page with no guard, neither a sideways nor an up-down swipe scrolled anything. So a touch swipe on the strip, and a touch pan of the page, are not shown here. The founder's iPad check (in `result.md`) is the proof for touch and for Safari.
- **The new test does not cover the strip overflowing.** It pins one page, so it has no Pages view with many pinned pages. That case is covered by `pins-react`'s test with ten pins and by the probe above. Adding ten pins at 390 to this test would cover it here too.
- **The guard is in two places.** It is in `app.css` and again in the skeleton's sheet (`app-style.ts`), so the two have to be kept the same.
