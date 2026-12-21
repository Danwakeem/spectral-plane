---
task: T-0221
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: f4ef1ceaf7763dbbf098c259bc07dbaa2bc7c5a1
verdict: pass-with-notes
---

# T-0221 verification: rename a space, change a member's role, delete an empty space

I reviewed `2cc3728..4188088` (the contract commit and the build commit). First I read `AGENTS.md` ("What matters now", the code map, FDN-027), `work/README.md`, the contract with its threat model, and `result.md`. Then I read the whole diff: `renameSpace`, `setSpaceMemberRole` and `deleteSpace` in `packages/core/src/capabilities.ts`, the store interface and the D1 statements in `workers/api/src/store.ts` (with `otherLiveAdminSql` and the changed `removeSpaceMember`), the three routes in `app-react.ts`, the signed-out `/spaces/<id>` redirect and `resumeTarget` in `app.ts`, `space-manage.tsx`, `lib/api.ts`, the README, `scripts/smoke` and the tests. I also read the code the new statements race with: `create` (publish, with `spaceWriterSql`), `movePage`, `createSpace`, `makeSpaceInvite`, `spaceInviteOf`, `acceptSpaceInvite`, `spaceToManage`, `personOf`, `makeSpaceInvite`'s held rule, and the schema of every table with an `owner`, `space_id` or `target_id` column (migrations 0004 to 0027).

## What I ran (in the worktree, at the reviewed head)

| Command | Result |
| --- | --- |
| `npm run build:app` | built, exit 0 |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | `deploy-guard: ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | 66 files, **1676 passed**, 64 s |
| `npx vitest run --project smoke` (alone) | 1 file, **55 passed**, 230 s |
| `npx vitest run --config vitest.browser.config.ts spaces-manage-react spaces-react stay-signed-in app-react no-sideways-scroll-react` | 5 files, **51 passed**, 42 s |
| `spaces-manage-react` alone | 1 passed, the test 10.4 s (under 15 s) |
| `git diff 2cc3728..HEAD --stat -- workers/api/test` | only `allow.test.ts` (+1 test), `app-react.test.ts` (+1 test), `stay-signed-in.test.ts` (entries added to two lists) and the new file; no T-0217 test file changed |
| Temporary probe `workers/api/test/zz-review-t0221.test.ts` (below), removed afterwards | 8 passed |
| Mutations (below), each restored with `git checkout` | each caught |
| `git diff 2cc3728..HEAD -- workers/api/app \| grep -E 'useEffect\|useLayoutEffect\|useInsertionEffect\|setTimeout\|setInterval\|eslint-disable'` | nothing |

### Probe tests (temporary, removed)

1. **A move that passed its checks before the delete wrote.** The core's `moveMyPagesToSpace` was called with a store wrapped so that `deleteSpace` runs just before its `movePage`: the move is refused (`ok: false`), the page stays the person's, the space is gone, and no `artifacts` row has an owner that is neither an account nor a space.
2. **A delete that passed its checks before a page arrived.** `deleteSpace` called with a store that moves a page into the space just before the delete statement: `409 conflict`, the memberships are kept, the page is owned by the space. (This is the race the suite's own concurrency test cannot show in Miniflare; see S-2.)
3. **A publish into the space that passed its checks before the delete wrote.** `publishArtifact` with `space`, the store's `create` preceded by the delete: `not_found`, no row written (the same call without the delete publishes, so the refusal is the space's).
4. Non-member on the three routes: status, body (with the id swapped) and **every header** equal to an unknown id's.
5. `Authorization: Bearer <key>` on a session request to the three routes: `403`, name unchanged.
6. `store.setSpaceMemberRole` on an account that is no member: `refused`, no row made.
7. `store.deleteSpace` handed an account id: `refused`, that account's own folders kept (every follow-up DELETE also requires that the id is no account's).
8. MCP `whoami` lists the space before the delete and does not after.

### Mutations

| Mutation (product code, restored after each) | Tests run | Result |
| --- | --- | --- |
| delete statement without `NOT EXISTS (… artifacts a WHERE a.owner = ?1)` | settings + invites + probe | 2 failed (page-in-each-state, probe 2) |
| memberships DELETE of delete without the `gone` guard | same | 3 failed |
| role UPDATE without the "another live Admin" clause | same | 3 failed |
| role UPDATE without `spaceAdminSql` | same | 6 failed |
| `resumeTarget` with `space=(.+)` instead of the uuid pattern | `allow.test.ts` | 1 failed |

## What I checked

**Authorization (AP-009).** Each capability goes `personOf` (session, form token) → `spaceToManage` (the unknown-space answer for anyone who cannot see the space, `403 refused` for a Viewer or Contributor) → field checks → the store. The space is judged before the name, role or handle, so a bad field tells a stranger nothing. Each writing statement repeats the Admin check with `spaceAdminSql` (live account, admin row, `spaces` row whose id is no account's); rename and delete have no other path to the row. Another space's Admin gets `404` (tested). A bearer key is refused by the `/_api/` gate (probe 5). The routes are in `KNOWN`, so missing Origin, foreign Origin, `GET` and bad bodies get the shared refusals; the smoke loop now covers no-session for all three.

**Role change.** The role is checked in the capability and again in the statement (`?3 IN (…)`). A handle is matched only against the members of the space being managed (HMAC of space and account), so a handle from space B finds nobody in A (tested both directions). A Contributor or Viewer raising themselves is `403` before any write. A suspended Admin's session is refused by `spaceAdminSql`. The last-live-Admin clause is `role <> 'admin' OR ?3 = 'admin' OR otherLiveAdmin(space, target)`: when the target is the caller, the caller is excluded from the count; when an Admin lowers another, the caller (a live Admin, by the same statement) counts. Two Admins lowering each other: D1 runs statements one after another, and the second finds its caller no longer Admin; both lowering themselves: the second finds no other live Admin. Both are tested and the clause is proven by mutation. A lowered member's next request reads the role again (tested: access `403`, rename `403`).

**Last-Admin rule on leave and remove.** `NOT (role = 'admin' AND COUNT(admin) <= 1)` became `role <> 'admin' OR otherLiveAdmin(space, target)`. Counting only other live Admins is strictly narrower than counting all Admins, so nothing was loosened; the fallback that names `last_admin` reads the same expression. The T-0217 test files are unchanged and pass.

**Delete.** The first statement deletes the `spaces` row only for a live Admin and only when no `artifacts` row of any state has the space as owner (taken-down and archived pages are still rows; tested for each state). Pictures are rows of `images` tied to an artifact, so no page means no picture and no R2 object of the space; nothing in R2 is keyed by a space. The follow-up statements (memberships, `kind = 'space'` invites, `page_folders`, `folders`, `page_pins`) each run only when the space row is gone and, except invites (which cannot target an account), only when the id is no account's; each WHERE names `?1` only, so other spaces are untouched (tested with a second space). The race: publish (`spaceWriterSql` joins `spaces`), app move (`into` joins `spaces`), `copyTemplate` (the same `create` path) and `acceptSpaceInvite`/`makeSpaceInvite` (join `spaces`) all re-check the space in their own writing statement, so after a delete they refuse; before it, the delete sees the page and refuses. Probes 1 to 3 force both orders; no page can end up owned by a space that does not exist. After delete the id answers like an unknown one on the app routes, `/_api/pages?space=`, `/v1/artifacts?space=`, `/v1` publish with `space`, MCP `whoami` (probe 8) and its invite link (tested). The creator's count is `COUNT(*) FROM spaces WHERE created_by`, so the slot comes back (tested, also when another Admin deletes).

**Rename.** Uses `folderName(…, "space")`, the function `createSpace` uses; the words are equal (tested). The name is drawn by React as text on the screen and picker, and the server-rendered invite pages already pass it through `esc`.

**Sign-in return.** A signed-out request whose path matches `SPACE_VIEW` (exactly `/spaces/` and a lowercase uuid) sets the kept text `space=<uuid>`; `resumeTarget` accepts only exactly `space=<uuid>` and builds `/spaces/<uuid>` from fixed text and the captured uuid. Nothing else can come through: a foreign host, `//`, `..`, extra parameters or uppercase fall to the old `/authorize?…` branch, which `/authorize` checks from the start (tested, and the mutation shows the test bites). The worst a third party can do is plant the cookie so the victim lands on a space screen that says "not among yours", the same as with `/pages/<id>` today. Not an open redirect.

**Held sessions.** `makeSpaceInvite` and key making refuse a held session because they mint a new credential; removing members, leaving and the public-pages switch were already allowed for a held session (T-0217). Rename and delete of an empty space mint nothing and lose no page. Raising an existing member to Admin is the one action that hands out more access; it cannot bring in anyone who is not already a member, so I do not count it as an open boundary, but see S-1.

**React (FDN-027).** No effect hooks, no timers, no suppressions; lint passes. Every change goes through `change()` (revalidates) or the rename dialog's `reload()`; the select is controlled by loader data, so a refusal snaps it back. After delete the screen navigates to `/pages`, whose loader reads the spaces again; the browser test shows the picker without the space and "That space is not among yours" at its old address.

**Smoke.** Three paths added to an existing loop of deterministic no-session and foreign-Origin checks; nothing removed or weakened; passes.

**README.** The four T-0219 S-1 places are fixed (the hold's `403 held`, the list of redirects, the dangling "and", `held` in the fixed codes); the Spaces section documents the three routes, the live-Admin rule and the screen; "Not yet" is updated. Accurate against the code.

**Screenshots.** `t0221-wide.png` and `t0221-phone.png` show the rename button, a role select on every row (on the Admin's own row because another Admin is listed), Remove, and the Delete space card; no sideways scroll on the phone. `t0221-wide-delete.png` (not viewed by the worker) shows the confirm with the right title ("Delete “Studio one”?") and words, but it was taken during the dialog's opening animation, so the dialog is faded (S-3).

## Findings

None blocking.

## Suggestions

- **S-1.** A held session may raise an existing member to Admin. It creates no new member, but it is the one new action that grants more access; refusing `role = "admin"` for a held session, as invites are, would be a one-line change in `setSpaceMemberRole`.
- **S-2.** The suite's "page arrives while the space is deleted" test passes with the no-pages clause removed (the worker said so). The store-wrapping approach of probes 1 to 3 (run the other write between the capability's read and the store's write) proves both orders deterministically; worth adopting in `app-spaces-settings.test.ts`.
- **S-3.** Retake `t0221-wide-delete.png` after the dialog's animation has ended (wait for the dialog to be stable, not a timer).
- **S-4.** `createFolder` into a space does not join `spaces` in its statement, so a folder made at the very moment of a delete leaves an unreachable folder row with no page. Harmless; a `spaces` join would close it.
- **S-5.** The non-member oracle test compares bodies; probe 4 shows the headers are equal too. Adding the header comparison to the suite would hold it.

## Not verified

- True D1 parallelism in production: Miniflare serialises batches, as D1 does; I relied on that and on the forced orderings of probes 1 to 3.
- Dark theme and the phone layout of the dialogs.
- `workers/view/test/sdk.test.mjs` was not run (out of scope).

## Note from the executive

The branch was built and reviewed at `4188088ace4836b1a84a80384a10dcd1cae2d17a` on the T-0220 branch before it merged. After #274 and #275 merged it was replayed onto `main` with no conflict; the code commit is now `f4ef1ceaf7763dbbf098c259bc07dbaa2bc7c5a1` and `reviewed_head` points to it. No code differs from what was reviewed. Checks were run again on the replayed branch (see the pull request). Suggestions S-1 (a held session raising a member to Admin), S-2 and S-5 (stronger race and header tests) are kept as follow-ups.
