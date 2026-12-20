---
task: T-0183
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 2e813bb8d675ce2d8a171b20dd96e22ee3457a4b
verdict: pass-with-notes
---

# T-0183 verification

One round. I read the contract, `result.md`, the test diff (`git show 2e813bb -- workers/view/browser-test/bulk-react.test.mjs`), `runBulk` and the notice in `workers/api/app/src/routes/pages.tsx`, and `BulkBar`. No product code or test changed by me; this file is the only one I wrote. No blocking finding.

## Findings

1. **Cause: plausible.** `runBulk` awaits `revalidator.revalidate()`, then calls `setWorking(false)`, `setSelected(...)` and `say(...)` in one synchronous continuation. The router's commit of the new list and that continuation are separate updates, so nothing guarantees they land in one render: the cards can show the new state while `working` is still true and the old ticks are still held. A test that then ticks Alpha and Beta sees a bar with disabled buttons, and the clearing unmounts the bar (`ticked.length > 0`), which matches "Archive… disabled, then element detached" at line 208.
   A second contributor, also covered by this change: in the pin, unpin and archive steps the action is clicked inside a Radix menu or alert dialog, which are modal and mark the rest of the page `aria-hidden` until they finish closing. `count(bar(), 0)` uses `getByRole`, so it can pass while the menu is closing, before the ticks are cleared. The test's `count(bar(), 0)` therefore did not prove that the action had finished. Waiting for the notice does not depend on this, so the change addresses both.
2. **Order: correct.** `say` sets `own` and `showing` in the same batch as `setWorking(false)` and the clearing (React 19 batches updates after an `await`). Only one notice is shown at a time (`shownWords`, `role="status"` on success). So when the notice appears, the ticks are already cleared and the bar is free. **No stale match:** every awaited text differs from the notice that came just before it, and none is a substring of another ("3 pages made private.", "1 page made private.", "2 pages pinned.", "2 pages unpinned.", "2 pages archived.", "2 pages restored."). "2 pages pinned." is not contained in "2 pages unpinned.".
3. **No test weakened, deleted or skipped. No timer added.** The change adds only waits. `finished` uses Playwright's `waitFor`, which waits for an event, not a time.
4. **Runs:** `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/bulk-react.test.mjs` ran three times: 6/6, 6/6 and 6/6 passed. `app-dist` was already present, so I did not build it. As in `result.md`, the flake did not reproduce here, so whether the CI failure is gone is still an inference.
5. **Note (suggestion, not blocking): one spot is missing.** The phone test, "on a phone the bar is one row…", makes Alpha and Beta public through the menu and alert dialog. It then calls `await tick("Alpha", "Beta")` after only `count(bar(), 0)` and the card and link polls. That is the same pattern with the same race. It needs `await finished("2 pages made public.")` before that tick. The contract's scope says "after each bulk action that is followed by more ticking", so this is a one-line follow-up. `result.md`'s list of places is accurate as written.
6. **Product opinion (out of scope):** a person is unlikely to hit this. They would have to tick within the moment between the list changing and the bar clearing, and at worst they would lose those ticks and re-tick. It is not worth a product change at this stage.
