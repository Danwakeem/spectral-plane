---
task: T-0080
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 21ef5d36b879e2d03e82943ea4c3fccc054984f6
verdict: pass-with-notes
---

## Criteria

Reviewed at `21ef5d36b879e2d03e82943ea4c3fccc054984f6` (`git rev-parse HEAD`), diff `git diff origin/main...HEAD` (24 files). Runs, in the worktree:

- `npx tsc --noEmit -p .` → exit 0, no output.
- `npx vitest run --project workers` → `Test Files 25 passed (25)`, `Tests 764 passed (764)`.
- `npx vitest run --project smoke` → `Test Files 1 passed (1)`, `Tests 90 passed (90)`.
- `npm run test:browser` → `Test Files 13 passed (13)`, `Tests 109 passed (109)` (first run; no port clash).

1. **Old accounts, no second account; nothing weakened → pass.** `sign-in.test.ts` "an account the old code made before the new code was deployed" covers the gap account (github_id, no identity, a key): same account id, one identity, key kept. A pre-migration account is covered by the back-fill in `0010_identities.sql:27-29`; I ran that statement verbatim in a throwaway test against an account with `github_id 6001` and one made by key: one row `('github','6001','bf-1')`, `typeof(subject) = text`, nothing for the key-made account. `my-pages.test.ts:51` also exercises the at-sign-in back-fill (an account made by key, then given a github_id). Test diffs reviewed: every change in the existing tests is a rename (`signInWithGithub` → `signIn`), the extra `DELETE FROM identities` in a `beforeEach`, an identity row added to the "hostile" fixture (now required to be found), the scope assertions changed from "no scope" to exactly `user:email`, and the allowed outbound URL list extended by `/user/emails`. The smoke-test case "a sign-in with a scope" became three failing cases (another scope, no scope, an extra scope). No assertion was weakened.
2. **Hash, overwrite, clear, no address → pass.** `sign-in.test.ts` "stores only the keyed hash…" compares to an independent HMAC of the lower-cased address, overwrites on change, clears on unverified and on none, and dumps `identities`, `accounts`, `sessions` for the address. The browser test checks the stored hash with Node's `createHmac` and searches the logs for the address, its domain and the key. Code: `capabilities.ts` `normalizedAddress` / `emailHash`; `store.ts` UPDATE always sets `email_hash` (null clears).
3. **Degrading → pass.** Tests cover no scope (404), 403, 500, >64 KB (2000 entries), a 302, a thrown fetch, unverified, not primary, non-ASCII, full-width letters, over 254, two `@`, no `@`, two primaries, wrong field types, not a list, and `EMAIL_MATCH_KEY` unset and empty; each returns 200 with a session cookie and a null hash. `ask` keeps `redirect: "manual"`, the 64 KB cap and an 8 s timeout (`github.ts:73-79`); every entry's three fields are type-checked (`github.ts` `verifiedPrimaryAddress`).
4. **Identity row deleted by hand → pass.** Stated design: the next GitHub sign-in re-creates the row for the account that has that github_id. Test "with an identity row deleted by hand…" confirms: the existing session finds nothing until then; after sign-in, the same account, and the other account is untouched. The `INSERT OR IGNORE … SELECT … WHERE github_id = ?3 AND ?4 = 'github'` inserts subject `?1` for the account whose github_id is `Number(?1)`, so it can attach only to the account that already holds that number (but see suggestion 1 for a core-only edge).
5. **After merge → not verifiable here** (executive and founder). Preconditions hold: the migration is add-only, sign-in works without the secret (tested), and the smoke step expects `scope=user%3Aemail` exactly.

## Adversarial checks

Throwaway test `workers/api/test/zz-review-throwaway.test.ts` (removed; tree clean afterwards):

- **Rollback.** Ran origin/main's `signIn` and `findSession` SQL verbatim against the migrated database. An account made by the new code (github 5001) is found by the old code: the same account id, no new account, and the old `findSession` finds its session. An account made by the old code (github 5002, id `old-5002`) is then signed in by the new code: the same `old-5002`, exactly one account with that github_id. No code deletes accounts, so the new foreign key from `identities` cannot break the old code.
- **House.** HOUSE_GITHUB_ID `7001`: `house` is true for the account holding (`github`,`7001`) and false for another; `"07001"`, `"7001 "`, `""`, `"abc"` and unset give false. This is the same rule as origin/main's `Number(houseId) === githubId` with the same regex.
- **Suspension.** A suspended account's existing session is refused by `readSession`, and a new `signIn` is refused (`unauthorized`); the existing test at `sign-in.test.ts:493` passes too.
- **Subject type confusion.** The identity subject is always stored as text (`typeof = text`). `github_id` is an INTEGER column; the comparison against a bound JS number is numeric. A non-github provider binds `legacy = null`, and the `?4 = 'github'` guard makes the back-fill and the github_login update no-ops. A subject with a leading zero is refused by `^[1-9]`.
- **Core-only precision edge (found).** `signIn({provider:"github", subject:"9007199254740993", name:"intruder"})` with an account holding `github_id 9007199254740992` signed into that account (`"accountId":"big"`) and attached identity `9007199254740993` to it, because `Number(subject)` rounds above 2^53 (`store.ts:276`, `capabilities.ts:1064` accepts 16 digits). The only caller is `github.ts:141`, which refuses any id that is not `Number.isSafeInteger`. GitHub ids are far below 2^53, so a real sign-in cannot reach this. It is a suggestion, not a block.
- **Old-code session in the gap.** A session the old code created for a gap account (no identity) is not found by the new code (`findSession` returned null; `store.ts:326`). The person sees themselves signed out once, then signs in, and the back-fill restores the same account. No wrong account is opened.
- **Session shape consumers.** Every `readSession`/`readFormSession`/`personOf` call site in `app.ts` (`sessionOf`, `makeKey`, `decide`, `changePage` via `personContext`) uses only `accountId`, `name`, `csrf`, or `house` through `personOf`. No code outside `findSession` reads `github_id` or `github_login` to authorize (grep). Agent grants are keyed by `accountId`, which did not change. The Allow-page, keys, agents and my-pages tests pass unchanged except for the rename.

## Alignment

The work meets the objective and stays in scope. It follows AP-009: the core `signIn` is the only place that validates and decides which account a sign-in opens, and `store.signIn` finds an account only by (provider, subject), plus the github_id back-fill for the same number. It follows AP-003: one provider table, with routes made from it, and no GitHub name left in the app's sign-in routes or the core capability. It follows AP-017: the tests are end to end through a fake GitHub in workerd and in the browser, and the smoke step was updated with failing cases. The README documents identities, the secret, the command that sets it, and the key-rotation consequence. The change does not touch `infra/`; the author proposes the `infra/MANUAL.md` line to the executive, which is right given "Out: infra/".

## Blocking issues

None.

## Suggestions

1. The core accepts a 16-digit GitHub subject above 2^53, and `Number(subject)` in `store.ts:276` then rounds it to a different account's github_id, so the back-fill could open that account. A real sign-in cannot reach this, because the adapter checks `isSafeInteger`. Still, AP-009 makes the core the validator: also require `Number.isSafeInteger(Number(subject))` (or `String(Number(subject)) === subject`) at `capabilities.ts:1064`.
2. `workers/api/README.md:117` says a gap account has no session ("there is none before"). The old code can make one in the gap, and the new code does not find it, so that person is signed out once. Reword the line. Optionally, have `findSession` accept such a session; this is not needed at this stage.
3. Executive: add `EMAIL_MATCH_KEY` and its command to `infra/MANUAL.md` next to `GITHUB_CLIENT_SECRET` (the author's proposal).
4. `findSession` takes the name from the account's oldest identity. When task 2 adds Google, decide whether "Signed in as" should show the identity used for this sign-in.
