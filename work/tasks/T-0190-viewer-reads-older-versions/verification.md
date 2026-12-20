---
task: T-0190
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: f2e52ed4ca3f1fa1dac3e4e926998b16056d5f16
verdict: pass-with-notes
---

# T-0190 independent review

## What I ran
- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0190/...`, so the tests ran this worktree's code.
- `npm run check`: passes (both `tsc` projects).
- `npx vitest run --project workers`, twice: 58 files, 1522 tests. First run: 1518 passed and 4 failed, all in `images.test.ts`. Second run: 1521 passed and 1 failed (`images.test.ts`, "refuses the 101st picture…", which hit the 5 s timeout at 5006 ms). Run on its own, `images.test.ts` passes 91/91. The change does not touch pictures (it changes only `capabilities.ts` `getArtifact`/`readArtifact`, README and `page-roles.test.ts`), so I read this as a timeout under load on a 4-core machine. It is not a regression.
- A temporary reviewer test (3 tests, all pass). It was copied to `$TMPDIR/spectral-plane/T-0190/review/` and removed from the tree; `git status` is clean. It compares raw answers, HTTP `status + body text` and the whole MCP response text:
  1. Not-shown pages: owner take-down, founder take-down, owner suspended, and suspended again as a separate case. A **view** grantee and an **edit** grantee each made `read_artifact` / `GET …/versions/{1,2,3,9}`, `get_artifact` / `GET /v1/artifacts/{id}`, `show_page` and `GET …/preview`. Every answer was byte-for-byte the stranger's. After each put-back or restore, the viewer reads v1 again.
  2. A viewer's versions list, with v4 written by an editor grantee: its keys are the editor's keys, every `createdBy` is `person:…`, `takedown` is null, and the answer contains no account id of the owner, editor or stranger. The rest of the list matches the editor's; only the editor's own entry differs, which is correct (`user:<self>`). MCP `get_artifact` equals HTTP. A signed-out caller (HTTP 401 and MCP), the house key, the `e2e` key and another account's key get the same bytes as for an unknown id on v1, v4 and v9. The founder key still reads v1. A stray grant row with role `manage` gives nothing. A viewer's `fromVersion` restore is refused as `no such artifact`.
  3. A grant on a house page gives nothing. An invite to a restricted page that was never accepted, then expired, then revoked, gives the invitee (the "stranger") the unknown-id bytes. A viewer of a restricted, live page reads v1.

## Acceptance criteria
1. **Met.** At v3, a viewer reads v1 over HTTP and MCP and gets the list (`page-roles.test.ts` "lets a viewer of a shown page read version 1 at version 3…"; also my test 2).
2. **Met.** There are tests for: a stranger and a removed grant (byte-equal over HTTP and MCP for v1, v2 and v9); not shown when archived, taken down by the founder or the owner suspended; an erased version; a viewer's writes refused over HTTP and MCP. The changed tests are named in the result (the matrix `VIEW["read-old"]`, the `versions: []` expectation, and the "shown version only" test). I confirmed they are the only edits to existing tests.
3. **Met.** The editor and owner code paths are unchanged. The `getArtifact` refactor gives an editor exactly the old expression, and the existing role-matrix tests pass untouched.
4. **Met, with the note above on the flaky timeout.** `scripts/smoke` has no viewer rule (`grep`), so smoke was rightly not run.

## Threat model
- **Stranger and removed grant get the unknown-page answer byte for byte: holds.** Tested with existing and new tests, and with my raw-bytes comparison against an unknown id.
- **A viewer of a page that is not shown reads nothing: holds,** for viewers and also for **editors**. `roleOf` step 5 returns null when `!shown`. `readArtifact` uses `roleOfState` (`state.live && !state.ownerSuspended`). `getArtifact` computes `shown` the same way from `find` (live link and not suspended). A founder take-down revokes the link, so `live` is false. A grantee is never `mayReach` (that needs `mayActOn` or the `founder` label), so the fallback cannot let them in. Byte-compared above for all three cases.
- **An erased version stays "no such version": holds.** `readVersion` returns null when the R2 object is gone, for every role. A version above the latest is "no such version" for a viewer and an editor alike, and only once the caller already holds a role. A stranger gets "no such artifact".
- **A viewer cannot revise, restore, take down, put back or read the take-down record, and sees no other account's id: holds.** `reviseArtifact` (including `fromVersion`) needs `edit`. Take-down and put-back stay owner or `mayReach` only. `takedown: role === "view" ? null : …`. Every `createdBy` (top level and `versions[]`) goes through `seen(...)`. Version `createdBy` for a person's page is `user:<id>` (account keys and sessions label that way), which becomes `person:…`.
- **A publish key's reach is unchanged: holds.** Keys and auth are not touched. House, `e2e`, founder and other-account keys answer as before (test 2).
- **What `speck.page` serves is unchanged: holds.** `workers/view` is not in the diff.

**Who can newly pass.** The removed block only ran when `role === "view"`, and a mayReach-only caller never entered it, because it has role null. `view` comes only from `roleOf` step 7, the caller's own `page_grants` row (`grantee_kind = 'account'`, role exactly `view`), on a shown page owned by a person that `e2e` did not make. So the only new readers of old versions are accounts holding an accepted view grant on a shown page, through their account key, OAuth connection or session. Organizations are not built, there is no other route to `view`, and an invite gives nothing until Accept writes the grant.

The other version readers are unchanged: preview, comments' anchors, screenshots, pictures and the app's `readMyPage` are all outside the diff.

## Blocking findings
None.

## Suggestions
- S1. The new test "…a viewer still cannot write or read the take-down record" does not check `takedown` for a viewer of a taken-down page. That page is unknown to them, so there is no record to leak, and the null `takedown` on a live page is asserted elsewhere. The test's name claims a little more than it asserts.
- S2. Contract scope asks for tool descriptions that "say what a viewer can read". `read_artifact` and `get_artifact` say nothing about roles, so nothing became wrong. A short line could be added later if agents need it.
- S3. `images.test.ts` "refuses the 101st picture…" sits at the 5 s vitest timeout under the full parallel run. It may be worth a longer per-test timeout or less work in that test (pre-existing; not this task).
- S4. HTTP and MCP version reads now differ from the app, which shows the current version only. That is expected by the contract (no version picker) and needs no change.

## Note from the executive (2026-12-20)
The review was of commit 559193d38624ab93a4e7194683dc1f39adcd7470. Main moved while it ran (#240, T-0189: the board template's updated time, in `packages/core/src/templates/board.ts`, `workers/view/browser-test/browse-react.test.mjs` and `work/board/`), so the reviewed commits were replayed onto main as f2e52ed4ca3f1fa1dac3e4e926998b16056d5f16. `git diff 559193d f2e52ed4ca3f1fa1dac3e4e926998b16056d5f16` shows only #240's files and T-0189's record. On the replayed tree `npm run check` passes and `workers/api/test/page-roles.test.ts` passes (22 tests). `reviewed_head` now names the replayed commit.
