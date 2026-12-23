---
id: T-0253
title: "Find why pins-react failed on main and fix the cause"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0253: find why `pins-react` failed on main and fix the cause

## Objective

The `browser-tests` job of the `work-check` run on `main` for #306 (run 51436963365, commit d9f3c89) failed in `workers/view/browser-test/pins-react.test.mjs`, in two tests:

- "keeps every tile and every new pin on screen while pins are still being saved, also when a folder is opened meanwhile (T-0193)": `expected [ 'Beta', 'Gamma', 'Alpha' ] to deeply equal [ 'Gamma', 'Beta', 'Alpha' ]`.
- "works on a phone: the strip, the always-visible pin button and targets of at least 40 px": timeout waiting for the button "Pin Alpha" on Alpha's card (probably a consequence of the first: Alpha was left pinned).

The same code passed the same job on the pull request and on the next pull request's run, and #306 does not touch pins. So this is either a race in the test or a real ordering bug in the product that shows only sometimes. "Flake" is not a cause: find which.

## Scope

1. Read the job's log (`gh api repos/Danwakeem/spectral-plane/actions/runs/51436963365/jobs`, then the job's `/logs`; REST only) and the test, the pins code in the React app and the capability that stores pin order.
2. Reproduce locally: run the file repeatedly, alone and with the whole suite, under CPU pressure if needed; say how many runs and how many failures.
3. Decide from evidence: (a) the product can show or store pins in the wrong order when pins are saved quickly one after another (a real bug a person can hit by pinning two pages fast): fix the product, with a workers or browser test that fails before and passes after; or (b) the test asserts an order before the thing that fixes the order has happened: fix the test to wait for the event that says it happened (never a timer, never a retry loop that hides the race, never loosening the assertion to accept either order unless either order is truly correct by the product's rule, which you must then state).
4. Make the second test independent of the first one's leftovers if that is why it failed.

Out of scope: any other test; skipping, quarantining or marking retries on these tests.

## Acceptance criteria

1. `result.md` names the cause with the evidence (the interleaving that produces `Beta, Gamma, Alpha`), and says whether a person could ever see it.
2. The fix addresses that cause. The file passes 30 times in a row locally, alone, and the full browser suite passes.
3. `npm run check`, `npm run lint:react` pass; if product code changed, the workers project passes.
4. No test is skipped, retried or weakened.

## Budget / stopping condition

If it cannot be reproduced in 100 local runs and the log does not settle the cause, stop and report what the log shows and the most likely interleaving, with no change.

Review rounds: 1
