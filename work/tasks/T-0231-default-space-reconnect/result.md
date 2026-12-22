# T-0231 result

## The grant id at Allow time
`completeAuthorization` answers only `redirectTo`. Its `code` is `userId:grantId:secret` (library 1.4.2), so the new grant's id is known at Allow time with no change to the library's storage, and the stopping condition did not apply. **This format is not a documented API** (the one exception to the rule in `oauth.ts`'s header, now said there). `grantIdOfCode` checks three parts and that the first is the session's account; anything else gives no id and nothing is carried, and `test/allow.test.ts` fails if an upgrade changes the format. The documented alternative, `listUserGrants` after the Allow, was not used: it is a KV list, which may not show a grant written a moment ago.

## What changed
- `packages/core/src/capabilities.ts`: `carryAgentDefaultSpace({accountId, agentId, replace})` (exported in `index.ts`). Validates the ids, calls the store, answers `unavailable` instead of throwing.
- `packages/core/src/store.ts`, `workers/api/src/store.ts`: `carryAgentDefaultSpace(account, from, to)`: one D1 batch of an insert (newest `set_at` among `from`, `set_at` kept) and a delete of the rows of `from`, both bound to the account and `kind = 'agent'`. No migration.
- `workers/api/src/oauth.ts`: `grantIdOfCode`. `workers/api/src/app.ts`: the call in the Allow path.
- `workers/api/README.md`: the Allow page's `POST` and the default-space rules. `look.ts` unchanged.
- `listDefaultSpaces` (`LIMIT 100`, no order) left as is: the carry does not need it.

## How the carry works, and failure order
1. A held session is refused (403) before anything.
2. `mayAllowAgent` answers `replace`: the account's live grants of this `client_id`.
3. `completeAuthorization` writes the new grant and revokes the earlier ones (library). A failure here is as before; nothing of ours has been written.
4. The new grant's id is read from the code; `carryAgentDefaultSpace` runs the batch. The client does not have its code yet, so no call can happen between the grant and its default.
5. If step 4 fails (bad id, D1 error), the Allow still succeeds, the new grant has no default, and the replaced rows stay, keyed to revoked grants and never read. The batch is all or nothing, and it can only write to the new grant's id.

**Allow made but the grant never used:** the earlier grants are already revoked (existing behaviour) and the default is on the new grant. An Allow again within the grant's 10 minutes replaces it and carries the default on (tested with the unused grant still live). After 10 minutes the unused grant is gone, so the next Allow replaces nothing and **starts with no default**; the orphaned row is never read. The person sets it again.

## Threat model: a held session
A held session's Allow is refused (403, "Nothing was allowed") before any grant is made, so it carries nothing and cannot use this to point an agent anywhere. Existing test: `ask-before-joining.test.ts` "S5: a held session cannot make a key or allow an agent". The carry also never sets a new space: it only moves the row the person (or the agent they told) had set.

## Tests
`workers/api/test/allow.test.ts`: 6 new tests through the real `POST /authorize` (kept default and publish, old row gone and a key's row untouched; unused grant; newest of several; different client, other account and revoked client get none; space left refuses with `DEFAULT_UNUSABLE`; failing carry leaves the Allow working and nothing moved). No existing test or assertion changed.

Shown to fail by mutating the code, running `allow.test`, and restoring:

| Mutation | New tests that failed |
| --- | --- |
| No call in the Allow path | 4 (kept, unused, several, left) |
| Carry from every grant of the account | 5, including "different client ... none" |
| Oldest `set_at` | several |
| Replaced rows not deleted | 5 |
| Two statements instead of one batch | failing carry |
| No `catch` in the capability | failing carry |

The "other account" part of the negative test is not broken by any mutation alone: `replace` only holds the session account's grants and the SQL is bound to the account.

## Commands
- `npm run check`: passed (`app-dist` built first).
- `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 67 files, 1703 passed.
- `npx vitest run --project smoke` (alone): 55 passed.

## Not verified / limits
- Nothing was run against production or with a real MCP client's reconnect.
- If the library's revoke of an old grant fails (it ignores errors), that grant stays alive but has lost its default, so its publishes would go to the person's own pages.
- Two Allows of one client at the same moment: the default ends on one of the new grants; the other has none.
- `npm run test:browser` not run (no app or browser change).
