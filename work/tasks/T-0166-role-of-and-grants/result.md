---
task: T-0166
author: worker
---

## Summary
One rule, `roleOf(principal, page)` (`packages/core/src/capabilities.ts`), now decides who may do what on a page: `manage | edit | view | null`, with R-0020 §5.3 rules 1, 2, 3, 5 and 7 (account grants only). Every call site that used `mayActOn` or `mayReach` for a page asks it for the role R-0020 §5.4 needs; `mayReach` stays for the `founder` key. Migration `0024_page_grants.sql` adds `page_grants` and its index exactly as R-0020 §5.1 writes them. Nothing writes a grant except tests: there is no route, tool or screen for it. For every person who owns a page nothing changes.

## Call sites and the role each asks (R-0020 §5.4)
| Capability / site | Before | Now |
| --- | --- | --- |
| `getArtifact` (`get_artifact`, `GET /v1/artifacts/{id}`, `lookup`), `showArtifact` | `mayReach` | any role, or `mayReach` (founder). Adds `role` for a person; a viewer gets no `versions`, no take-down |
| `readArtifact` | `mayReach` | any role, or `mayReach`; a viewer reads the shown version only (else `no such version`) |
| `previewArtifact` (`preview_page`, `/preview`, `previewMyPage`, `/_frame`) | `mayReach` + shown | any role, or `mayReach`; still only while shown |
| `listComments` (`listMyComments`) | `mayReach` | view or more, or `mayReach` |
| `readState` (`wait_for_state`, `readMyPageState`) | `mayActOn` | view or more (founder still none) |
| `addComment` (`addMyComment`) | `mayActOn` | view or more, and the page live |
| `setCommentResolved` (`setMyCommentResolved`) | `mayActOn` | edit or more, and the page live |
| `reviseArtifact` | `mayActOn` | edit or more |
| `setState` (`writeMyPageState`) | `mayActOn` | edit or more |
| `addImage` / `add_preview_image` | `mayActOn` | edit or more |
| `takeDownArtifact`, `putBackArtifact` | `mayReach` | unchanged (`mayReach`): no grant reaches them |
| `myStatePage` (app state read / write) | live + `mayActOn` | live + view (read) or edit (write) |
| `readPagePicture` | `mayActOn` | view or more (`screenshotTargetOf` gains `shown` and `grant`) |
| `readMyPage` | `listMine` (owner only) | `stateOf` + `roleOf`; then the row; adds `role`, `ownerName` |
| `setMyPageVisibility`, `setMyPin`, folders, `listMyPages` | owner-only store reads | unchanged |
| `writeGuard`, `commentGuard` | the caller's account | the page's owner when the page has one |

## Files changed
- `workers/api/migrations/0024_page_grants.sql` (new).
- `packages/core/src/store.ts`: `PageGrantRole`; `grant`/`ownerSuspended` on `ArtifactState`, `grant` on `PreviewState`, `shown`/`grant` on `ScreenshotTarget`; `find`, `stateOf`, `previewOf`, `screenshotTargetOf` take the caller's account; `listMine` takes `granted`.
- `workers/api/src/store.ts`: the grant is read in the same statement as the page (`grantOf`); `ownerSuspended` from the existing `suspended(...)`; the account join's batch gains three statements at the end (`UPDATE OR IGNORE` of `grantee_id`, `DELETE` of what is left, and `granted_by`), so no earlier statement's index moved.
- `packages/core/src/capabilities.ts`: `roleOf`, `roleOfState`, `seenLabel`, the call sites above, guards by page owner, `MyPageRead`.
- `workers/api/src/context.ts`: `authorKeySecret` in the one context both adapters build. `workers/api/src/app-react.ts`: `role` and `ownerName` in `GET /_api/pages/<id>`.
- `workers/api/test/page-roles.test.ts` (new); `workers/api/README.md` ("Roles").
- No React code changed; `listMyPages` and the Pages list are unchanged.

## Decisions where the contract left a choice
- `role` is added to `get_artifact` only for a person's own key, connection or session. A house key's and the founder key's answer has no `role` (R-0020 §5.4 gives the founder no role), so `read.test.ts`'s exact-answer check stays as it was.
- A viewer asking `read_artifact` for a version that is not the shown one gets `no such version`, the same answer as for a number that does not exist, so no existence leaks.
- `readMyPage` reads `stateOf` (not `previewOf`): it has what the rule needs. `listMine` gains `granted` (with `only`) so the same row query serves a granted page; the role is decided in core first.
- Image fetches by address (`countImageFetch`) stay counted against the caller: it is the caller's network cost, not the page's storage. The contract lists `writeGuard` and `commentGuard` only.
- For a role other than manage, `readMyPage` returns `openUrl: null`, `putBackId: null`, `takenDownByFounder: false`, `visitorsCanChange: false`: a page's public link is not given to a grantee.

## Existing tests whose expectation changed (acceptance 1)
Two, neither about behaviour:
1. `rollback.test.ts`: the list of migration files gains `0024_page_grants.sql`.
2. `wait.test.ts` "reads the same number of rows on every check": 5 rows becomes 6. `stateOf` now also reads the owner's account row (`ownerSuspended`), as the contract orders. It is still the same number on every check.
Every other test passes unchanged.

## Acceptance criteria
1. `npx vitest run --project workers`: all existing tests pass, with the two edits above. Smoke: see below.
2. `page-roles.test.ts`, "what a second account's key and connection may do with a grant": for a view grant and an edit grant, every call (get, read of the shown and an old version, preview, list comments, read state, add comment, resolve, set state, revise, add image, take down, put back) over HTTP, MCP and an OAuth connection answers or is refused; each refusal equals a stranger's answer for the same call. "…session…": the same through the app's routes (page, preview, comments, state read and write, add and resolve a comment, take down, visibility, pin). A mutation that gave a view grant the edit role was caught by 6 of these tests.
3. "a grant gives nothing once its reason is gone": archived (take-down) and a suspended owner answer a grantee as unknown over HTTP and the app, and come back on put-back and restore; the owner still reads an archived page's comments.
4. Same group: deleting the row ends a key's, a connection's and a session's access on the next request.
5. "limits count against the page's owner": with the owner's daily limit at 3, the editor's second revise is `limit_reached` while the editor can still publish a page of their own; with the owner's storage limit at 1 byte a viewer's comment is refused, with the viewer's own at 1 byte it is not.
6. "what a grantee reads holds no account id": no grantee read (HTTP, MCP, session) contains the owner's id or `user:`; the owner and the founder key still see `user:<id>`; the owner sees the grantee as `person:<32 hex>`; stored rows are unchanged.
7. "the account join": the absorbed account's grants move, the survivor's own is kept on a clash, none names the absorbed account (as grantee or granter), and the survivor then reads the page.
8. Commands below.

## Verification
- `npx tsc --noEmit -p .`: no output (pass).
- `npx vitest run --project workers`: 53 files, 1418 tests passed (1401 before plus 17 in `page-roles.test.ts`).
- `npm run lint:react`: no output (pass).
- `npx vitest run --project smoke`: 1 file, 55 tests passed. `scripts/work-check lint`: "161 task(s) ok".
- No browser test run (this session's Chromium is older than CI's); nothing the viewer serves changed.

## Limitations / proposals
- The D1 batch of the account join grew by three statements (11 in all); no limit was approached.
- `readMyPage` costs one more query for the owner's display name.
- A removed grantee keeps any picture address they already loaded (R-0020 §9.2; B2).
- The Pages list and "Shared with me" are I3; invites are I2.
