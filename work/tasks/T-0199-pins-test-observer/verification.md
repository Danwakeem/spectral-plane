---
task: T-0199
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 4c15a8ee686a6edf77d292a6fddbedb697af7d9e
verdict: pass-with-notes
---

# T-0199 independent review

Reviewed `5adec52` on `t-0199-pins-test-observer`, rebased on `origin/main` = `faa91a4`. The diff touches only `workers/view/browser-test/pins-react.test.mjs` (+8/−4) and the task's own files.

## What I ran

- `ls -la node_modules/@spectral`: `api`, `core` and `view` all point into `.worktrees/T-0199`.
- `npm run build:app`: ok.
- The whole file, five times: `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/pins-react.test.mjs`. Result: **5 × 7/7 passed**.
- Revert check, once: `git checkout 297181d -- workers/api/app/src/routes/pages.tsx` (297181d is the parent of the T-0193 commit 57f17ca), `npm run build:app`, then the file. Result: **6 passed, 1 failed**. The failure was the hold test ("keeps every tile…", T-0193): `TimeoutError` waiting for tile "Alpha" at line 324, in part 2, after a folder is opened while the pin is still saving.
- Restore: `git checkout HEAD -- workers/api/app/src/routes/pages.tsx`, `npm run build:app` ok. `git status` was clean before this file was added.

## Cause

Confirmed. Before the fix, `arm(floor)` set `cards: Infinity`. The observer watches only `childList` mutations, and it is the only thing that lowers the value. In part 1, the held saves and list reads can land with no node added or removed under `body`, which is exactly what T-0193 wanted. When that happens no callback fires, `cards` stays `Infinity`, and you get the CI message `{ tiles: 3, cards: Infinity }`. `tiles` was right only because it started from `floor`. The product is not at fault.

## Criteria

1. **Fix is complete.** The record is set up in two places, the initial `__low` and `arm()`, and both now start from `__now()` (tiles from `floor` when one is given). `grep` finds no other `__low`, `__now` or `arm(` in the browser tests. `arm(3)` and `arm(1)` are the only callers. Met.
2. **No assertion is weaker.** Both `expect(await low()).toEqual({ tiles: 3, cards })` and the two `tiles` checks of 1 are unchanged. The observer callback does the same as before, with the count moved into `now()`. A tile or card that disappears for a frame still triggers a `childList` callback, which runs as a microtask before the next paint and lowers the minimum. Starting from the real count instead of `Infinity` can only make `low` equal or lower, so the assertion is stricter or the same. Arming when a card is missing now fails, where before it went unseen. Met.
3. **The test still fails with the pre-T-0193 `pages.tsx`.** Confirmed: 1 failure, in the hold test.
4. **No race in arming.** `arm` is one `page.evaluate` that is synchronous inside the page. Both `__now()` reads and the assignment run in one task, so no observer callback can run between them. The `cards` count taken earlier is used only as the expected value and does not arm anything. If a card count changed between that read and `arm`, the assertion would fail rather than hide the change. A blink in the gap between the pin clicks and `arm` is not recorded, but the old `arm` reset the record at that same point, so this gap is not new.
5. **Whole file passes after `build:app`.** 5/5 runs. Met.

## Blockers

None.

## Suggestions (non-blocking)

- With the old `pages.tsx`, the hold test fails in part 2 (tile "Alpha" gone after the folder opens, line 324). It does not fail at part 1's `low()` assertion. So this run does not show that the part-1 tiles/cards minimum catches a regression in the old product. `result.md` says only "the hold test fails". Saying where it fails would be more precise.
- Phone case: it is still coupled to the hold test finishing cleanly, as `result.md` says. A small follow-up could make it unpin whatever it finds first.

## Note from the executive

Main moved during this review (#248, T-0197, merged). The task's commits were replayed onto main without conflict. The reviewed commit `5adec52` is now `4c15a8ee686a6edf77d292a6fddbedb697af7d9e`; the trees differ only by what #248 brought to main, which does not touch this test file. Re-run on the replayed tree after `npm run build:app`: the whole `pins-react` file, 7 of 7 passed.
