# T-0221 result

## What changed
- Capabilities `renameSpace`, `setSpaceMemberRole`, `deleteSpace` (`packages/core/src/capabilities.ts`, exported from `index.ts`); store functions `renameSpace`, `setSpaceMemberRole`, `deleteSpace` (interface in `packages/core/src/store.ts`, D1 in `workers/api/src/store.ts`). No migration.
- Routes in `app-react.ts`, all session + `csrf` + `Origin`, `no-store`, errors through `spaceError` (non-member: the unknown-space 404 byte for byte; member who is not Admin: `403 refused`):
  - `POST /_api/spaces/rename {csrf, space, name}` -> `200 {"space":{"id","name"}}`; bad name `400 invalid_request` (same words as make).
  - `POST /_api/spaces/member-role {csrf, space, person, role}` -> `200 {"role"}`; bad role `400`; bad/foreign handle `404 no such person`; last live Admin `409 conflict` (the last-Admin words).
  - `POST /_api/spaces/delete {csrf, space}` -> `200 {"deleted":true}`; pages remain `409 conflict` "this space still has pages, shown, archived or taken down. Move them … first".
- Writing statements: rename and role re-check the live Admin; role also checks the three values and "another live Admin remains" when an Admin is lowered; delete's first statement deletes the `spaces` row only if the caller is a live Admin and no `artifacts` row has the space as owner; the later statements of the batch (memberships, space invites, folders and their page rows, pins) run only if the space row is gone.
- S-1 of T-0217: leave/remove now use `otherLiveAdminSql` (another Admin not suspended, not absorbed), in the statement and in the fallback that picks `last_admin`.
- Screen `space-manage.tsx` and `lib/api.ts`: Rename space… dialog (reuses `NameDialog`), a native role select on each member row (own row only when another Admin is listed; refusal shown in the server's words, select snaps back), Delete space card + confirm dialog (names the space, says what goes, says pages must be moved/deleted first; the server's refusal words are shown in the dialog), then navigate to `/pages`.
- T-0220 S-4: Viewer/Contributor Leave text no longer mentions invite links. S-1: `/spaces/<id>` added to `screens` and `never` lists in `stay-signed-in.test.ts` and a shell test in `app-react.test.ts`. S-2 done (small): signed-out `/spaces/<id>` sets the kept text `space=<uuid>`; `resumeTarget` in `app.ts` returns exactly `/spaces/<uuid>` (test in `allow.test.ts`).
- T-0219 S-1: the four stale README places fixed; Spaces section documents the three routes and the screen; "Not yet" updated.
- `scripts/smoke`: the three routes added to the existing Spaces no-session / foreign-Origin loop.

## Acceptance criteria
1. `npx vitest run --project workers`: 66 files, 1676 tests pass (was 1659 in T-0220 plus mine). New file `workers/api/test/app-spaces-settings.test.ts` (15 tests). Rule removals tried (each restored from a backup; the new file plus `app-spaces-invites` were run):
   - rename without the Admin clause: the "checked again in the writing statement" test fails.
   - role without the Admin clause: 5 tests fail; without the `IN (three roles)` clause: the store-direct test fails; without the last-Admin clause: 3 fail (lowering self, suspended Admin, two at once); with suspended Admins counted: the live-Admin test fails.
   - leave/remove without the last-Admin clause: 3 fail (including 2 existing T-0217 tests); 
   - delete without the Admin clause: 5 fail; without the no-pages clause: the "page in each state" test fails; each of the memberships/invites/folders/pins statements removed: the delete-cleanup test fails.
   - Not shown: the "page arrives during the delete" test passed even with the no-pages clause removed, because in Miniflare the two requests ran delete first. It checks the invariant (no page owned by a missing space) but does not prove the race; the clause itself is proven by the page-in-each-state test.
2. Browser `spaces-manage-react` passes with the main path added: role select, rename (heading, DB), delete refused with a page in the space, then deleted after the page moves out, landing on `/pages`, picker without the space, address shows "not among yours". Added time about 5 s (the file's one test is about 12 s of body, 16 s file; T-0220's was about 11 s). Under 15 s.
3. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard` pass; `--project workers` pass; `--project smoke` (alone) 55 tests pass in 150 s; browser `spaces-manage-react spaces-react stay-signed-in app-react no-sideways-scroll-react`: 5 files, 51 tests, 43 s.
4. Screenshots (2x): `/tmp/claude-0/s/646247094658/scratchpad/t0221-wide.png` (1280 wide, full page), `t0221-phone.png` (390 wide), `t0221-wide-delete.png` (the confirm dialog; taken but not viewed by me). Seen: Rename button under the name; every member row has a select (Admin, Contributor, Admin, Viewer) and Remove, the Admin's own row has a select only because another Admin is listed; Delete space card last. On the phone the Remove button wraps under the select; no sideways scroll.

## Existing assertions changed
- `spaces-manage-react.test.mjs`: `row.getByText("Viewer", {exact})` became `expect.poll(() => row.getByLabel("Role of gus-member").inputValue()).toBe("viewer")`, because the role is now a select value, not a badge text.
- No assertion in the workers tests changed. `stay-signed-in.test.ts` lists only got entries.

## Decisions beyond the contract
- Native `<select>` for the role (no shadcn select exists).
- Delete removes all `kind='space'` invite rows of the space (used ones too), not only live ones.
- No separate image check in the delete statement: pictures belong to pages, so "no page" implies "no picture".
- The pins statement of delete (`owner = space id`) removes nothing real today (pins are owned by people); it follows the contract and is tested with a hand-made row.
- Held sessions are not refused on these three routes (the contract did not ask).

## Not done / not verified
- True D1 parallelism (only Miniflare, where batches serialize).
- The delete-confirm screenshot was not viewed; dark theme not checked.
- `workers/view/test/sdk.test.mjs` not run (known worktree failure).
