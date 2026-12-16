# T-0147 result

## How it was reproduced
Plain CPU load did not show it. Busy loops on the 4-core machine (12 and 24 loops, pins file three times) passed; 40 loops only made an unrelated test time out. The failures came with a slow *server answer* and a slow *stylesheet*, which is what a slow runner changes. Two temporary copies of the test files (deleted again, not committed) added one delay each:
- `pins-react.test.mjs` copy: every `POST /_api/pages/pin` held 400 ms by a context route.
- `stay-signed-in.test.mjs` copy: `/app.css` of the waiting page held 1500 ms.

Run: `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/pins-repro.test.mjs workers/view/browser-test/stay-repro.test.mjs` on the unfixed tests: 15 failed, 6 passed, with the CI numbers: `x 8, y 50, 374 x ...` (phone, waiting bar), `185 > 1` (first nav link, twice), `expected 1 to be 0` (put the pin back), `expected 13 to be 10`, timeouts waiting for tiles. Real tests, unfixed, were green on this machine (21/21).

## Causes
**stay-signed-in, bar at phone size in light, and first nav link at wide size in dark with fonts blocked (2 failures).** `hold()` waited for `main.wait .sk-shell` to be visible and the tests then measured. The waiting page gets its styles from `<link rel="stylesheet" href="/app.css">` (app.ts). Playwright counts an element visible as soon as it exists with a box, so on a slow runner the test measured the document before `app.css` had arrived: the browser default body margin (8 px; bar at `x 8, y 50, 374 wide` = 390 - 2x8, a block of unstyled text) and an unstyled link 185 px from the app's. The same tests passed in the other variants only because the sheet arrived in time there. Not a product bug: a person never sees it, because a stylesheet link in the head blocks painting until it has loaded.

**pins-react, three failures in a row ("puts the pin back", "an archived page ... returns when restored", "works on a phone").** One leak. A pin or unpin shows at once in the app (optimistic, `chosen` in `routes/pages.tsx`) and its `POST /_api/pages/pin` goes after. The tests waited only for the optimistic UI (`count(section(), 0)`) and then navigated or opened another context. In "scrolls sideways ... many pages are pinned" ten unpin clicks are fired one after another; `count(section(), 0)` is true as soon as the UI has dropped them, long before the ten writes were answered, and the next test's `goTop()` (`page.goto`) cancelled the ones not yet sent (the browser holds at most six connections per host) or read the list before they landed. Pins of that test were then still on the account: "put the pin back" saw a section (`expected 1 to be 0`), "archived" looked for Beta's tile among other tiles, and the phone test, a new context on the same account, counted 5 tiles instead of 2 (2 + 3 left). Same pattern in the reproduction (`expected 13 to be 10`, `[Gamma, Alpha, Beta]`). Product: the optimistic design is intended; a person who reloads within the round trip of a click is the only one who could see it. No product change.

## Fix (tests only)
- `stay-signed-in.test.mjs`: `hold()` ends with `await p.waitForLoadState("load")` after the skeleton is seen, i.e. it waits for the state "the page and its stylesheet have loaded" before anything is measured.
- `pins-react.test.mjs`: a helper `settled(p, act)` waits (listeners set before the action) for the pin write's response and the list read that follows it. Every pin or unpin that a later step depends on goes through it (the "many" loop already waited for the read after pinning; now both ways, and the ten unpins one by one), in the phone test too. The 503 test is untouched (the write fails there on purpose).
No timeout changed, no retry, no assertion removed or weakened.

## Commands and results
- Reproduction before the fix: 15 failed, 6 passed (above).
- After the fix, the same two reproduction copies plus the two real files, 4 files at once, under 24 busy loops, 10 repeats (`/tmp/spectral-plane/T-0147/rep-summary.log`): runs 1 to 9: 42/42 passed. Run 10: the two real files passed; in the pins reproduction copy (400 ms on every write, 4 files, 24 loops, a 274 s run) the first test hit vitest's 30 s test timeout and the rest followed from it (cascade). So the real files passed 10 of 10 repeats, and the harder reproduction copies 9 of 10. Not hidden: that heavier setup can still time out.
- Fixed tests alone, injected delays only: 21/21.
- `npm run lint:react` clean; `npm run check` clean; `npm run test:browser`: 35 files, 402 passed, 3 skipped (skipped before this change); `scripts/work-check lint`: ok.

## Suggestions (not done)
- The optimistic pin has no "write pending" state; a reload within the round trip of a click can lose it. Not worth a change at this stage.

## After review: the product claim, corrected (executive)
The review confirmed both causes and the fixes (base tests with the two delays: 15 failed, 6 passed, with the CI numbers; fixed tests with the same delays: 21 of 21). It corrected "no product bug" for pins:
- A pin write is lost only when the tab is reloaded or closed before the browser has sent the request. Moving to another screen inside the app does not cancel it.
- There is one glitch a person on a slow connection can see, which this task does not fix: pin or unpin a page and at once open a folder or run a search. The Pages screen is rebuilt for the new place and forgets the change it was showing ahead of the save, so the Pinned strip shows the old pins until the save is answered. Nothing is lost and it corrects itself. Follow-up: keep the pending pins above the part of the screen that is rebuilt (`workers/api/app/src/routes/pages.tsx`, `Screen` and its `chosen` map).
- The test helper `settled` waits for the save before the test opens the folder at `pins-react.test.mjs:233`, which is the moment that would show this glitch. That is right for keeping tests apart, and the follow-up task should add a test that opens the folder without waiting.
