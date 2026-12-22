---
task: T-0231
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 360a9742f37598515f473a1a7f7af93180ff8d9f
verdict: pass
---
# T-0231 verification

The sections before "Round 2" are about 3bfb86d. Where they speak of deleted rows or a batch, Round 2 replaces them.

No blocking finding.

## What I checked
1. **Only a replace.** `replace` comes from `mayAllowAgent`: live grants listed under the session's account, with exactly the approved `client_id`. The SQL binds the account, `kind = 'agent'` and those grant ids, in the insert and in the delete. A first Allow has an empty list, so the store is not called. A different client, another account and an agent revoked on Access get nothing (worker's test).
2. **`grantIdOfCode`.** The library sets `code` with `searchParams.set`, which replaces every `code` already in the redirect address; `state` is set the same way and is encoded. A crafted redirect address (two forged `code` values, and one inside another value) and a crafted `state` did not steer the id (scratch test). Missing codes, 1, 2 or 4 parts, and another account in part one all give no id. The core also requires a well-formed grant id that is not in `replace`. All fail closed. The code is not logged or stored anywhere new; only the grant id reaches D1, as it did in T-0229.
3. **The undocumented format is acceptable.** In the installed 1.4.2, `completeAuthorization` answers only `{ redirectTo }`, and there is no option or callback that gives the id at Allow time. The documented way is `listUserGrants` afterwards, but it is a KV list, may lag, and would need a guess at which grant is new. The token endpoint of the library splits the code the same way. A changed format loses the default, never the Allow, and fails 4 of the worker's tests.
4. **No new rights.** Only the row is copied. A publish through a carried default to a space the person left is refused as unusable. A held session gets 403 before `approveConsent`, `mayAllowAgent` and any grant, so it carries nothing.
5. **Failure order.** One D1 batch, all or nothing. The capability catches store errors, so the Allow stands. The only id it can write to is the new grant's.
6. **The worker's limits.** An unused grant past 10 minutes, and two Allows at once, are notes: the default is lost, never misplaced. A failed library revoke is a note too, see S-1.
7. **Tests and README.** No existing assertion was changed. README matches, except the wording in S-3.

## What I ran
- `npm run check`: passed. `scripts/deploy-guard`: ok (2 wrangler configs).
- `npx vitest run --project workers`: 67 files, 1703 passed.
- `npx vitest run --project smoke`, alone: 1 file, 55 passed.
- In a scratch copy, `allow.test.ts` with 3 probes of mine: 33 passed (30 of the branch, 3 mine).
- Mutations in the scratch copy, counting the worker's own tests that failed: no carry call 4; another code format 4; oldest `set_at` 1; no `client_id` filter 1; the SQL not bound to the account **0** (2 of my probes failed). See S-2.

## Suggestions (none blocks)
- **S-1. A replaced grant that still answers now publishes to the person's own pages.** Its row is deleted, as the contract asks. If the library's revoke fails, or for the short time KV may still serve the old token, a publish with no `space` by the old connection goes to the person's own pages, which are public by default, where before it went to the restricted space. The answer says `space: null`. It is narrow, and it is the person's own agent, but it is the one way this change can make a page more visible than before. Worth recording.
- **S-2. Add a test for the account binding in the SQL.** Call the capability with account B and a grant id that holds a row of account A, and expect the row to stay. Today no test fails if the binding is removed. It is defence in depth, since `replace` only holds the account's own grants.
- **S-3. README, "a row left behind (a grant replaced by a new Allow of the same client, ...)".** This now happens only when the carry fails, or when the grant had already expired. Say so.
- **S-4. Expired grants.** A grant ends after 30 days unused. Connecting again after that replaces nothing, so the default is silently lost (my probe confirms it for a grant that is gone). The contract covers only a replace, so this is correct, but a person may well call it a reconnect. The founder should know, and decide if it matters.

## Not verified
- Production, a real MCP client's reconnect, and real KV delays. S-1's KV window is reasoned, not measured.
- Two simultaneous Allows were reasoned, not run.
- `npm run test:browser` was not run.

## Round 2
Reviewed `8db15ae..360a974`. Verdict: pass. No blocking finding.

**What changed.** The carry copies the default to the new grant and leaves the replaced rows. The contract says so (Scope 1, Scope 7, "Stale rows"). `grantIdOfCode`, the capability and the Allow path are unchanged.

**What I checked**
- **The statement.** One `INSERT OR REPLACE ... SELECT`, with no delete. It is bound to the account, `kind = 'agent'` and the replaced ids, and takes the newest `set_at`. It writes only the row (account, agent, new grant). My probe had an agent row not named, a key row with the same id and another account's row, each with a later `set_at`: none was picked or changed. `OR REPLACE` can touch only the new grant's own row, which cannot exist yet in normal use.
- **S-1 is closed.** A replaced grant that still answers keeps its row, so it publishes where it did before this task.
- **S-2 is closed.** The new test fails when the account binding is made vacuous.
- **S-3 is closed.** README matches the code. **S-4** is noted in the result, for the founder to know.
- **Changed assertions.** Only in this task's own tests, and each follows from keeping the rows. The failing-carry trigger is now on the insert, as there is no delete.

**What I ran**
- `npm run check`: passed. `scripts/deploy-guard`: ok (2 wrangler configs).
- `npx vitest run --project workers`: 67 files, 1704 passed.
- `npx vitest run --project smoke`, alone: 1 file, 55 passed.
- In the scratch copy, `allow.test.ts` with 2 new probes: 33 passed (31 of the branch, 2 mine).
- Mutations, counting the worker's own tests that failed: no account binding 1; oldest `set_at` 1; no filter on the replaced ids **0** (both my probes failed). See S-7.

**Suggestions (none blocks)**
- **S-5. Rows now add up, one for each reconnect of an agent with a default.** `listDefaultSpaces` reads 100 rows with no order. An account past 100 rows could see "Personal" on Access for an agent or key that does have a default. Publishing is not affected: it reads its one row. This takes about 100 reconnects, so it is far off, but the copy makes it nearer. Later, read only the rows of live credentials.
- **S-6. A cleared default can come back in one rare case.** If an older grant is still live because the library's revoke failed, and the person cleared the default on the newer grant, the next Allow takes the older grant's row (shown by my probe). KV delay could do the same for a short time. It is the same person, client and a space they chose before, the role is still checked, and the answer names the space. Without a failed revoke, a cleared default stays cleared (also in the probe).
- **S-7. No test fails if the filter on the replaced ids is removed from the SQL.** One more row in the S-2 test, an agent of the same account that is not in `replace`, would cover it.

**Not verified.** As in round 1: production, a real client's reconnect, real KV delays, two simultaneous Allows, and `npm run test:browser`.
