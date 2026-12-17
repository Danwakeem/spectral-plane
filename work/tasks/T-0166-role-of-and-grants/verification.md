---
task: T-0166
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 7b05e2a38ea6cb1c0ea7df975b371e929535c711
verdict: pass-with-notes
---

# T-0166 verification

One round, risk `boundary`. I reviewed `git diff 83b4006...f67f251` (merge base with `origin/main` is `83b40069582e24d94ede57dc9267b08d6ae74d6b`) on branch `t-0166-role-of`. I read the contract before `result.md`, and R-0024 §2 "I1" and R-0020 §5.1, §5.3 and §5.4 before the diff. I changed no tracked file except this one.

My own probes were a scratch vitest file in the workers project (`workers/api/test/zz-review-t0166.test.ts`). I ran it, then moved it out of the worktree to `$TMPDIR/spectral-plane/T-0166/review/`. It puts `page_grants` rows in by hand. It then acts as the owner, a view grantee, an edit grantee and a stranger, each with a personal key over HTTP and MCP and with an OAuth connection and an app session, plus the founder key, the house keys `test` and `other`, the `e2e` key and a caller with no credentials. It compares every refusal **as a whole answer** with the answer for an id that does not exist: status, every header except `date`, and body text, with the page id replaced by a placeholder. For MCP it compares the HTTP status, the headers and the whole JSON-RPC `result`. The worker's own tests compare only JSON bodies with a stranger's answer. Mine add headers and the unknown id. All 10 of my probes passed.

## Criteria

1. **Existing tests unchanged; smoke passes: pass.** `git diff --stat` shows only two existing test files touched. `rollback.test.ts` adds `0024_page_grants.sql` to the migration list. That list is the set of files, so the change is required. In `wait.test.ts`, rows read go from 5 to 6. `stateOf` now also evaluates `suspended(a.id)`, which reads the owner's `accounts` row. The `grantOf` subquery is a lookup on the primary key, and with no grant it reads no row. The number is still the same on every check, which is what that test guards. Both changes are legitimate. The full workers project and the smoke project pass.
2. **View and edit columns of R-0020 §5.4, refusals as unknown, over both adapters: pass, with one deliberate exception (suggestion 1).**
   - **HTTP, sixteen calls** (get, the current version, the old version, preview, comments, state read, new comment, reply, resolve, reopen, set state, revise, restore, image, take-down, put-back). Each was made by a stranger, a viewer and an editor. Every call outside the caller's column equals the unknown id's answer as a whole answer, headers included. Every call inside it is 2xx. The editor's revise and restore both give 201.
   - **MCP, sixteen tools** (`get_artifact`, `show_page`, `preview_page`, `read_artifact` of v1, `list_comments`, `read_state`, `wait_for_state`, `add_comment`, `save_comment`, `set_comment_resolved`, `set_state`, `revise_artifact`, `add_image`, `add_preview_image`, `take_down_artifact`, `put_back_artifact`). Each was called by a stranger's key, a stranger's connection, a viewer's key and a viewer's connection. Same result.
   - **App routes.** The picture, `/_frame/pages/<id>?v=2`, the four `/_api/pages/<id>` reads, put-back, take-down, pin, visibility (both values) and `folders/move` of a granted page into the grantee's own folder. For a grantee, every manage-only route equals the unknown id's answer, headers included. For a stranger, every read equals the unknown id's answer. A viewer gets 200 on the page, preview, comments, state, picture and frame. Afterwards `page_pins` and `page_folders` are empty, and the page is still restricted and live.
   - **Lists.** A grantee's `GET /_api/pages` and `GET /v1/artifacts` do not show the granted page. The owner's lists still do.
   - **Lookup by public link.** `POST /v1/artifacts/lookup` with a public page's link answers the viewer with `role: "view"`. It answers the stranger exactly as an unknown link.
3. **Archived and suspended owner: pass.** The worker's tests cover the owner's take-down and a suspended owner. My probes add a take-down by the founder key: the viewer's get, the current version, comments and preview, and the app picture, each equal the unknown id's answer. A suspended **grantee** gets 401 on its key and its session, as any suspended account did before.
4. **Deleting the row ends access on the next request: pass.** `page-roles.test.ts` checks this for a key, a connection and a session. The grant is read in the same statement as the page (`grantOf` in `stateOf`, `previewOf`, `find` and `screenshotTargetOf`), so there is no cache to outlive it. A row with role `manage`, or with `grantee_kind = 'org'`, gives nothing (404): `grantRole` accepts only `view` and `edit`, and `grantOf` reads only `account`.
5. **Limits against the owner: pass.** `writeGuard` and `commentGuard` now take `pageOwner`. `guardSql` already counts usage by `artifacts.owner`, so a grantee's version, picture and comment are counted in the owner's totals and checked against the owner's limits. Before this change they would have been checked against the grantee's. The worker's test, with the owner limited to 3 writes a day, refuses the editor's second revise, and the editor can still publish a page of their own. My probe shows the editor's picture stored on the owner's page, which `dayPictures` counts against `x.owner`. `publishArtifact` and `copyTemplate` still pass the caller.
6. **No owner account id for a grantee; founder key still sees it: pass.**
   - **Where labels are rewritten.** `seenLabel` rewrites `user:<id>` that is not the caller's own in `list_comments` labels, `read_state` (`by` and `changes[].by`) and `get_artifact` (`createdBy`, `versions[].createdBy`, `takedown.createdBy`). The app's state read maps `by` to `guest`/`agent`. `preview_page` people carry `key`, never an id.
   - **What my probes checked.** I searched every allowed MCP answer of the viewer (key and connection) and every app read for the owner's id: none had it. A viewer's `get_artifact` of a public page answered `createdBy: "person:…"`, `versions: []`, `takedown: null`, `role: "view"`.
   - **Founder key.** It still gets `user:<owner id>` and no `role`, and it still cannot revise (404).
7. **Account join: pass.** The three statements are at the end of the same `env.DB.batch`, so they are atomic with the join, and the earlier result indexes (`results[1]`, `results[2]`) did not move. Each statement is guarded by `marked`, so a refused join moves nothing.
   - `UPDATE OR IGNORE … SET grantee_id = survivor` skips a row that would clash on the primary key, so the survivor's own grant is kept.
   - `DELETE` then removes what is left on the absorbed account.
   - `granted_by` is rewritten.
   - The worker's test checks all three outcomes and that the survivor then reads the page with `role: "edit"`.
   - An absorbed account can own no page (statement 2 requires it), so it can never be the manager of a granted page.
8. **Commands: pass** (below).

## Threat model and other checks

- **Every call site.**
  - **Capabilities that read a page:** I checked each against the role R-0020 §5.4 gives it. `getArtifact`/`showArtifact`, `readArtifact`, `previewArtifact` (and `previewMyPage`, the frame), `listComments` (and `listMyComments`), `readState` (and `wait_for_state`, `readMyPageState`) and `readPagePicture` need view, or `mayReach` where the founder had it. `addComment` (and `addMyComment`, `save_comment`) needs view and a live page.
  - **Capabilities that write a page:** `reviseArtifact`, `setState` (and `writeMyPageState`), `addImage`/`add_preview_image` and `setCommentResolved` (and `setMyCommentResolved`) need edit. Take-down and put-back use `mayReach` only.
  - **Unchanged and owner-only:** `setMyPageVisibility`, pins, folders and `moveMyItems` (`ownedPages`/`setVisibility` by owner), `listMyPages`, `listArtifacts`, `copyTemplate`. The same holds for the viewer RPC (`view.ts`: `viewArtifact`, `viewPage`, `viewPreview`, `viewImage`, `viewState`, `writeState`) and `takeScreenshot` (`screenshotTargetOf` with no account; `live` still requires public).
  - `listMine`'s new `granted` flag applies only together with `only` (`?7 = 1 AND ?6 IS NOT NULL`), and only `readMyPage` passes it, after `roleOf` has decided.
- **`roleOf` order against R-0020 §5.3:**
  1. `mayActOn` → manage.
  2. No account → none. This covers the founder key, `e2e` and the house keys. The founder key reaches a page only through `mayReach`.
  3. `owner` null or `createdBy` `e2e` → none.
  4. (5 in R-0020) Not shown → none. "Shown" is a live link and an owner who is not suspended, the same definition in `stateOf` (`live && !ownerSuspended`), `find` (`link.revokedAt === null && !ownerSuspended`), `previewOf.shown` and `screenshotTargetOf.shown`.
  5. (7 in R-0020) The grant.

  The order is exact. The founder's house-account session (`account` set, `house: true`) manages house pages by rule 1. A suspended owner cannot authenticate at all.
- **The worker's choices:**
  - `role` only for a person's credentials: correct; house and founder answers are byte-for-byte as before.
  - A non-manager's `readMyPage` has `openUrl: null`, `putBackId: null`, `visitorsCanChange: false`: confirmed in the app answer, and also for a public page.
  - `read_artifact` of a non-shown version by a viewer: see suggestion 1.
- **Migration** `0024_page_grants.sql` is one `CREATE TABLE` and one `CREATE INDEX`, exactly R-0020 §5.1's. Code before it never names the table, so it is safe to apply before the deploy.

## Blocking issues

None.

## Suggestions

1. **A viewer's `read_artifact` of a version other than the shown one answers `no such version`, not the unknown-page answer.** This is the HTTP 404 `{"error":{"code":"not_found","message":"no such version"}}`, and the same in MCP `structuredContent`. Contract AC 2 and R-0020 §5.3 ("a caller asking for more than their role allows gets it too") ask for `no such artifact`. Nothing is revealed: any non-shown number gives the same answer whether that version exists or not, and the viewer already holds the page. `result.md` and the README state it. The executive may accept it as is or ask for `no such artifact`.
2. **House keys now see `person:<key>` for a person's label on a house page.** An example is a comment that the founder's house-account session left on a house page. My probe: `list_comments` by the `test` key returned `"label":"person:139532a0…"`, where main returns `user:<id>`. This follows threat model 4 ("only the founder key and the account itself"), and the display name is still in `author`. Still, it changes what the founder's house-key agents read, so it should be said in the result or the README.
3. **The limit refusal says "this account has reached its limit…" to a grantee.** The account meant is the page owner's. Wording only.
4. **The `/_api/pages/<id>/picture` screenshot is served `private, max-age=86400`.** A removed grantee's browser can keep it for a day. Screenshots exist only for public live pages, so this is close to R-0020 §9.2's accepted case.
5. **A viewer's `get_artifact` carries more than R-0020's "title, version, live, role":** `createdAt`, an opaque `createdBy`, `link` timestamps, `visibility` and `appUrl`. None of these is an id or a link.
6. **The author keys depend on `EMAIL_MATCH_KEY`.** `authorKeySecret` comes from `EMAIL_MATCH_KEY ?? ""`. If the production secret were unset, the `person:` keys would be keyed by a public value. That does not reveal an id, but someone who already holds a candidate id could confirm it. It is worth confirming the secret is set (`infra/MANUAL.md` asks for it).

## Commands (worktree, head f67f251)

- `npx tsc --noEmit -p .`: no output, exit 0.
- `npx vitest run --project workers`: `Test Files 54 passed (54)`, `Tests 1418 passed (1418)` (scratch file removed first).
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`.
- `npm run lint:react`: no output, exit 0.
- `scripts/work-check lint`: `work-check: 161 task(s) ok`.
- The scratch probes (`npx vitest run --project workers workers/api/test/zz-review-t0166.test.ts`, then moved out): `Tests 10 passed (10)`.
- Browser tests were not run (this session's Chromium is older than CI's). Nothing the viewer serves changed.

## Merge re-check (7b05e2a38ea6cb1c0ea7df975b371e929535c711)

Round 2 re-checks only the merge of `origin/main` (T-0167: `edits` on `reviseArtifact`) into this branch, `git diff 39910cd..7b05e2a -- packages/core/src/capabilities.ts workers/api/src`. In `workers/api/src`, only `mcp.ts` changed: the `revise_artifact` description and the `edits` schema. Neither touches access.

1. **The order in `reviseArtifact` is safe.**
   - **Before the role check:** only checks of the input's shape. These are "exactly one of html, fromVersion or edits", `editsOf`, the title and `htmlBytesOf`. Their answers do not depend on the page, so they are the same for an unknown id.
   - **The role check comes next:** `stateOf(artifactId, account)` and `atLeast(roleOfState(...), "edit")`, else `noSuchArtifact()`. The base-version conflict and `editedHtml` both run only after it.
   - **The write guard** still passes the page's owner: `writeGuard(..., state.owner)` at `capabilities.ts:852`.
   - **The two later `ctx.store.stateOf(artifactId)` calls without an account do not matter.** One is in `saved()`, the other on the conflict path at the end. Both run after the role is decided. They read only `currentVersion` and `live`, and the grant they would return is never used.
2. **What my probes showed.** The scratch file `zz-merge-t0166.test.ts` was run in the workers project, then moved to `$TMPDIR/spectral-plane/T-0166/review/`. It passed.
   - **Viewer and stranger get the unknown answer.** Their `edits` were sent four ways: text present, absent, occurring many times, and text only in version 1. Each was sent with `baseVersion` 1 and 2:
     - over HTTP by key: every answer equals the unknown id's whole answer (404, headers included);
     - over MCP by key, and for the viewer also by connection: every answer equals the unknown id's whole answer, `isError: true`.
     - Afterwards the page still has 2 versions.
   - **The editor gets the version-naming refusal.** Their `edits` with absent text get "edits[0].oldText is not in version 2".
   - **The editor's edits save.** A good `edits` saves version 3 over HTTP and version 4 over MCP, and version 4 holds the edit.
   - **Limits are the owner's.** With the owner at `limit_per_day = 4`, the editor's next edit is `limit_reached`. With the owner unlimited and the editor at `limit_per_day = 0`, it saves.
   - **Revocation applies to `edits`.** Once the grant row is deleted, the former editor's `edits` call gets the unknown id's answer.
   - So the "is not in version N" and "occurs N times" refusals reach only a caller with at least edit.
3. **`editedHtml` opens no other path.** It reads `ctx.store.readVersion(artifactId, base)` only after the edit check, and only for an editor or the owner, who may read any version (R-0020 §5.4). A viewer never reaches it. Nothing else calls it.
4. **Commands (at 7b05e2a):**
   - `npx tsc --noEmit -p .`: exit 0.
   - `npx vitest run --project workers`: `Test Files 55 passed (55)`, `Tests 1424 passed (1424)`.
   - `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`.
   - `scripts/work-check lint`: `work-check: 163 task(s) ok`.

The merge introduces no blocking issue, so the verdict stays **pass-with-notes**. The suggestions of round 1 stand.
