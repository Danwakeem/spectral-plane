---
id: T-0258
title: "Find why the Account browser test failed on #313 and fix the cause"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: boundary
---

# T-0258: why `account.test.mjs` failed on #313, and the fix

## Objective

On pull request #313 (which changes no app code) the `browser-tests` job failed once in `workers/view/browser-test/account.test.mjs`:

- "removes a way but never the last one": after the page said "The way was removed.", `removeButtons().count()` was 2, expected 0 (line 221);
- the next test, "adds nothing when the browser is sent to the callback with a code for someone else's identity", then timed out waiting for "Continue with GitHub" (the earlier test never signed out).

The cause is not known. Sign-in ways are a boundary (sign-in and sessions), so the question that matters first: **is the way really removed when the page says so**, or can the page say "removed" while the identity still signs in? Then: is it the product (the page shows the notice before the list is read again, or shows a stale list) or the test (reads a count without waiting)? LES-047: a red test is a finding until its cause is shown; do not call it flaky.

## Scope

1. Reproduce on current main (CPU load, repeated runs, as T-0253 did). Capture what the page and the database hold at the failing moment: the stored identities, the buttons shown, the notice.
2. Name the cause with evidence.
3. Fix the cause where it is. If the product can show "The way was removed." with the removed way still listed (even briefly), fix the product so the notice and the list change together, without `useEffect` or a timer (FDN-027) if the page is React; if it is a server-rendered page, say how the two can differ. If only the test is at fault (an immediate `count()` where the page legitimately updates a moment later), change the test to wait for the state it asserts, weakening nothing: the same facts are still asserted.
4. Look for the same pattern (a notice followed by an immediate count or `isVisible`) in the other tests of `account.test.mjs` and fix those the same way; list, without fixing, any you see in other browser test files.

## Acceptance criteria

1. `result.md` states the cause, how it was reproduced (runs failed of runs made, before), and the same loop after the fix (0 failures of at least 30).
2. A check that the identity row is gone from the database at the moment the notice is shown (it already asserts the remaining GitHub identity; add the removed one's absence if missing).
3. `npm run check`, `npm run lint:react`, the workers project and the full browser suite pass. No assertion removed or loosened.

## Threat model

- **Sign-in ways.** If "removed" can be shown while the identity still works, a person believes a way is gone that is not. That would be a boundary finding: stop and report it with the reproduction before fixing anything else.

## Budget / stopping condition

Stop and report if it cannot be reproduced in 60 loaded runs (say what you tried and what the CI log shows), or on the boundary finding above.

Review rounds: 2
