# T-0210 result: Spaces S2, making and listing spaces, a space's pages and folders, through the app's routes

## What changed
- `workers/api/migrations/0027_space_limit.sql` (add-only): nullable `accounts.limit_spaces`.
- `packages/core/src/store.ts`: new `listSpaces`, `memberSpace`, `createSpace`; `listMine` takes `viewer` (whose pins show) and `shownOnly`; `listFolders` takes `shownOnly`.
- `packages/core/src/capabilities.ts`:
  - `listMySpaces`, `createMySpace` (constants `SPACES_CREATED_DEFAULT = 3`, `SPACES_MEMBER_MAX = 20`), exported from `index.ts`.
  - `spaceAccess`: a space named in a request is read by the rule. It calls `roleOf` for a synthetic page the space owns (owner = the space's id, shown unless the space's creator is suspended), so Admin = manage, Contributor = edit, Viewer = view, and a non-member, a role below the need and a space not served are all `noSuchSpace()` ("no such space"). Never a raw role.
  - `spacePageOf`/`inNamedSpace`/`pageInNamedSpace`: a request that names a space with a page requires the page to be in that space (else the unknown-page answer). `setMyPageVisibility` (visibility and the visitors-only branch), `setMyPin`, `takeDownMyPage`, `putBackMyPage`, `bulkMyPages`, `readMyPage` use them.
  - `listMyPages`, `listMyFolders`, `makeMyFolder`, `renameMyFolder`, `deleteMyFolder`, `moveMyItems`, `copyTemplate` take an optional `space`. Filing in a space checks each page with `stateOf` + `roleOfState >= edit`.
  - `pageToShare`: owner, or any `roleOfState === "manage"` of a page of a space (only an Admin can have it). `makePageInvite` also refuses a page whose owner/creator is suspended.
  - `seenWith`: the masking of `readMyPage` (public address, put-back number, founder mark) moved into one helper used by the space list too.
- `workers/api/src/store.ts`: the SQL of the above; `mayShare(a, by)` (owner or Admin of the owning space, read in the statement) used by `makeInvite`, `revokeInvite`, `removeGrant`, and by `inviteOf`/`acceptInvite` with `invites.created_by`, so an invite stays usable only while its maker may still share the page. `addIdentity` gains four statements (see criterion 4).
- `workers/api/src/app-react.ts`: `GET /_api/spaces`, `POST /_api/spaces/make`; `space` (query on the GETs, body on the POSTs) passed to the capabilities.
- `scripts/smoke` and `workers/api/smoke-test/smoke.test.mjs`: one step (the space routes refuse no session, a foreign Origin and a key); `workers/api/README.md`: Spaces section.
- Tests: new `workers/api/test/app-spaces.test.ts` (17 tests); a describe "the account join carries spaces" in `page-roles.test.ts` (beside the other join test); `rollback.test.ts` lists `0027_space_limit.sql` (the only edit to an existing test's expectations).

## Acceptance criteria
1. "a person makes a space and works in it" (`app-spaces.test.ts`): make, list as admin, folder, copy a template in (restricted although the person's New pages is public; owner = the space), file, pin, list pages and folders, read the page; the personal pages and folders JSON is byte for byte what it was; the page counts for the space and not for the person.
2. "a person who is not a member" (15 routes, real ids vs ids that do not exist, byte for byte equal) and "role by role" (every route per role; refusals compared byte for byte with the unknown answer; archived, founder take-down and suspended creator; page invites) and "one space, another space and the personal space are kept apart".
3. "making a space is capped": the fourth is `429 limit_reached` "you have made 3 spaces your account may make, so nothing was made"; `limit_spaces = 4` allows a fourth and refuses a fifth; four creates at once on an account with two spaces make exactly one; 20 memberships refuse with words that say so.
4. Join test: absorbed account's memberships and created spaces move; survivor keeps the higher role (4 shapes plus an unknown role string), no duplicate row, nothing names the absorbed account, other people's rows and a space neither belonged to are untouched.
5. Commands (all in this worktree): `npm run check` pass; `npm run lint:react` pass; `scripts/deploy-guard` ok; `npx vitest run --project workers`: 62 files, 1592 tests, all pass; `npx vitest run --project smoke`: 55 pass; `npx vitest run --project view`: 15 files pass, 444 tests, 1 failure `sdk.test.mjs` (`@ui-sdk/web` missing in a worktree, the known environment matter). `npm run build:app` is run by the test setup (built). Browser tests were not run (no playwright install; no screen was added).

## Threat model, point by point
- *Non-member gets the unknown answer for every route with the space, its pages or folders*: "a person who is not a member": 14 byte-for-byte comparisons against a random space/page/folder id, plus the bulk bar's per-page code, plus the same pages and folders named with no space; nothing changed in the database. A space the person is in but may not use (role too low, creator suspended for a non-Admin) answers with the same bytes.
- *Role table*: Viewer cannot make/rename/delete a folder, file, copy in, change visibility or visitors, archive, put back, share; Contributor cannot archive, put back or share; Admin can (second Admin in the test world). Refusals for a page are `noSuchArtifact`, for the space-level ones `noSuchSpace`, both the unknown answers (choice below). A page that is not shown (archived, founder-taken-down, creator suspended) is unknown to Viewers and Contributors on read, pin, visibility, filing and in the list and a folder's page count; an Admin still reads, files and puts it back; the founder's take-down is not undone (409).
- *Ids from another space or the personal space*: both directions, on move (pages, folders, target), make (parent), rename, delete, pin, visibility, read, take-down, bulk: refused, and a snapshot of folders, page_folders, page_pins, artifacts and links is identical before and after.
- *Personal space*: unchanged answers (existing suites pass untouched; a test of folders, filing, pins, visibility, a grantee). A `spaces` row with an account's id gives nothing to anyone, its own person included; `createSpace` refuses an account's id.
- *createMySpace*: fresh `crypto.randomUUID()`, `NOT EXISTS accounts` in the writing statement; both caps are in the first statement of one batch; the second statement writes the Admin row only if the first wrote the space (race test).
- *Limits*: a copy into a space is counted by `guardSql` with `owner = space` (the space's `limit_pages`, words without a number); the person's own `limit_pages = 1` is unaffected and vice versa; 200 folders per space.
- *Join*: criterion 4. It adds no role: the survivor gets a role only where the absorbed account had one, and keeps the higher.
- *Nothing in speck.page, keys, MCP, `/v1`*: no change there; the whole suite passes. The only SQL change on a shared path is `mayShare` in the invite statements (equal to `a.owner = by` for a personal page) and the new optional parameters of `listMine`/`listFolders`.
- *No account id or sign-in name of another member*: "no account id or sign-in name": every answer recorded in the file (over 20 per run, all roles and a non-member) contains no account id of any person and no `login-of-` name.

## Choices I made
- Insufficient role for a space-level action (a Viewer making a folder) is the same "no such space" a non-member gets, not a distinct refusal: the strictest reading of the threat model, and the app knows its role from `GET /_api/spaces`. A page-level refusal is the existing unknown-page answer.
- `space` is the space's id only: naming one's own account id, or an id that is also an account's, is "no such space".
- Space names: a folder's name rules (1 to 60, no control or invisible character), words say "space"; duplicates are allowed. The 200-folder cap is per space.
- Created-spaces cap counts `spaces.created_by` (the join moves it, so a survivor may exceed 3 after absorbing); the 20-membership cap counts `space_members`.
- `copyTemplate` in a space: `visibility` may be left out or `restricted`; `public` (and `visitorsCanChange`) are refused with words, rather than silently made private.
- A space whose creator is suspended: Viewers and Contributors get the unknown answer for the space itself (lists, folders, `GET /_api/spaces` leaves it out); Admins keep it (they keep `manage`, as S1 decided).
- Admin invites: kept the existing invite tables and made "maker may still share" a condition read at accept time, instead of recording the space.
- `listFolders` page counts, `listMine` and `readMyPage` hide a page that is not shown from a Viewer and a Contributor; the same count for an Admin includes archived pages.

## Not done, uncertain, left for later builds
- Not done: moving pages between spaces, invites to a space and members, the public-pages setting (turning it off does not yet make public pages private), rename/delete of a space, MCP/`/v1`, `whoami`, any screen (as the contract says). A page's pin of the absorbed account (`page_pins.owner`) is not moved by the join (the contract named memberships and creator only).
- Known window, as S-2 of T-0209: a role read just before a write (filing, pin, visibility) is not re-checked inside the writing statement, except for invites (`mayShare` is) and the creation caps. A member removed in between writes once.
- A Contributor-masked `readMyPage` still shows `visitorsCanChange` (they may change it); the public address stays masked for them, as for a grantee.
- Browser tests and the full `view` project's `sdk.test.mjs` were not run/pass here.
