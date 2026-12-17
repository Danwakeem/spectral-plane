---
task: T-0169
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: c465fb5f7eaac01c0605a506262964907d68f39c
verdict: pass-with-notes
---

# T-0169 verification

One round. The risk is `boundary` (what a list may show). I reviewed `git diff 0dcfbb4...c465fb5` on branch `t-0169-shared-with-me`; `0dcfbb4c3b0d1acf563332363031f7e020ea91b8` is the merge base with `origin/main`. I read the contract and its threat model before `result.md`, then the whole diff: `capabilities.ts`, both `store.ts` files, `http.ts`, `mcp.ts`, `app-react.ts`, `lib/api.ts`, `routes/pages.tsx`, the README, the new workers test and the browser test. I also read build 1's `roleOf` (`capabilities.ts:221-241`) and `grantOf` / `SHOWN` (`workers/api/src/store.ts:36-38, 104-105`) to compare the new query with the rule it must match. The only tracked file I changed is this one.

My own probes are a scratch vitest file in the workers project, `zz-review-probe-t0169.test.ts`, with 3 cases. I ran it and then moved it out of the worktree to `$TMPDIR/spectral-plane/T-0169/`. It acts as an owner, two grantees and a stranger (keys and sessions), the founder key, the house key `test` and the `e2e` key, over HTTP, MCP and `/_api/`.

## The store query (read, then probed)

`listShared` (`workers/api/src/store.ts:439-463`) binds one account, the caller's (`?1`), and reads the role through `grantOf("a.id", "?1")`: the caller's own `page_grants` row by its whole key, `grantee_kind = 'account'` only. It keeps a row only when:
- the role is `view` or `edit` (SQL `IN`, then `grantRole` again in TypeScript);
- `a.owner <> ?1` and the `JOIN accounts oa ON oa.id = a.owner` drops pages with no owner (house pages);
- `a.created_by <> 'e2e'`;
- `oa.suspended_at IS NULL`;
- a link with `revoked_at IS NULL` exists (archive and take-down both revoke it).

That is `roleOf`'s rule for a grantee (steps 3, 5 and 7) evaluated in SQL, and the same "shown" test as `SHOWN`. Nothing is cached: each call reads the grant row.

Probe results (all assertions passed):
- Gus holds grants on: a live page of Dana's (`view`), a page Dana owns but `e2e` made, a row with `grantee_kind = 'org'` and Gus's id, a row with role `manage`, his own page, a house page (no owner), and an `e2e` house page. Sam holds a grant on another of Dana's pages. **Gus's shared list is exactly the one live page**, over HTTP and in `/_api/pages?scope=shared`. Sam's is exactly his one page. Gus's default list is exactly his own page, once.
- `/_api/pages?scope=shared&accountId=<Sam>&account=<Sam>` as Gus: Gus's own list. The app route has no way to name an account.
- The house key `test`, the `e2e` key and the founder key with `scope=shared`: `200 {"artifacts":[],"next":null}`.
- A suspended grantee: `401` over HTTP and `401` on `/_api/` (no list at all).
- `scope=shared` with `all=true` or `accountId`: a personal key gets `404 {"error":{"code":"not_found","message":"no such route"}}` over HTTP and the same error object over MCP; the founder key gets `400 invalid_request` "accountId and all cannot be combined with scope \"shared\"" over both. `scope: ["shared"]` (MCP) and `scope=SHARED` (HTTP) are refused. `scope=mine&accountId=` still works for the founder.
- After the owner revises (v2) and restores v1 (v3), the entry says `currentVersion: 3`, `title` the current title, and the view grantee's `GET /v1/artifacts/<id>` says `version: 3` with the same title.

## Acceptance criteria

1. **A view grant and an edit grant, listed with roles, opened, found by the agent: pass.**
   - Workers tests: `shared-with-me.test.ts` "lists both granted pages with their roles…" (HTTP and MCP give equal bodies: `{Plan: view, Budget: edit}`, owner `{name: "Dana"}`), and "the list for the app" (`/_api/pages?scope=shared` holds both, with roles and owner names). Both pass in my full run.
   - Browser: `page-invites-react.test.mjs` now opens the tab, sees "Dana’s page" and "Can view", reloads on `/pages?tab=shared`, and opens the page. It passed here as a rough check (`1 passed`); CI is the real check. The edit role is drawn by the same `Badge` branch (`role === "edit" ? "Can edit" : "Can view"`) and was not driven in a browser.
2. **A removed grant drops out on reload: pass.** The workers test deletes the grant and both lists lose the page on the next call. The browser test shows "Nothing is shared with you" on `/pages?tab=shared` after the owner removes Gus. The query reads the grant row on every call.
3. **Today's lists unchanged without `scope`: pass.** `git diff origin/main...HEAD -- workers/api/test workers/api/smoke-test` adds only `shared-with-me.test.ts`. The only removed line in the browser test is a header comment that was reworded. No expectation changed, and the full workers project passes. In the code, the `scope === "shared"` branch returns before the existing code in both `listArtifacts` and `listMyPages`; with no `scope`, `scopeOf` gives `"mine"` and the old path runs unchanged. The `/_api/pages` default answer is still `pages.map(pageOf)`. The worker's test checks `?scope=mine` is byte-identical to no scope; my probe checks the MCP default entry's key set is unchanged.
4. **A person with nothing shared sees the Pages screen as today: pass.** The trigger renders only when `shared.length > 0 || onShared` (`pages.tsx`). Every other change in the screen is guarded by `onShared`, which is false without `?tab=shared`; `ticked` is unchanged then. The Published and Archived tabs keep their local state (`local`), as before. The existing pins, folders, bulk and app browser tests are untouched. One extra fetch (`/_api/pages?scope=shared`) is made on each load; a failed one is an empty list, so it cannot break the screen.
5. **Commands: pass** (below).

## Threat model

1. **A page the account may no longer see: holds.** Removed grant, archived page, founder take-down and suspended owner: the worker's test checks each over HTTP and `/_api/`, and that the page returns when it is over. My probe adds `e2e`-made pages, house pages, an `org`-kind row, an unknown role, a grant on one's own page and someone else's grants: none is listed.
2. **More than the grant reveals: holds.** The entry is built field by field (`sharedOf`, and the inline map in `listMyPages`): `artifactId, title, createdAt, updatedAt, currentVersion|versions, role, owner: {name}`. The store row has no other columns. The app route passes the core's shared rows as they are. The worker's test checks the exact key sets and that the HTTP, MCP and app texts hold no owner id, login or key, no other grantee's id, login or name, no link id or hash, no `createdBy`, folder, pin, `openUrl` or `viewUrl`. My probe saw the same key set. The owner's display name is what the page view (T-0168) already shows a grantee.
3. **Another account's list: holds.** The store takes only `account`, which the core sets from `ctx.principal.account` (keys) or the session's principal (app). `accountId` / `all` with `scope=shared` are refused (founder 400, others the unknown route), identically over HTTP and MCP (my probe). No app parameter selects an account.
4. **Existing lists change: holds.** See criterion 3. A granted page is not in the grantee's "mine" (worker's test and my probe); an owned page is never in "shared" (`a.owner <> ?1`, and my probe with a self-grant).
5. **Manager controls in the tab: holds.** `SharedCard` is a title link, the owner line and a badge; no tick, menu, pin, folder, archive or visibility control. On the tab, the New folder button, the folder path, folder cards, the Pinned strip and the bulk bar are not drawn, and `ticked` is empty. The browser test counts no button on the card. The server refuses a grantee's take-down (404) as before.

## Other checks

- **AP-009:** the only authorization added is in `capabilities.ts` (`scopeOf`, the `accountId`/`all` refusal, the empty answer for a key with no account). `http.ts`, `mcp.ts` and `app-react.ts` only pass `scope` through.
- **HTTP and MCP answer the same:** equal bodies for the list (worker's test) and equal error objects for every refusal I tried (probe).
- **FDN-027:** no `useEffect`, no timers in the diff; `useNavigate` in event handlers only. `npm run lint:react` passes.
- **Tab position and address:** after Archived; `?tab=shared` survives a reload (browser test). Choosing Published or Archived from it navigates back to `/pages`, keeping `?q=`.
- **README:** the route table, the MCP tool list, a `scope` paragraph in "Listing pages" and a "Shared with me on the Pages screen" section. They match the behaviour I saw, including the empty list for keys that are no person's and the 400/404 split.

## Blocking findings

None.

## Suggestions (not blocking)

1. **The query scans every page.** `WHERE (SELECT pg.role … ) IN ('view','edit')` is a correlated subquery tested against each `artifacts` row joined to its version, so it cannot start from the `page_grants_grantee` index. Every Pages load now runs it (the app fetches the shared list for everyone). Fine at today's size; if pages grow, drive it from `page_grants` (`FROM page_grants pg JOIN artifacts a ON a.id = pg.artifact_id WHERE pg.grantee_kind = 'account' AND pg.grantee_id = ?1 …`), which gives the same rows.
2. **The threat-5 test is weak.** Its `/_api/pages/visibility` and `/take-down` posts use `csrf: "x"`, so the refusal may be the form token rather than the role. Build 1's own tests cover the role refusal; this test adds little.
3. **`?scope=` (empty) is now `400`** over HTTP where an unknown, empty parameter used to be ignored. No real client sends it.
4. **A search that matches no shared page hides the tab** unless the person is on it (documented in `result.md`). Acceptable; the count follows the search as the other tabs' counts do.
5. **The edit role is not driven in a browser**; only its rule and the app list are tested. It is one branch of the same badge.

## Commands

- `npm run build:app`: `✓ built in 460ms`.
- `npx tsc --noEmit -p .`: exit 0, no output.
- `npm run lint:react`: exit 0, no output.
- `npx vitest run --project workers` (full): `Test Files 57 passed (57)`, `Tests 1458 passed (1458)`.
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`.
- `scripts/work-check lint`: `work-check: 165 task(s) ok`.
- My probe file (not committed): 3 probe cases passed; a 4th is a deliberate failing assertion that only prints the probe notes.
- `npx vitest run --config vitest.browser.config.ts page-invites-react`: `Tests 1 passed (1)`. Rough check only (this session's Chromium is older than CI's); CI is the browser check.
