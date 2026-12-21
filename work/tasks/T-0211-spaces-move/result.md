# T-0211 result

## What was built
- `moveMyPagesToSpace` (`packages/core/src/capabilities.ts`, exported from `index.ts`): input `{token, csrf, artifactIds, target?}`; `target` is a shared space id, absent = caller's personal space. Up to `BULK_PAGES_MAX` (50) ids, each judged alone, answered per page `{artifactId, ok:true, moved}` or `{artifactId, ok:false, code, message}`.
- `ArtifactStore.movePage` (`packages/core/src/store.ts`) and its D1 implementation (`workers/api/src/store.ts`): one batch. Statement 1 is the UPDATE and re-checks, as it writes: page still `from`'s, shown (live link, not suspended), caller a live account who owns it or is Admin of its space (`mayShare`), caller owns the target or is its Contributor/Admin (and the target space's creator is not suspended, no account-id collision), and the target's page and byte limits (account/space row, else defaults). Same statement makes a public page private (and clears visitor edits) if the target has `public_pages` off. Statement 2 deletes any `page_folders` row whose owner is not the page's new owner. Statement 3 revokes the page's unaccepted invites.
- Route `POST /_api/pages/move-space` (`workers/api/src/app-react.ts`), session-only, body limit 8192 like bulk.
- `scripts/smoke`: no-session (401) and foreign-Origin (403) checks added to the Spaces step. `workers/api/README.md`: Spaces section. No migration.
- Tests: `workers/api/test/app-spaces-move.test.ts` (13 tests).

## Decisions beyond the contract's words
- Body fields: `artifactIds` (list) and `target`. Answer `results` like bulk, plus `moved` (false for "already there") and a fixed `message` on refusals.
- Bad target (not a member, Viewer, unknown, an account id) refuses the whole request with the existing unknown-space answer (`404 not_found "no such space"`), before any page is touched. Per-page refusals for pages the caller cannot manage are `not_found "no such artifact"`, the same as a nonexistent id.
- A page the caller owns/administers that is archived or taken down answers `conflict` (they can see it, so they are told); everyone else gets the unknown answer. The "already in the target" check comes before the archived check.
- Moving does not count against the target's writes-per-day (only pages and bytes). Page bytes = versions + pictures + comment changes of that page, as the owner's storage count does.
- Pins: no change to code. Pins are read only on lists the person may read (`listMine` joins `pin.owner` = the list's viewer and requires membership/ownership), so a stale pin never shows a page; tested (Vi's pin row stays, Vi sees nothing; shows again when the page lands in a space where Vi is a member).
- Same-owner replacement: a grant to the new owner (if any) is left as is.

## Acceptance criteria
1. Own page into a created space and back: `app-spaces-move.test.ts` "keeps the link, versions and a grant…" passes (leaves personal list, in space list unfiled, link and 2 versions kept, Sam's edit grant works, pin row kept, Admin moves back, repeat = `moved:false`).
2. Viewer/Contributor/grantee/non-member refused with the unknown answer; second Admin may move out; targets not usable are the unknown-space answer incl. account ids; Contributor moves own page in but cannot move out. Tests in groups "who may move a page", "the write checks again" (store-level role loss/demotion/suspension/take-down between read and write → `refused`, nothing changed).
3. Public → `public_pages` off: private, `viewArtifact` no longer serves it, visitor edits cleared; private never public. Page limit and byte limit refuse with words, nothing changed; two moves at once into a space with room for one: exactly one moves.
4. Invite made before is `unusable` and cannot be accepted after (also after moving back); accepted grant kept. Archived/taken-down pages not moved (owner/Admin `conflict`, Contributor unknown, founder take-down still works on a moved page).
5. Checks (in `/home/user/spectral-plane/.worktrees/T-0211`):
   - `npx vitest run --project workers`: 63 files, 1605 tests passed (includes the new 13).
   - `npx vitest run --project view`: 444 passed, 1 failed (the known `sdk.test.mjs` environment failure).
   - `npx vitest run --project smoke`: 55 passed.
   - `npm run check`: passes. `npm run lint:react`: passes. `npm run build:app`: built. `scripts/deploy-guard`: ok.
   - Existing tests unchanged.

## Not done / not verified
- Not run against D1 in production; concurrency is shown in Miniflare (serialized batches), the limit logic is in the writing statement.
- The "no account id in any answer" test covers only the answers collected by this file's `seen()` calls.
- No screen (out of scope). `npm run test:browser` not run (no screen changed).
