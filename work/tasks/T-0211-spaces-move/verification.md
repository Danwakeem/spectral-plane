---
task: T-0211
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 422b9b3a34c03b9b2f89d2daa53db4bd3554da7a
verdict: pass-with-notes
---

# T-0211 verification: moving pages between spaces

I reviewed the diff `origin/main..39805e0` (the contract commit and `T-0211: move pages between spaces through the app's route`). I read the contract, R-0026, the worker's `result.md`, T-0210's "What the next builds must not forget" and T-0209's B1, then the code: `moveMyPagesToSpace` (`packages/core/src/capabilities.ts`), `ArtifactStore.movePage` and its D1 SQL (`workers/api/src/store.ts`), the route (`workers/api/src/app-react.ts`), `scripts/smoke` and the README. I wrote my own throwaway probes (14 tests in the workers project, in the style of `app-spaces-move.test.ts`). They are not committed; a copy is in `/tmp/spectral-plane/T-0211-review/`.

## What I ran (in the worktree, at the reviewed head)

| Command | Result |
| --- | --- |
| `npm run build:app` | built, exit 0 |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `npx vitest run --project workers` (without my probes) | 63 files, **1605 passed** |
| `npx vitest run --project view` | 444 passed, 1 failed: the known `sdk.test.mjs` "vendored files are byte for byte the package's build" (an environment matter in a worktree) |
| `npx vitest run --project smoke` | **55 passed** |
| My probes (`zz-review-probe.test.ts`, removed afterwards) | 13 probe tests passed. A 14th "dump" test fails on purpose, to print the answers quoted below. |

The diff touches no file of MCP (`mcp.ts`), `/v1` (`http.ts`), the viewer (`workers/view/`), migrations or the deploy config. `git diff --name-only origin/main..HEAD` lists only the files in `result.md`.

## Reading the write statement (`movePage`)

The capability first reads `stateOf` and decides "owner" or "Admin (by `roleOfState` = manage, with `space.role === 'admin'`)". Anyone else gets the unknown answer. It then calls `movePage` with `from = state.owner`. The batch:

1. `UPDATE artifacts SET owner = ?3 …`. As it writes, it re-checks all of the following:
   - `owner = ?2` (the page has not changed hands) and `?2 <> ?3`;
   - not `e2e`;
   - `mayShare(artifacts, ?4)`: the caller owns it, or is `admin` of the space that owns it, and a colliding `spaces`/`accounts` id counts for nothing;
   - the caller is a live account (not suspended, not absorbed);
   - `SHOWN`: a live link, and `suspended()` covers both a suspended owner and a suspended space creator;
   - the target: `?3 = ?4`, or a `space_members` row with role `contributor`/`admin` in a real space whose creator is not suspended;
   - page count `< limit` and bytes used plus the page's bytes `<= limit`, against the target, using the same sources and order as `guardSql` (account row, then space row, then default).

   The source role, the target role and the limits are therefore truly re-checked in the writing statement. `visibility` and `visitor_edits` are set in the same statement when the target has `public_pages = 0`. A move never sets `visibility` to NULL (public).
2. `DELETE FROM page_folders` for the page, where the row's owner is not the page's owner now. After a refused move this deletes nothing, because the row's owner still equals the page's owner.
3. Revoke the page's unaccepted invites, only if the page is now owned by `?3`.

D1 runs a batch as one transaction, so the two moves the worker's test runs at once, and the two in my probes, are serialized. The limit subqueries read the table before the row changes. A second move sees the first one's row.

## Probes and results

**P1. The unknown-page answer, byte for byte.** For each caller and each target (none, and a space where the caller is Contributor) I compared the full response text of `[page, ghost]` with that of `[ghost', ghost]`, with only the first id substituted. The callers were a space Viewer, a Contributor, an edit grantee, a view grantee, a "comment" grantee and a non-member. Every case was **identical**. The same held for an edit grantee on Ada's personal page. A Contributor who names the space page with its own space as target gets `no such artifact`, not `moved:false`, so there is no "already there" oracle.

**P1b. Archived and taken-down pages.** I covered a page archived by its owner, one archived by an Admin, one taken down by the founder, and one whose source space's creator is suspended. A Contributor, a Viewer and a grantee got the ghost answer, byte for byte, with and without a target. The second Admin got `conflict` on the founder-taken-down page and on the suspended-creator page, and nothing moved.

**P1c. The target.** I sent targets that were:
- the space where the caller is only a Viewer;
- a stranger's space;
- another person's account id, and the caller's own;
- `""`, `null`, `0`, `123`, `{}`, `[]` and `[id]`;
- garbage, the id in upper case, and the id with a leading space.

Every one returned the identical `404 {"error":{"code":"not_found","message":"no such space"}}`, which is the answer for a random UUID. The same answer came back with a list of ghosts and malformed ids, so a bad target refuses the whole request before any page is answered. Nothing moved.

**P1d. Odd ids.** I sent `[1, null, {}, ["x"], UPPER-CASE-ID, id, id, true]`. Each malformed entry got `{"artifactId":null,…"no such artifact"}`. The id moved once, and the duplicate was dropped. 50 copies of one id gave one result. A 9 KB body gave `403 {"error":{"code":"refused"}}`. A form-encoded body gave 403 `refused`. A wrong session cookie gave 401. GET gave 404. Nothing moved.

**P1e. A suspended caller.** Both of their moves were answered 401 `unauthorized`, and nothing moved.

**P2a. Filing.** I moved a page personal → space → another space → personal, filing it in a folder of each owner before each move. After every move, `page_folders` was empty. The invariant "no row whose owner is not the page's owner, or whose folder is not the owner's" held, with 0 rows. Afterwards the old owner could not file the page in their personal folder (`404 no such page or folder`). The old Admin of the source space could not file it in the source space's folder (404).

**P2b. Invites.**
- An invite made by a space Admin, unaccepted, became `unusable` when that Admin moved the page out to their personal space, and accepting it failed. A new invite from the new owner worked.
- An owner moved a personal page into a space where they are only Contributor. Their unaccepted invite was dead afterwards. They now have role `edit` and get 404 on a new invite and on take-down.
- After a race (P3), no unrevoked invite was left.

**P2c. Public page into a space with `public_pages` off.** After the move, `viewArtifact`, `viewPage` and `viewState` refused the page, and so did a guest `writeState`. `visitor_edits` was cleared. The new Admin's attempt to make it public was `409 "this space does not allow public pages"`.

**P2d. Limits.**
- A personal target at `limit_pages = 1`: an Admin's second move out was refused with `limit_reached`, and the page stayed.
- Picture bytes are counted: an image row of 100 bytes tipped a space whose limit was version bytes + 10, and the move was refused. With the row removed, the same move succeeded.
- The source's count goes down: with Ada at `limit_pages = 1`, her publish got 429. She moved her page into a space, and a new publish got 201.

**P2e. Pins, lists and search.** A Viewer pinned a space page, then an Admin moved it to their own personal space. None of the Viewer's lists contained the page's id: personal, the space's, `scope=shared`, search with and without `space`. Their folder list for the space was empty, and a Contributor's lists did not show it either. In the new owner's list the page shows with no foreign pin (`pinnedAt: null`). A grantee keeps the grant and sees it in "shared with me" with `owner: {"name": …}` and no account id. Their page view shows `role: "edit"`, `openUrl: null` and no account id.

**P2f. Comments after a move.** They read back for the new owner with no account id. My comment write used a wrong anchor format, so this probe only shows that reading works.

**P3. Races.** Five times, two Admins each moved the same space page at the same moment into two roomy spaces. Each time exactly one moved and the other got `no such artifact`. No stray filing and no open invite remained. The worker's test covers two moves into a space with room for one: exactly one moved.

## Threat model

| Line | Verdict | Evidence |
| --- | --- | --- |
| Nobody gains a page by a move: a Viewer or Contributor cannot move a page out; a grantee (view, comment, edit) cannot; a non-member cannot | pass | P1 (byte-equal ghost answer, every target); the worker's "who may move a page"; SQL `mayShare` in the UPDATE |
| No push into a space where the caller is not Contributor or Admin, or into another person's personal space (an account id is the unknown answer) | pass | P1c (Viewer's space, stranger's space, own and foreign account id, all equal to the unknown answer); SQL `into` |
| Every refusal for something the caller cannot see is byte for byte the unknown answer; no existence oracle | pass | P1, P1b, P1c, P1d: whole-text comparisons; order kept; duplicates dropped the same way for real and ghost ids; "already there" only for a page the caller manages |
| Archived or taken-down pages are not moved; the founder's take-down still works on a moved page | pass | P1b; the worker's archived test (founder take-down after a move: served false, `conflict` to owner and Admin) |
| A public page moved into a space that forbids public pages is not served; a private page never becomes public | pass | P2c (`viewArtifact`, `viewPage`, `viewState`, `writeState`); the worker's test (private stays private into an open space) |
| A role taken away between check and write does not let the move through | pass | SQL reading above; the worker's store-level "the write checks again" (demotion, removal, suspended target creator, take-down after the read); P3 |
| Limits: not passed by moves, two at once included; the source's count goes down | pass | P2d; the worker's two-at-once test; P3 |
| Filing: no `page_folders` row ties the page to another owner's folder | pass | P2a (the invariant over every row) |
| Invite links made before the move do not open the page after it | pass | P2b; the worker's invite test |
| Nothing changes in publish keys, MCP or `/v1` | pass | no file of those adapters is in the diff; the worker's test shows `/v1/pages/move-space` is not a route |
| A suspended caller and a suspended source or target creator | pass | P1e (401); P1b (source creator suspended: ghost answer to non-managers, `conflict` to Admin); target creator suspended: whole-request unknown answer to a Contributor, refused to an Admin (see S-1) |
| A held session | pass (consistent) | read from the code: `Session.held` is refused only for making a key and for removing a sign-in way; no `/_api/pages/*` route refuses it, and `move-space` behaves the same as they do. T-0210's S-8 still stands for invites. |

## Acceptance criteria

1. **Pass.** In the worker's "keeps the link, versions and a grant…": the page leaves the personal list, is unfiled in the space, keeps its link and 2 versions, the grant still works, and it moves back as Admin. P2a repeats the path in three directions.
2. **Pass.** The roles table holds: Viewer, Contributor, second Admin, grantee and non-member (worker's tests, plus P1, P1b and P1c byte for byte).
3. **Pass.** A public page in a closed space becomes private and the viewer RPC no longer serves it (P2c). At the page limit the move is refused and nothing changes (worker's test, P2d).
4. **Pass.** A live invite made before the move is refused after it (P2b). An archived page is not moved (P1b).
5. **Pass.** The tests are in `app-spaces-move.test.ts` (13). The existing suite is unchanged, and every listed command passes as in the table above.

## Blocking findings

None.

## Suggestions

- **S-1. Admin (not creator) moving into a space whose creator is suspended.** `spaceAccess(…, "edit")` gives an Admin "manage" even while the space is not served. The target is accepted, and the SQL then refuses the write. The Admin gets `{"ok":false,"code":"not_found","message":"no such artifact"}` for their own page. A Contributor gets the whole-request `no such space`. It is not a leak, since the Admin knows both, but the words are wrong. Refuse it as `no such space` up front, or with words saying the space is stopped.
- **S-2. Writes per day are not checked or moved.** Versions written today travel with the page, so the source's daily count drops and the target's rises past its `limit_per_day`. Only managers of both sides can do this. It is not a boundary, but it is a way around the daily write count.
- **S-3. Invite revocation in a race.** The batch's invite revocation runs whenever the page is owned by `?3` after statement 1, even if this request's UPDATE changed nothing because a concurrent move got there first. It can only end invites, never open anything.
- **S-4. Pictures of a page made private.** `/i/<imageId>` pictures of a page made private by a move stay served by their unguessable id. This is `main`'s behaviour for every restricted page, noted in T-0210's review. Moving into a closed space does not change it.
- **S-5. Pins reappear.** A pin a person can no longer see stays as a row and shows again if the page later lands where they are a member (tested by the worker). This is acceptable, and the coming Move dialog and member-removal builds should know it.

## What the next builds must not forget

- **The Move dialog (screen).** Take the list of possible targets from `GET /_api/spaces` (Contributor or Admin only). Show `conflict` and `limit_reached` words as given. A page answered `no such artifact` should be dropped from the selection, not shown as an error that names it.
- **The public-pages setting.** Turning it off must make every public page of the space private and clear `visitor_edits` in one statement, as `movePage` does for one page.
- **Member removal or demotion.** A move already re-checks roles in SQL. The removal build must also end the removed Admin's page invites (already by `mayShare`) and decide on pins (S-5).
- **Agents (S5).** No key moves a page. If one is ever allowed to, it needs the same `movePage` checks and the unknown answers.
- **Rollback.** Moved pages are owned by space ids. Rolling back past T-0209 leaves them owned by an id no account has, as T-0210 noted. Rolling back only T-0211 is safe: no migration was added, and moved pages are ordinary space or personal pages.

## What I could not verify

- Production D1 and the Cloudflare account (not reached, by rule). True parallelism: Miniflare serializes batches. The checks sit in one UPDATE inside a batch, which holds on D1 the same way.
- A held session end to end. I did not build a session inside the hold window, so that row of the table rests on reading the code.
- Comment writes before and after a move (my probe's comment write had a wrong anchor format). Reading comments after a move was checked.
- `sdk.test.mjs` in the worktree (an environment matter). `npm run test:browser` was not run, because no screen changed.

## Note from the executive
T-0212 (the app's space picker; no server file) merged while this review ran, so the branch was replayed onto `main` afterwards without conflict and `reviewed_head` names the replayed code commit; the checks were run again on it. S-1 to S-5 are not done here: S-1 (wording for a target whose creator is suspended) and S-2 (the daily write count) stay open; S-5 goes into the contract of the build that removes members.
