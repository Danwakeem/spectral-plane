---
task: T-0183
author: executive
---

## Summary
The bulk actions browser test now waits for each action's notice before it ticks pages again. Test only.

## What changed
- `workers/view/browser-test/bulk-react.test.mjs`: a helper `finished(words)` that waits for the `role="status"` notice, used after make private (3 pages), make private (1 page, with a folder), pin, unpin, archive and restore.

## Checks run
- `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/bulk-react.test.mjs`: 6 of 6 passed, six times in a row with the change (and six times before it: the failure did not reproduce here).

## Not checked
- The cause is read from the code and the CI log (button disabled, then detached). It was not reproduced, so that this change removes the CI failure is an inference until CI has run it many times.
- The whole browser suite was not run locally; CI runs it.
