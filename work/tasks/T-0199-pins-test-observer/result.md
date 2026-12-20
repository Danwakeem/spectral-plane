# T-0199 result

## Cause
Confirmed. `arm(floor)` set `cards: Infinity`, and the first `__low` also started at `Infinity`; both values only dropped when the MutationObserver fired. When the saves and reads land without React changing the DOM, `cards` stayed `Infinity`. The product was right; the test's starting value was wrong.

## Changed (tests only: `workers/view/browser-test/pins-react.test.mjs`)
The page keeps a `now()` that counts `[data-pin-tile]` and `[data-page-card]`. The initial `__low` and `arm(floor)` start from `now()` (tiles from `floor` when given). The observer still lowers the minimum on every mutation, so a tile or card that disappears for a frame is still caught. No assertion changed.

Phone case: left as is. Making it independent of the earlier test needs a loop that unpins what it finds, which is more than one line. After a clean run of the hold test it starts clean.

## Runs
- Whole `pins-react` file after `npm run build:app`: 7/7 passed. Repeated 10 times in a row: 10 × 7/7 passed.
- A run of the hold test alone with `-t` fails in `goTop` because the earlier tests publish the pages it needs. The file is the unit that runs alone.
- Check 2, observer sees no mutation (the `observe(...)` call commented out temporarily, then restored): 7/7 passed. Before the fix this was the failing case (`cards: Infinity`).
- Revert check: `workers/api/app/src/routes/pages.tsx` taken from 297181d (before T-0193), rebuilt, file run: 6 passed, 1 failed, the hold test ("keeps every tile…"). The file was then restored with `git checkout HEAD --`, the app rebuilt, and the tree is clean apart from the test change.
