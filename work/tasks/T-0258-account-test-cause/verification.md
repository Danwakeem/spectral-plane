---
task: T-0258
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: e6df7738f8dbb2133f591fdc11a32096fed70d74
verdict: pass
---
# T-0258 verification

## Blocking findings

None.

## The boundary question

**When the old page said "The way was removed.", the way was removed.** I held the account read back on the old app code and looked at that moment:

- The page showed the words, with `GitHub` and `Google` still listed. Both Remove buttons were drawn and both were disabled.
- The database held one identity for the account, `github/56100`. The Google row was gone.
- "Continue with Google" with the removed identity, in a separate browser, did not open the account. It made a new account with another ID.
- A direct request to remove the remaining GitHub way, sent at that moment with a valid session and form token, answered `{"outcome":"last"}` and changed nothing.

**The page does not say "removed" when the server refused.** The words need the outcome `removed`, which the store gives only when its `DELETE` changed one row. That statement itself requires a second identity. From a stale second tab, with an enabled Remove button on the last way, the page said "Nothing was removed: that is the only way you can sign in." and the row stayed. The result was the same on old and new code.

## Is this the cause of the CI failure?

Yes.

- **No delay is needed for the gap to exist.** With no added delay and no load, I recorded page changes over 12 removals on the old code. In 12 of 12 the words appeared while two Remove buttons were still drawn, for 13 to 27 ms. The old test read the count inside that window or just after it, so a slightly slower read on a busy runner is enough. On the new code the words and the new list arrived together in 12 of 12.
- **The delayed read gives CI's errors.** The old test with a 1 s delay on `GET /_api/account` failed 3 of 3 on the old code, with `expected 2 to be +0`, then the timeout on "Continue with GitHub". It passed 3 of 3 on the new code.
- **The log supports no other explanation I could find.** It shows these two failures in this file, at lines 221 and 229. Line 220 had already seen the words, so the server had answered `removed`. The second failure follows from the first, which never signed out.

What is not shown is the CI run itself: its log does not record when the read was answered.

## The fix

Correct. React Router puts the fetcher in `loading` with the answer, then sets it to idle in the same update as the new list. There is no effect and no timer.

- Tried on the new code: a way removed, the last way refused, a name saved, a name refused. Each message showed after the read. The other actions use the same line; I read them and did not try each one.
- No failure message stays hidden: the fetcher always leaves `loading`. If the read itself fails, the whole screen becomes "Something went wrong", with old and new code alike.
- An earlier message disappearing during the read is acceptable: it lasts milliseconds and concerns an earlier change.
- Screen readers: the message had `role="status"` or `role="alert"` before and still does. It was added to the page together with its words before, and still is. Not tried with a screen reader.

## The test

Sound. The diff only adds lines, and it has no timer. It holds the read, asserts that the Google row is gone and the words are not shown, then releases the read and makes every earlier assertion. Against the old app code it failed 5 of 5, at the new assertion (`expected 1 to be +0`, line 235).

## The same pattern elsewhere

All display only, read in the code and not tried in a browser. None needs fixing now.

- `routes/access.tsx`: the words come after the server answered the revoke. The row can say "In use" for a moment, with its button disabled. Worth a small follow-up, because it speaks about keys.
- `routes/pages.tsx`: the same gap after archive, restore and visibility changes. Same follow-up.
- `routes/page-comments.tsx` also shows `fetcher.data` without looking at the state. `result.md` does not list it; include it in the follow-up.

## Suggestions

1. Do the follow-up above in one change, perhaps with one shared helper.
2. A message area that is always present, with only its words changing, is announced more reliably by screen readers. This was so before the change too.

## Checks run

| Check | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | pass |
| `npx vitest run --project workers` | 76 files, 1883 passed |
| `account.test.mjs`, 10 times in a row, no added load | 0 failed / 10 |
| Full browser suite, once | 41 files, 374 passed, 3 skipped |

Not checked: the worker's runs under CPU load were not repeated, and nothing was run against production. The probes ran in scratch copies outside the worktree.

Re-confirmed after the rebase onto `origin/main` 466f8d9 (#313): `git range-diff` shows every commit unchanged, the work commit 9320e4b is now e6df773, and `npm run build:app`, `npm run check` and `account.test.mjs` (once, 5 passed) pass there. The other runs above were made before the rebase and not repeated.
