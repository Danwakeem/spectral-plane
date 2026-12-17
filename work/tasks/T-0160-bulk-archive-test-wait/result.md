---
task: T-0160
author: executive
---

## Summary
One line in `workers/view/browser-test/bulk-react.test.mjs`: after a bulk archive, the test now polls the archived page's link for 404 (up to 8 s) instead of reading it once. The file's phone-layout test already did this for the same step.

## Why the single read could run too early
- The product is not at fault as read: `runBulk` in `workers/api/app/src/routes/pages.tsx` awaits each archive call, then reloads the list, and only then do the cards leave it. The viewer has no cache.
- The test's "the cards are gone" wait can pass before that: `card()` finds a card by its heading's role, and while the confirmation dialog is open the rest of the page is hidden from role queries, so the count is 0 from the moment the dialog opens until it has closed. The status read could then run while the archive calls were still going. On a fast runner the calls win; on #210's runner they did not.
- Not proven by reproducing the failure: the reasoning above is from reading the code. If this test fails again at the same line with the poll in place, the link is still 200 after 8 s and the product should be looked at as a take-down defect.

## Acceptance criteria
1. `expect.poll(...).toBe(404)` with `timeout: 8_000` fails when the link stays 200.
2. `npx vitest run --config vitest.browser.config.ts bulk-react`: 1 file, 6 tests passed (13.3 s).
3. `scripts/work-check lint`: see below.

## Limitations / proposals
- The same "cards gone" wait before a status read is not used elsewhere in the browser tests: the other single status reads follow a poll of the pages' own state or a visible card.
- A cloud session cannot re-run a failed GitHub Actions job (403), so a red pull request from an unrelated test waits for the founder. Proposal: none needed if such tests are fixed as they appear.
