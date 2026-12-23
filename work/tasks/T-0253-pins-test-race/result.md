# T-0253 result: pins made one after another could be stored in the wrong order

## Cause (a product bug, not a test race)

The app sent each pin's `POST /_api/pages/pin` as soon as it was clicked, so several could be on their way at once. `setMyPin` dates a pin with the time its request is handled (`ctx.now`, to the millisecond), and the Pinned strip is ordered by that date, newest first, with equal dates ordered by page id **ascending**, that is, oldest page first. So the stored order was the click order only if the writes arrived in click order and in different milliseconds.

The interleaving in the failing test: Alpha, Beta, Gamma are clicked; the test holds the three writes and lets them go together; Alpha is dated `t`, and Beta and Gamma are both dated `t+n`; the tie puts Beta before Gamma: **`Beta, Gamma, Alpha`**. While the pins are unsaved the strip shows the click order (`Gamma, Beta, Alpha`), and it changes to the stored order when the list is read back. Whether the test saw the old or the new order also depended on whether React had applied the last read when the test looked, so the same bad data could pass.

Evidence, from a temporary copy of the test that printed `page_pins` at the failing assertion, 4 busy loops on 4 cores, other test runs on the machine:

- 19 finished runs, **14 failed**, each with 2 failed tests as in CI. Every failing run stored two or more pins in the same millisecond.
- 9 of them were exactly CI's output, e.g. `Beta 41:28.408, Gamma 41:28.408, Alpha 41:28.393`.
- The others were the same fault with other pairs tied (`Gamma, Alpha, Beta`; `Alpha, Beta, Gamma`).

The CI log shows no dates. A later write arriving first would give the same output as the tie; it was not seen locally.

The phone test failed only because of the first failure: it stopped before unpinning, so Alpha had no "Pin Alpha" button.

## Could a person see it

Yes, but rarely. It needs two pins whose writes reach the server in the same millisecond or in the other order, so for a person clicking two buttons, a first write held up for longer than the time between the clicks (a poor connection). The strip would show the new order at first and then swap, and stay swapped after a reload. By the same reordering, a quick pin then unpin of one page could end pinned (reasoned from the code, not reproduced).

## Fix (`workers/api/app/src/routes/pages.tsx`)

1. Pin and unpin writes from the pin buttons and menus are sent one at a time, in click order (`inClickOrder`, a promise chain; no timer). A failed write does not stop the ones after it.
2. The strip's optimistic entries are dropped only all together, once the list agrees with every one. Dropping them one at a time would, with (1), give the first pin its server date while later ones still had their earlier click dates, so it would jump to the front until they were saved. Checked: with (1) alone the new test fails (`Alpha, Gamma, Beta`).

Cost: a waiting write is lost if the tab is closed or reloaded before it is sent (before, all were sent at once), and a write that never answers holds those behind it. The bulk Pin action is unchanged.

## Test (`pins-react.test.mjs`)

- Step 1 of the T-0193 test now lets go the **newest** held write first, which makes the old app fail every time, instead of all together. It keeps the cases of a save landing while a list read is on its way and of no tile or card blinking out, and adds: the first save read back while two are unsaved, **every** order the tiles were in (a `MutationObserver`) is `Gamma, Beta, Alpha`, and the stored order is the same. The old `held.length === 3` is gone: it asserted that the writes were sent together.
- The phone test deletes `page_pins` first, so it no longer depends on the test before it.

## Checks

- `pins-react` alone, under the same 4 busy loops: **30 of 30 runs passed** (before: 14 of 19 failed). The baseline was stopped at 19 to free the machine.
- New test against the old app build, two runs: failed both times (a second tile order seen; a wrong final order), the other 6 tests passed.
- Full browser suite: 41 files, 371 passed, 3 skipped (the same count as T-0250's run; none added or edited here).
- `npx vitest run --project workers`: 74 files, 1877 passed.
- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/work-check lint`: pass.
- Not run: the `view` and `smoke` projects and `scripts/*.test.sh` (nothing they cover changed).

No test was skipped or retried. `workers/api/README.md` says the writes go one at a time.
