---
task: T-0171
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: a191c73e4c3a59e7d9f9c4d2011780bb27379b8e
verdict: pass
---

# T-0171 verification

One round, risk `standard`. I reviewed `git diff 3073ab3...a191c73` on branch `t-0171-review-followups`. `3073ab3ef0f52d3bdf4397aa7b9fe1c0e86c89f8` is the merge base with `origin/main`. `origin/main` has one newer commit, `5283905`, which pins Node and is not part of this task. I read the contract before `result.md`, then the whole diff: `workers/api/src/store.ts` (`listShared`), `packages/core/src/capabilities.ts` (`reviseArtifact`), `workers/api/README.md` and `workers/api/test/revise-edits.test.ts`. I also read the old `listShared` with `git show 3073ab3:workers/api/src/store.ts`, `grantOf` (`store.ts:36-37`) and `migrations/0024_page_grants.sql`.

I wrote two scratch vitest files in the workers project, ran them, then moved them out of the worktree to `$TMPDIR/spectral-plane/T-0171/`:
- `zz-t0171-probe.test.ts` compares the old and new SQL.
- `zz-t0171-revise-probe.test.ts` covers the revise answers.

The only tracked file I changed is this one.

## 1. `listShared` starts from the grants

**Reasoning.** The primary key of `page_grants` is `(artifact_id, grantee_kind, grantee_id)`. The new `WHERE` fixes `grantee_kind = 'account'` and `grantee_id = ?1`, so each artifact joins to at most one grant row and the join cannot duplicate a page. That row is the same one `grantOf("a.id", "?1")` read, so `pg.role` equals the old scalar subquery. `pg.role IN ('view','edit')` matches the old `grantOf(...) IN ('view','edit')`. The other filters, the search words (placeholders 5 and up), the cursor, the `ORDER BY` and the `LIMIT` are unchanged, and so is the TypeScript `grantRole` check.

**Probe: both SQL texts on one data set.** I copied both query texts verbatim into the probe and ran them against the same data:
- 6 accounts, one of them suspended and one with no display name.
- 140 pages: house pages (`owner` NULL), `e2e`-made pages and owned pages.
- Many pages share the same `created_at`, so the cursor's id tiebreak is exercised.
- 1 to 3 versions per page, some with a version title and some without.
- Links of five kinds: none, live, revoked, revoked plus live, and two live.
- Take-downs, one of them undone.
- Account grants with roles `view`, `edit`, `manage`, `View` and `owner`, including grants on the grantee's own pages.
- For the same `grantee_id` and artifact, extra rows with `grantee_kind` `org` (2 rows) and `Account` (201 rows).
- A grant on a page that does not exist.
- A page whose current version has no row.
- A page whose owner account does not exist.

For 8 callers (the 6 accounts, an unknown id and `house`) I ran 7 word sets (`[]`, `plan`, `PLAN`, `alpha budget`, `ünïcode`, `zzz`, `a`) and 4 page sizes (1, 3, 7, 1000). Each query paged through its own results by cursor until a short page.

The result is **224 comparisons, all identical**: the same rows, the same order and the same pages. 120 of them returned rows, at most 29 rows across all pages, and no artifact appeared twice.

**Query plan** of the new query, with two words and a cursor:
```
SEARCH pg USING INDEX page_grants_grantee (grantee_kind=? AND grantee_id=?)
SEARCH a USING INDEX sqlite_autoindex_artifacts_1 (id=?)
SEARCH v USING INDEX sqlite_autoindex_versions_1 (artifact_id=? AND version=?)
SEARCH oa USING INDEX sqlite_autoindex_accounts_1 (id=?)
SEARCH l EXISTS USING INDEX links_artifact (artifact_id=?)
CORRELATED SCALAR SUBQUERY 1
SEARCH n USING COVERING INDEX sqlite_autoindex_versions_1 (artifact_id=?)
USE TEMP B-TREE FOR ORDER BY
```
The old plan began with `SCAN a` and two correlated `page_grants` subqueries.

**AC1: met.** `shared-with-me.test.ts` is unchanged (`git diff --quiet 3073ab3 HEAD -- workers/api/test/shared-with-me.test.ts` exits 0) and passes. The plan uses `page_grants_grantee`.

## 2. An edit on an old base answers `conflict`

The change is one line in `capabilities.ts`:
```ts
if (!checked.ok) return base === state.currentVersion ? checked : conflict(state.currentVersion, base, true);
```
It comes after `if (!state || !atLeast(roleOfState(...), "edit")) return noSuchArtifact();`, so authorization runs first.

**Probe.** One page owned by an account, with a `view` grantee, an `edit` grantee and a stranger (all account keys). I moved the page to version 3, so that version 2 contains the entry and version 3 does not. Then I sent each request over HTTP and over MCP:

| Caller | html @1 | edit that does not apply @1 | duplicate text @1 | edit that applies @2 | @9 (html or edits) | edit that does not apply @3 (current) | duplicate text @3 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| owner, editor | 409 conflict | 409 conflict | 409 conflict | 409 conflict | 409 conflict | 400 invalid_request "not in version 3" | 400 invalid_request "occurs 9 times" |
| viewer, stranger | 404 not_found "no such artifact" | 404 not_found | 404 not_found | 404 not_found | 404 not_found | 404 not_found | 404 not_found |

- MCP gave `isError: true` with the same code and the same message as HTTP in every cell.
- The page still had 3 versions afterwards, so nothing was saved.
- A caller without the edit role gets `not_found`, the same answer as for a whole page, and never sees the current version number.
- The conflict message for edits is the whole-page message plus the "same edits" sentence, which is the edits path's existing wording (`conflict(..., true)`).
- The behaviour of an edit that applies on a stale base is unchanged: the existing test "answer a stale base as a conflict that says the same edits may be sent again, and an unknown base as not found" passes, and my probe's `@2` column shows the same result.

**AC2: met.** The new test in `revise-edits.test.ts` checks the same status and code for HTTP and MCP against the whole-page answer, that an edit on the current base still works (201), and that an edit that does not apply on the current base is still `invalid_request`. It passes. `scripts/agent-artifact` reads only the exit code (1 means conflict, see its lines 71 and 78) and was not changed. `git diff --quiet 3073ab3 HEAD -- scripts` exits 0. The README paragraph was updated and is accurate.

## 3. Commands (AC3: met)

- `npm run build:app`: exit 0
- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run --project workers`: `Test Files  57 passed (57)`, `Tests  1459 passed (1459)` (probes removed)
- `npx vitest run --project workers shared-with-me revise-edits`: `Test Files  2 passed (2)`, `Tests  15 passed (15)`
- `npx vitest run --project smoke`: `Test Files  1 passed (1)`, `Tests  55 passed (55)`
- `scripts/work-check lint`: `work-check: 166 task(s) ok`
- `bash scripts/agent-artifact.test.sh`: not run, because the script is unchanged.

I made no calls to deployed services or to Browser Run.

## Blocking findings

None.

## Suggestions (not blocking)

1. Two refusals on a stale base still differ between the edits path and the whole-page path:
   - An edit whose *result* fails a page check (size, page rules) now answers `conflict`. A whole `html` that fails the same check answers `invalid_request` whatever the base, because `htmlBytesOf` runs before the state read.
   - An edit on a stale base whose stored file was erased used to answer `not_found` and now answers `conflict`.

   Both are rare and the base is stale either way. `result.md` already notes the first one.
2. The probe had only 2 `org`-kind grant rows, because of a weak pseudo-random generator. I also ran 201 `Account`-kind rows for the same grantee ids. The primary key already rules out duplicates, so this does not weaken the result.
