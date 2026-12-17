---
task: T-0169
author: worker
---

## Summary
R-0024 I3 is built: a person who was given access to private pages finds them under a third tab on the Pages screen, **Shared with me**, and their agent finds the same pages with `list_artifacts` / `GET /v1/artifacts` and `scope: "shared"`. The list is read from the caller's own grants and shows only title, role and the owner's chosen name. No migration, no change to build 1's rule.

## What was built
- `packages/core/src/store.ts`, `workers/api/src/store.ts`: `listShared({account, words, before, limit})`, one query over the caller's own `page_grants` rows (the only account bound is the caller's), joined to the page, its current version and the owner's display name. A row needs a live link (so not archived and not taken down), an owner who is not suspended, an owner who is not the caller, and no `e2e` page. Same title search (`instr`) and cursor as the other lists.
- `packages/core/src/capabilities.ts`: `scopeOf` (`"mine"` default, `"shared"`, anything else `invalid_request`); `listArtifacts` takes `scope`, with `"shared"` answering `{artifacts: [{artifactId, title, createdAt, updatedAt, currentVersion, role, owner: {name}}], next}` and refusing `accountId` / `all` with it (400 for the founder key, the unknown route for anyone else); `listMyPages` takes `scope: "shared"` and answers `{shared: true, pages: [{artifactId, title, createdAt, updatedAt, versions, role, owner: {name}}], next}`. Without `scope` both are unchanged.
- `workers/api/src/http.ts`, `mcp.ts`: `scope` on `GET /v1/artifacts` and on `list_artifacts`, one sentence added to the tool's description and a `scope` field in its schema. `workers/api/src/app-react.ts`: `GET /_api/pages?scope=shared` passes `scope` to `listMyPages`; the default answer is as before.
- React: `routes/pages.tsx` (third tab, `SharedCard`, empty text, search kept inside the tab), `lib/api.ts` (`getSharedPages`).
- Tests: `workers/api/test/shared-with-me.test.ts` (8 tests), the main path added to `workers/view/browser-test/page-invites-react.test.mjs`.
- `workers/api/README.md`: `scope` in the route table, the tool list and "Listing pages", and a section "Shared with me on the Pages screen".

## Decisions where the contract left a choice
- **The tab's address is `/pages?tab=shared`.** Published and Archived have no address (they are local state in `pages.tsx`); I did not change that. Only the new tab is in the address (so a reload stays on it); choosing Published or Archived while on it goes back to `/pages` (keeping `?q=`). No `SCREENS` / `HOP_ADDRESSES` entry was needed (same path, `/pages`).
- **The tab shows when the person has at least one shared page or the address is `?tab=shared`.** The count follows the same search as the other tabs (as theirs do), so a search that matches no shared page hides the tab unless the person is on it. A failed read of the shared list is an empty list, so it can never break the Pages screen.
- **Search works within the tab**: `?q=` is sent as `query` to both lists, the same search box.
- **In the tab**, folder cards, the path, "New folder", the Pinned strip, ticks and the bulk bar are not drawn, and ticked items are ignored while on it.
- **A card with no chosen owner name says "Shared with you"** (as the page view does); the role words are "Can view" / "Can edit" (the page view says "Can view and comment"; the contract asked for Can view).
- **`currentVersion` in the agent entry is the page's version count** (versions are numbered from 1 without gaps), so it is the same number `get_artifact` gives.
- **A key that is no person's** (`founder`, house keys) asking for `scope: "shared"` gets an empty list.
- **No smoke step.** The smoke has no second signed-in account, so it cannot make a grant (as T-0168's smoke notes); the rules are in the workers project.

## Threat model
1. **A page the account may no longer see.** `shared-with-me.test.ts` "a removed grant, an archived page, a page taken down by the founder and a suspended owner's page are each absent…": each case is checked over HTTP and in the app's list, and the page returns when the owner puts it back / the suspension ends. The query reads the grant row each time; nothing is cached.
2. **More than the grant gives.** "an entry holds the title, the role, the owner's chosen name…": the exact key set of an entry (agent and app), and the text of the HTTP, MCP and app answers holds none of the owner's account id, login or key, the other grantee's id, login or name, the link id or hash, `createdBy`, folder, pin or `openUrl`; an owner with no name is `{name: null}`. The entry's title and version agree with a view grantee's `get_artifact`.
3. **Another account's list.** "accountId and all do not combine with scope shared": founder key 400, any other caller 404, the founder key's own list is empty. The store takes only the caller's account; the app route has no parameter for an account.
4. **Existing lists change.** "without scope, or with "mine", the list is today's": byte-identical to no scope, exact key set unchanged, the owner's list holds her three pages and none of Gus's; "the list for the app" shows the default `/_api/pages` of a grantee holds only their own page. The whole workers project passes with no expectation changed.
5. **Manager controls in the tab.** `SharedCard` has no ticks, menu, folder, pin, archive or visibility control (the browser test asserts no button on the card). "a grantee still cannot take down, change visibility or share…": take-down over HTTP and the app's visibility and take-down routes refuse a grantee (build 1).

## Acceptance criteria
1. A view grant and an edit grant listed with roles, opened, found by the agent: the browser test (Gus under Shared with me: "Dana's page", "Can view", reload stays, the card opens the page) and "lists both granted pages with their roles…" (HTTP and MCP, the same bytes) plus the app list test with a view and an edit grant. The browser test uses a view grant; the edit role is shown by the workers tests.
2. A removed grant drops out on reload: the browser test (after the owner removes Gus, `/pages?tab=shared` says "Nothing is shared with you") and the removed-grant case in threat 1.
3. Today's lists unchanged: the full workers project passes with no changed expectation.
4. Nothing shared means the screen as today: the tab is not drawn without a shared page or `?tab=shared`; the existing browser tests (pins, folders, bulk, app) pass.
5. The commands below.

## Existing test expectations changed
None.

## Verification (commands run in the worktree)
- `npx tsc --noEmit -p .`: no output (pass). `npx tsc -p workers/api/app/tsconfig.json`: no output (pass).
- `npm run lint:react`: no output after the command line (pass). `npm run build:app`: built.
- `npx vitest run --project workers`: 57 files, 1458 tests passed (includes `shared-with-me.test.ts`, 8).
- `npx vitest run --project smoke`: 1 file, 55 tests passed.
- `npx vitest run --config vitest.browser.config.ts page-invites-react`: 1 passed. `… pins-react folders-react bulk-react app-react`: 4 files, 36 tests passed. This session's Chromium is older than CI's, so these are a rough check; CI is the browser check.
- `scripts/work-check lint`: `work-check: 165 task(s) ok`.

## Not verified or left out
- Not built, as the contract says: organizations, a left rail, "Remove me", notifications, sorting, pictures on the cards.
- The edit role in the tab was not driven in a browser (only the view role); it is covered in the workers tests.
- No test of the narrow layout of the third tab; the tab list wraps as the other two do.
