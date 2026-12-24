# T-0258 result: the Account page said "removed" before it had read the list again

## Cause: the product

The way **is** removed when the page says so. The words were drawn too early for the list under them.

`routes/account.tsx` showed `fetcher.data` as soon as the action answered. React Router then has the fetcher in
`loading`: it reads `GET /_api/account` again, and until that answers the screen still holds the old list. So the page
showed "The way was removed." above a list that still had the removed way, with both Remove buttons (disabled). The test
counted the buttons right after the words, which is legitimate to expect and failed when the read was slower than the
count. It then never signed out, so the next test found no "Continue with GitHub".

No boundary finding: at that moment the identity row is already gone (`removeWay` commits before it answers).

## Evidence

State captured with `GET /_api/account` held back, before the fix:

- page: "The way was removed. …"; rows `GitHub` and `Google`, both with a disabled Remove button;
- database: one identity, `github/56100`. No Google row;
- "Continue with Google" with the removed identity, in another browser, did not open this account: it made a new empty
  one (another account ID), as any unknown identity does.

## Reproduction, before the fix

| How | Failed / made |
| --- | --- |
| `account.test.mjs` with 12 busy loops on 4 cores (plus logging on a failed count) | 0 / 40 |
| The same with 32 busy loops | 0 / 20 |
| The old test unchanged except a 1 s delay on `GET /_api/account` before the removal | 5 / 5 |

**CPU load alone did not reproduce it** in 60 runs. The delayed read did, with both of CI's errors word for word
(`expected 2 to be +0` in "removes a way…", then the timeout on "Continue with GitHub" in the next test).

## Fix

- `routes/account.tsx`: no outcome words while the fetcher is `loading`, so the words and the new list are drawn in the
  same render. No effect, no timer. This covers every change on the screen (name, picture, matching, new pages, dismiss),
  which had the same gap. The words of the change before can blink out for the length of the read.
- `account.test.mjs`, "removes a way but never the last one": holds the account read, and asserts that the Google row is
  gone from the database while the words are **not** yet shown; then releases it and asserts the words, no Remove button
  and no Google row. Every earlier assertion is still there. Against the old bundle it fails
  (`expected 1 to be +0`: the words were shown early). It adds no noticeable time.

## Same pattern elsewhere

- In `account.test.mjs`: only one other notice followed by an immediate count (`said("Google was added")`). It follows a
  full page load, where the words and the list come from one loader, so it is left as it is.
- Other browser test files: a text search for a wait on a message followed by an immediate check found nothing with
  this cause. (`sdk.test.mjs` line 104 checks right after a wait, on a tab switch that is one synchronous step;
  `chat-preview.test.mjs` 413 and `save-comment.test.mjs` 323 likewise check state set with the message.) The search
  matches common wait forms only.
- **Product, not fixed (outside this task):** `routes/access.tsx` shows `fetcher.data` the same way, so "The key was
  revoked." or "The agent was revoked." can show a moment before the row says so. The revoke has happened by then, so it
  is the same display gap, not a key that still works. `routes/pages.tsx` also draws `fetcher.data` without looking at
  the fetcher's state; it was not tried.

## Checks

| Check | Result |
| --- | --- |
| `account.test.mjs`, 12 busy loops, after the fix | 0 failed / 32 |
| The old test with the 1 s delay, after the fix | 0 failed / 5 |
| `npm run check` | pass |
| `npm run lint:react` | pass |
| `npx vitest run --project workers` | 76 files, 1883 tests passed |
| Full browser suite | 41 files, 374 passed, 3 skipped (already skipped before this change) |
| `scripts/work-check lint` | pass |

The scratch test copies used for the runs were removed and are not committed.
