---
task: T-0171
author: worker
---

## Summary
Two review follow-ups. The shared list now starts from the caller's `page_grants` rows (index `page_grants_grantee`), and an edit against an old base version answers `conflict` like a whole-page revise.

## What was built
- `workers/api/src/store.ts` `listShared`: `FROM page_grants pg JOIN artifacts a …` with `pg.grantee_kind = 'account' AND pg.grantee_id = ?1 AND pg.role IN ('view','edit')` in place of the `grantOf` subquery. Same filters (owner, `e2e`, suspended owner, live link), same search, cursor and order, same placeholders; the TypeScript `grantRole` check is kept.
- `packages/core/src/capabilities.ts` `reviseArtifact`: when `edits` fail to apply and `base` is not the current version, the answer is the same `conflict(current, base, true)` that a stale `html` gets (409 over HTTP, the same error over MCP). On the current base the refusals are unchanged (`invalid_request`). Authorization still comes first.
- `workers/api/README.md`: the "Editing by exact text" paragraph says a stale base is a `conflict` whether or not the edits still apply to the old version.
- `scripts/agent-artifact`: unchanged (it reads only the exit code, 1 for conflict).
- `workers/api/test/revise-edits.test.ts`: one new test.

## Acceptance criteria
1. `shared-with-me.test.ts` unchanged, 8 passed. Query plan (scratch probe, removed after; same query without the title words and cursor):
```
SEARCH pg USING INDEX page_grants_grantee (grantee_kind=? AND grantee_id=?)
SEARCH a USING INDEX sqlite_autoindex_artifacts_1 (id=?)
SEARCH oa USING INDEX sqlite_autoindex_accounts_1 (id=?)
SEARCH v USING COVERING INDEX sqlite_autoindex_versions_1 (artifact_id=? AND version=?)
SEARCH l EXISTS USING INDEX links_artifact (artifact_id=?)
USE TEMP B-TREE FOR ORDER BY
```
2. New test "answer an edit that does not apply to an old base with the conflict a whole page gets": an `html` revise on base 1 gives 409 `conflict`; the edit gives the same status and code over HTTP and the same error over MCP; on the current base the edit works (201) and a non-applying one is still `invalid_request`. The existing stale-base test (edit that applies) passes unchanged.
3. Commands below.

## Existing expectations changed
None.

## Verification
- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run --project workers`: `Test Files 57 passed (57)`, `Tests 1459 passed (1459)`
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`
- `npx vitest run --project workers shared-with-me`: `Tests 8 passed (8)`
- `scripts/work-check lint`: `work-check: 166 task(s) ok`
- `scripts/agent-artifact.test.sh`: not run (script unchanged).

## Limitations
- An edit refused for another reason (e.g. result too large) on a stale base also answers `conflict`; the base is stale either way.
- The plan still uses a temp B-tree for ORDER BY (the page set is the caller's grants only, small).
