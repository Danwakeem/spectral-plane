---
task: T-0118
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: d0d5318915e59820aab2012ccef5eb16e0768394
verdict: pass-with-notes
---

# T-0118 verification

Round 1 (HEAD dad79ca, one commit on 1180e08; round 2 is at the end). The risk is `boundary`. I read the contract, `result.md` and its ten screenshots, and the whole diff. I ran every suite myself in this worktree. I also wrote three probes of my own (scratch, under `$TMPDIR/spectral-plane/T-0118-review/`), which drive the real Worker under `wrangler dev` (`browser-test/stack.mjs`) and Chromium with two and three signed-in accounts. Nothing blocks. The notes are suggestions. The first one should be fixed in round 2 because the fix is small.

## 1. Checks on this head (run by me)

| Command | Result |
| --- | --- |
| `node_modules` present; `@dnd-kit/core` 6.3.1 is pinned exactly in `workers/api/app/package.json`; the lockfile has core 6.3.1, accessibility 3.1.1 and utilities 3.2.2, all `"license": "MIT"` (also in the installed `package.json`); `npm ls` shows one copy | ok |
| `npm run build:app`, `npm run check`, `npm run lint:react` | clean |
| `npx vitest run --project workers` (full; the worker had not re-run it after the last edit) | 41 files, 1203 passed |
| `npx vitest run --project view` | 15 files, 431 passed |
| `npx vitest run --project smoke` | 183 passed (505 s under load) |
| `npm run test:browser` (full) | 25 files, 290 passed, 3 skipped |
| `folders-react.test.mjs` alone, 8 runs in a row | 8 of 8 passed (12/12 each). With the full suite run, the keyboard test passed 9 of 9 times. |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/work-check lint` | 111 tasks ok |
| Do the tests bite? I removed `owned.length !== pageIds.length` and the check that `to` is one of mine in `moveMyItems` | the stranger test fails; restored |
| Do the tests bite? I disabled the cycle check (`isWithin`) and the delete's list of contents | 2 tests fail; restored. The delete clash test still passes without the capability check because the unique index refuses it too (409, other words). |

## 2. Acceptance criteria

1. **Pass.** In Chromium against the real Worker, by my probe and the worker's test: make, nest, rename, delete, open, breadcrumb, Back, reload. Mouse drag onto a folder and onto a crumb. Keyboard only, from the grip button, including a folder carried over another folder. Bulk move by the bar and by drag. Move to…. Long-press at 390 px.
2. **Pass.** Every rule lives in `capabilities.ts` (`listMyFolders` … `moveMyItems`). The `/_api/folders…` cases in `app-react.ts` only pass `token`, `csrf` and body fields through. The store adds a second owner check in SQL, and a unique name index.
3. **Pass.** In my probe a folder held a page with v2 and a comment, an archived page and a page the founder removed. I deleted the folder, then compared every row keyed by those pages in every table (artifacts, versions, links, takedowns, comments, screenshots and the rest) before and after: identical. The live page is still served with v2, and the other two still answer 404.
4. **Pass.** No policy string changed (diff grep). No `securitypolicyviolation` and no console CSP message during mouse, keyboard and touch drags. `lint:react` is clean, and the diff adds no effect hook, timer, `style=` or `dangerouslySetInnerHTML`. dnd-kit's touch delay is only a library option (`activationConstraint: { delay: 250 }`). The `setTimeout` is inside `@dnd-kit/core` (`core.esm.js:1460`), not in our code.
5. **Pass.** The diff does not touch `workers/view/src`, `mcp.ts`, `http.ts`, `view.ts`, `screenshot.ts`, `infra/` or the governance files. Nothing in them names folders. `view` passes untouched.
6. **Pass.** See §1.
7. **Pass, with a note** on two of the screenshots (S5).

## 3. Authorization: two accounts against the real Worker

Account A used account B's ids and fresh random ids on every route: rename, delete, make with `parentId`, move with B's folder as `to`, as a source, as a source in a mixed list with one of A's, as source and target at once, B's child folder, B's page and a house page as a source, alone, mixed, to the top, and together with a folder. Each answer was byte-for-byte equal to the answer for an unknown id (16 pairs). A snapshot of `folders`, `page_folders`, `artifacts` and `takedowns` was unchanged afterwards. A's folder and page lists hold nothing of B's. `/pages?folder=<B's folder id>` in A's browser shows "That folder is not among yours." and none of B's names. Every route refused no session (401), and refused the house key, a publish key and the founder key in `Authorization` (403) with nothing changed. The same paths on the API host are 404. A suspended account gets 401 on `/_api/folders`. A join adds an identity to the existing account and moves no page. Folders key on `session.accountId`, which is the same `principal.account` that `listMyPages` uses, so they follow a person across sign-in methods. I checked this in code only; I did not drive a Google join.

## 4. Integrity

- Cycles: into itself, into a child, into a grandchild, and two in one call where one goes into the other are all refused with 400, changing nothing.
- Depth 8 is made and depth 9 is refused. A move to depth 8 works and a move to depth 9 is refused. 200 folders are made and the 201st is refused (another account is unaffected). A move of 100 pages works. A move of 101 is refused and changes nothing. Names: 60 characters ok and 61 refused; RLM, RLO, a ZWJ emoji and NBSP-only are refused; Arabic is accepted and drawn as text in the breadcrumb; markup is drawn as text.
- A folder with 100 pages shows all 100 cards; the client pages through the list.
- Archived and founder-removed pages can sit in a folder. A founder put-back keeps the page in its folder. The owner's put-back of a founder-removed page is still 409 `taken_down_by_founder`.
- Tabs count the current place ("Published 1 | Archived 1" in a folder, the top level separately).

## 5. Blocking findings

None.

## 6. Suggestions

**S1 (fix in round 2; small). Two moves at once can form a cycle, and once one exists the person cannot move out of it.** This is the gap the worker admitted, and it is easy to hit. Two `POST /_api/folders/move` requests sent at once (X into Y, Y into X) formed a cycle on the first try (`probe-api.mjs`, `probe-2.mjs`). Listing, the breadcrumb, the picker and search all terminate (the walks are bounded). The breadcrumb and the search's "In …" label repeat "ry0 / rx0 / …" about 60 times. The cycled folders and their pages vanish from the top level. The bigger problem is that there is no way out:
- **Move to the top level fails.** Moving X or Y to the top level, or into another folder, is refused 429 "folders go at most 8 levels deep" (`capabilities.ts:229`): `heightOf` on a cycle runs to its bound and reads as too tall.
- **Deleting both leaves the pages hidden.** Deleting Y turns X into its own parent (`store.ts` `deleteFolder`: `parent_id = (parent of the deleted folder)`). Deleting X then leaves the page's `page_folders` row pointing at a folder that no longer exists. The page is still live at its link but no longer on the Pages screen. Only search finds it, and the label there says "In Pages".

A person with one tab is unlikely to send two such moves at once. It does not touch a boundary, so it does not block at this stage. Suggested fixes:
- (a) Make the folder `UPDATE` in `moveItems` refuse in SQL when `to` lies within a moved folder: a recursive CTE over `parent_id` from `?4`, bounded. Then the check and the write are one statement.
- (b) Allow a move to the top level whatever `heightOf` says, or bound `heightOf` with a visited set.
- (c) In `deleteFolder`, never set a folder's parent to itself.

**S2. Search drops the folder.** A search from inside a folder drops `?folder=` (the GET form has only `q`). "Clear" then returns to the top level, not to the folder. This is harmless.

**S3. The bodies of `moveItems` and `deleteFolder` swallow every exception as `"exists"`.** A D1 outage on a move or delete therefore answers 409 "a folder with that name is in that place already" instead of 503. Nothing changes (a batch is one transaction), but the words are wrong.

**S4. Races in the SQL return 200 having done nothing.** A move into a folder that is deleted in the same instant answers 200 but moves nothing, because the guarded `UPDATE` and `INSERT` match no rows. A make into a folder being moved can exceed depth 8 (bounded walks keep this harmless). One user, so this is a note only.

**S5. Two screenshots do not show what their names say.** `folders-phone-light-arcade.png` is byte-identical to `folders-phone-light.png` (same md5), so the arcade theme was not applied. `folders-phone-dark.png` was taken mid-transition: the header menu and the bar's "Clear" are not drawn. My own dark phone shot of the same bar shows "Clear" correctly (computed colour `rgb(244,238,252)`). The light and dark screenshots the contract asks for are there, and the desktop ones are good.

**S6. Notes on behaviour I checked and kept.** A mouse drag released on the same card, or on empty space, opened no tab. I checked this because dnd-kit only `stopPropagation`s the click, and the card's link is a native `<a target=_blank>`. In practice the click never reaches it. Enter on a card's link opens the page: the keyboard sensor starts only from the grip button. A tap at 390 px still opens a page. A drag of a folder released on itself does not open the folder.

## 7. Changed assertions (item 5 of the brief)

- **`folderId` in the exact key lists** (`app-react.test.ts:245`, `my-pages.test.ts:467`): the contract asks the list to gain each page's folder. The assertions still pin the exact shape, so their intent is kept.
- **`rollback.test.ts`**: the migration list gains `0020_folders.sql`. The migration is add-only: two new tables and two indexes, and no existing table is altered. The test's column checks still pass.
- **"A page removed by the founder key … no menu"** (`app-react.test.mjs:249`): it now has a menu holding only "Move to…". The test still counts 0 Restore, 0 Archive and 0 links. Against the real Worker the owner's put-back of such a page answers 409 `taken_down_by_founder`. Moving it changes no row of the page. The intent (the owner cannot restore or archive it) is kept.
- **`errorAnswer`**: it now maps `limit_reached` to 429 (it was the default 400) and passes words for `conflict`. No existing route that asks for words returns either code, so no existing answer changes.

## 8. Smoke step

The new `scripts/smoke` block sends GET `/_api/folders` and POSTs `{}` to each folder route. It has no session, only a stranger's Origin and a fake `Authorization`. It creates nothing and touches no e2e page or folder. It expects 401, 403 and 403 in fixed JSON, which is what the local Worker answers. It has six failing harness cases and one passing line. I did not run it against production (no deploy; T-0117 will be merged first and this will be rebuilt on it).

## Round 2

There are two heads. First, 5c0d72f, one commit on f5d182e (with T-0116 and T-0117). Then the same commit on the new main, d0d5318, one commit on 91a51c2 (with T-0115). `git diff f5d182e 5c0d72f | git patch-id` and `git diff origin/main HEAD | git patch-id` are both `e515ddbad4f961d6e01d24db94558d30bd13c04a`; with `--stable` both are `e9c88492…`. I compared the round-1 patch (`git diff 1180e08 dad79ca`) with the round-2 one. Only the fixes below, their tests, README and DESIGN text, `result.md` and two retaken screenshots changed.

### What changed

- **S1a.** `moveItems` now begins its D1 batch with a statement that walks up from the target (bounded recursive CTE, at most 16 steps). That statement fails (`json('cycle')`) if the walk meets a moved folder, which rolls back the whole batch. The folder `UPDATE` carries the same guard. The capability answers 400 `invalid_request`.
- **S1b.** A move to the top level is never refused for depth. `heightOf` ignores a folder it meets twice.
- **S1c.** `deleteFolder` sends contents to the parent only if that parent is the owner's folder, is not the deleted folder itself, and does not sit inside it. Otherwise the contents go to the top level. The page rows are rewritten first, then the folders, then the folder is deleted. The batch writes only `page_folders` and `folders`.
- **S1d.** `listMine` joins `folders`, so a page whose folder row is missing reads `folderId: null` and lists at the top level.
- **S2.** The search form carries a hidden `folder` field.
- **S3.** The store maps only the cycle error and the unique-index error. It rethrows anything else, and the capability answers 503 `unavailable`.
- **S5.** The two phone screenshots were retaken through the Appearance menu. The `requestAnimationFrame` that waits for two frames is in test code only.

### What I probed (5c0d72f, real Worker under `wrangler dev`, Chromium)

- **Races.** I ran 60 two-way `Promise.all` races (X into Y and Y into X): every one answered 200/400 and none made a loop. I also ran 20 three-way races (X into Y, Y into Z, Z into X): all answered 200/200/400, again with no loop. The listing still answers. In round 1 a loop formed on the first try.
- **Ownership is unchanged.** On 11 shapes, another account's folder or page answered byte-for-byte like an unknown id. The shapes: rename, delete, make into a parent, move with their id as target, as source, or both, and their page alone, in a mixed list, or to the top. Nothing in `folders` or `page_folders` changed.
- **Delete.** I re-ran my round-1 delete probe on a live page (v2, one comment), an archived page and a page the founder removed. Every row keyed by those pages, in every table, is identical before and after the delete. The live page is still served with v2. The other two still answer 404. The owner's put-back of the founder-removed page is still 409. A founder put-back keeps the page in its folder.
- **S2.** A search from inside a folder keeps `?folder=` in the address, and Clear returns to that folder.
- **S5.** Both retaken screenshots are right now. `folders-phone-dark.png` shows the header and the bar's Clear. `folders-phone-light-arcade.png` is arcade.
- **The new tests bite.** I removed each fix (keeping the SQL's bindings) and ran `folders.test.ts`, then restored the files. With S1a off, the two "a" tests fail. With S1b, S1c or S1d off, its one test fails. The worktree is clean afterwards.
- **Overlap with T-0116 and T-0117.** They share `scripts/smoke`, `smoke.test.mjs` and the README with this commit. Smoke passes with all three. `0020` is still the next migration.
- **T-0115.** It changed `package.json` (the lint file list), the app's `eslint.config.js`, `wrangler.jsonc` (`keep_names: false`), `mcp.ts`, `page-preview.html` and the new comment library. None of those overlap this commit except `workers/api/README.md`, which needed no conflict resolution. The folder code depends on no class or function name: store errors are matched by message, and dnd-kit is in the Vite bundle, not the Worker. The folder browser tests pass on d0d5318 under the `wrangler dev` config with `keep_names: false`. `lint:react` passes with the new file list.

### Counts

| Command | 5c0d72f | d0d5318 |
| --- | --- | --- |
| `npm run build:app` | builds | builds |
| `npm run check`, `npm run lint:react` | clean | clean |
| `npx vitest run --project workers` | 41 files, 1209 passed | 41 files, 1210 passed |
| `npx vitest run --project view` | 15 files, 432 passed | not re-run (the coordinator did not ask) |
| `npx vitest run --project smoke` (alone) | 185 passed | 185 passed |
| `npm run test:browser` | 26 files, 301 passed, 3 skipped | 27 files, 303 passed, 3 skipped |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed | 560 passed, 0 failed |
| `scripts/work-check lint` | 113 tasks ok | 114 tasks ok |

### Verdict

**pass-with-notes.** Every acceptance criterion holds on d0d5318. S1, S2, S3 and S5 are fixed and proven. Nothing blocks. The remaining notes are S4 (a racing move into a folder deleted at that instant answers 200 having moved nothing) and the round-1 caveats: there is no Google join test, and the smoke has not been run against production. They are suggestions only.
