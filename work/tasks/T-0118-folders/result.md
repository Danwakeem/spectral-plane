# T-0118 result

## What was built

- **Data** (`workers/api/migrations/0020_folders.sql`, add-only): table `folders (id, owner, name, parent_id, created_at)` with a unique index on (owner, parent, name, ignoring case), and table `page_folders (artifact_id PRIMARY KEY, folder_id, owner)`. No existing table or column changed; no foreign keys. The viewer, `resolve`, the MCP and key HTTP adapters, the screenshot code and the smoke's e2e pages never read either table. `listMine` joins `page_folders` (scoped to the caller's owner id) to give each page its `folderId`.
- **Capabilities** (`packages/core/src/capabilities.ts` only): `listMyFolders`, `makeMyFolder`, `renameMyFolder`, `deleteMyFolder`, `moveMyItems`, each `Result<T>`, for the signed-in owner. `MyPage` gains `folderId`. Store methods in `packages/core/src/store.ts` and `workers/api/src/store.ts`: moves, deletes and the per-statement owner checks run in one D1 batch (transaction), so a move is all or nothing and a delete moves contents up in the same transaction as the delete.
- **Routes** (`workers/api/src/app-react.ts`): `GET /_api/folders`, `POST /_api/folders/make|rename|delete|move`, under every existing rule. `GET /_api/pages` carries `folderId`; search (`?query=`) looks at every folder. `errorAnswer` now maps `limit_reached` to 429 and passes the core's fixed words for `conflict` on the routes that ask for words.
- **Screen** (`workers/api/app/src/`): folders as cards before the pages of the place; `/pages?folder=<id>` is the address; breadcrumb; tabs and counts for the place; New folder, Rename, Delete (says contents move up), Move to... (folder-tree picker) in the card menus; tick boxes and a bottom bar ("3 selected", Move to..., Clear); drag with dnd-kit (mouse after 8 px, touch after a 250 ms still press, keyboard through a grip button on each card with an arrow-key jump to the next folder or breadcrumb step); plain-words screen-reader announcements; a refused drop leaves the card where it was and shows the core's reason; a click still opens a page and a drag does not.
- **Smoke** (`scripts/smoke`): every folder route refuses no session, a stranger's Origin and a key, in fixed JSON; six new failing cases and one passing line in `workers/api/smoke-test/smoke.test.mjs`.
- **Docs:** `workers/api/README.md` (new "Folders" section, routes line), `workers/api/DESIGN.md` (folder and drag look, why dnd-kit passes under the policy).

## dnd-kit and the policy (the early spike)

Before building the rest, a throwaway draggable and droppable (mouse and keyboard, with a `DragOverlay`) ran in Chromium against the real Worker under the real shell policy: no `securitypolicyviolation`, no console violation, keyboard announcements worked. dnd-kit and React set `element.style` from script (the CSSOM), which `style-src 'self' 'nonce-...'` does not restrict; only `style=` attributes in markup and `unsafe-inline` are blocked. **No policy string changed anywhere**; the full browser test watches for violations through every drag.

| Package | Version | License |
| --- | --- | --- |
| `@dnd-kit/core` (direct, exact pin in `workers/api/app/package.json`) | 6.3.1 | MIT |
| `@dnd-kit/accessibility` (its dependency) | 3.1.1 | MIT |
| `@dnd-kit/utilities` (its dependency) | 3.2.2 | MIT |

`@dnd-kit/sortable` is not used (nothing is reordered). Lockfile updated by npm.

## Bounds chosen

| What | Bound |
| --- | --- |
| Folder name | 1 to 60 characters after trimming; no control, format, line-separator, surrogate or private-use characters; drawn as text |
| Same name | refused in one place, ignoring case (database index and capability); allowed in different places |
| Depth | 8 levels (top-level folder = level 1) |
| Folders per account | 200 |
| One move | 100 pages and folders together; `POST /_api/folders/move` body up to 8,192 bytes (other routes stay at 2,048) |

A name clash when a move or a delete would put two same-named folders in one place is refused with nothing changed (delete: rename one first); I chose that over silently renaming.

## Acceptance criteria

1. The Objective's last paragraph by mouse, by touch layout and by keyboard alone, in `workers/view/browser-test/folders-react.test.mjs` (12 tests): make, nest, rename, delete; mouse drag onto a folder and onto a breadcrumb step and a folder onto a folder; refused drop; keyboard only (pick up, arrow, drop, Escape, announcements); bulk move by the bar and by dragging one ticked card; Move to... (and the picker disables a folder's own inside); search shows where each hit lives; unknown folder in the address; phone width (no page overflow, every target at least 40 px, a long-press drag by touch events).
2. Every rule is in `capabilities.ts` and tested in `workers/api/test/folders.test.ts` (16 tests); the adapter adds none.
3. Deleting a folder leaves every page live at the same link: tested in workerd (rows, `/v1/artifacts/<id>`) and in the browser (each page served at its link after deletes).
4. No policy string changed; no violation during drag (asserted after each browser test); `npm run lint:react` clean.
5. MCP tool list, key HTTP routes and everything `workers/view` serves unchanged; their tests pass untouched (`--project view` 431 pass; `workers` project: only the two exact-shape assertions of the pages list and the migration list changed, see Deviations).
6. See Commands.
7. This file, the screenshots, the versions, the bounds and the founder steps.

## Commands

| Command | Result |
| --- | --- |
| `npm run check` (both tsc projects) | clean |
| `npm run lint:react` | clean |
| `npm run build:app` | builds |
| `npx vitest run --project workers` | 41 files; 1202 pass, 1 failed (the migration list in `rollback.test.ts`, which I updated for `0020`); after the fix that file passes 9/9 (and `folders`, `my-pages`, `app-react` pass); the rest were not rerun after the one-line edit |
| `npx vitest run --project view` | 15 files, 431 pass |
| `npx vitest run --project smoke` | 1 file, 183 pass (177 before + 6 new) |
| `npx vitest run --config vitest.browser.config.ts` (all) | 25 files, 290 pass, 3 skipped (as before) |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/work-check lint` | 111 tasks ok |

The keyboard browser test was flaky (about 2 in 5 runs) until it pressed the arrow again until the announcement said "over the folder": dnd-kit measures the places a card may go a moment after the pick-up, and a key pressed in that moment does nothing. After that it passed 8 of 8 runs.

## Screenshots

`work/tasks/T-0118-folders/screenshots/`: `folders-desktop-light.png`, `folders-desktop-dark.png`, `folders-desktop-light-inside.png` (inside a folder, breadcrumb), `folders-desktop-light-selected.png` (bulk bar), `folders-desktop-light-move.png` (Move to... picker), `folders-desktop-light-search.png`, `folders-phone-light.png`, `folders-phone-dark.png`, `folders-phone-light-arcade.png`, `folders-phone-dark-arcade.png`. Made by the browser test with `T0118_SHOTS=<dir>`.

## Deviations

1. **Two existing assertions changed** (the contract says the pages list gains the folder): the exact key lists of a page in `app-react.test.ts` and `my-pages.test.ts` now include `folderId`; `rollback.test.ts`'s migration list gains `0020_folders.sql`. A third existing browser test, "a page removed by the founder key ... with no menu" in `app-react.test.mjs`, asserted that such a card has no button at all; it now has the tick, the grip and a menu holding only "Move to...", so the test says that (still no Archive, no Restore, no link). Moving a page the founder removed changes nothing about it.
2. **Move body limit:** 8,192 bytes for `POST /_api/folders/move` (100 ids), 2,048 for every other route. One fixed, larger bound for the one route that names many ids.
3. **Two small layout fixes found by the phone test** in cards (long folder names with markup in them made the page wider than the screen: `min-w-0` and `overflow-hidden` on the cards); they apply to page cards too.
4. **Migration number:** `0020` as the contract says. If another task in flight also takes `0020`, one of the two must renumber before merging (the migration list in `rollback.test.ts` names every file).
5. The drag handle is a separate grip button (keyboard and screen readers pick up from it); a mouse or a finger takes the whole card. dnd-kit's keyboard sensor only starts from its activator, so Enter on a card's link still opens the page.

## What could not be verified

- A real phone: the touch test sends touch events through the Chrome protocol (a still press of 400 ms, then moves) and the layout checks are at 390 px width; no real finger, no scrolling-versus-pick-up feel, no autoscroll over a long page.
- Screen-reader speech: the live-region text is asserted, not heard.
- Two simultaneous moves (a race that could pass the capability's cycle check): the SQL statements re-check owner and target, and the unique index guards names, but a cycle from two racing moves is not prevented in SQL; walks are bounded so a listing cannot hang. One founder, no outside users.
- Nothing was deployed, pushed or sent to Cloudflare; the post-deploy smoke on speck.page has not run.

## Founder steps

1. Merge; CI applies `0020` before the code deploys. Nothing to configure.
2. On `/pages`: New folder; open it; drag a card onto it; tick two cards and Move to...; Delete the folder and see the pages come back up at their same links. On a phone, press and hold a card for a moment, then drag it onto a folder.
3. Keyboard: Tab to a card's grip button, Space, arrow keys, Space.

## Proposed AGENTS.md text (not applied)

In the code map row for `packages/core/src/capabilities.ts`, after "accounts and keys, sign-in and profiles": "folders of the Pages screen (`listMyFolders`, `makeMyFolder`, `renameMyFolder`, `deleteMyFolder`, `moveMyItems`; app only, FDN-065)". In the `workers/api/app/` row: "drag and drop is dnd-kit (`@dnd-kit/core`, exact pin); it sets styles from script, which the shell policy allows; keep it that way (no `style=` attributes, no looser `style-src`)".

## Round 2 (review round 1: pass with notes)

Rebuilt on current main (T-0116 #160 and T-0117 #161 included): the round-1 diff applied with no conflicts. `0020` is still the next migration.

- **S1a** The move's SQL refuses a loop itself: a first statement in the same D1 batch walks up from the target (recursive, at most 16 steps) and fails (`json('cycle')`) if it meets a moved folder, which rolls the batch back whole; the folder `UPDATE` carries the same guard. Two moves at once (X into Y, Y into X) now answer 200 and 400, never both land.
- **S1b** A move to the top level is never refused for height; `heightOf` also ignores a folder met twice.
- **S1c** Deleting a folder sends its contents to its parent only if that is the owner's folder, not itself and not a folder sitting inside it; otherwise to the top level. Page rows are rewritten before the folders so the check reads the same data for all statements. No folder becomes its own parent and nothing is left pointing at a missing folder.
- **S1d** A page whose folder row is missing is listed at the top level (`listMine` joins the folder).
- Tests (`workers/api/test/folders.test.ts`, 22 now): a (Promise.all x5, and the store statement directly), b (loop, and a 9-deep chain lifted to the top), c, d. Each fails with its fix removed (a: 2 tests fail, b: 1, c: 1, d: 1) and passes with it.
- **S2** The search form keeps `?folder=`, so Clear returns to the folder.
- **S3** `moveItems` and `deleteFolder` name only the two failures they know (a loop, a name clash); any other database error is rethrown, the capability answers `503 unavailable`. A test makes a write fail with a trigger and expects 503.
- **S5** `folders-phone-light-arcade.png` and `folders-phone-dark.png` retaken. The cause was the test setting `data-theme` by hand, which the app's own store overwrote; the shots now use the Appearance menu and wait for two frames.

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint:react` | clean |
| `npx vitest run --project workers` | 41 files, 1209 pass |
| `npx vitest run --project view` | 15 files, 432 pass |
| `npx vitest run --project smoke` (alone) | 1 file, 185 pass |
| `npm run test:browser` | 26 files, 301 pass, 3 skipped (as before) |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/work-check lint` | 113 tasks ok |

An earlier browser run in this round failed once on `comments.test.mjs` (EADDRINUSE, a port taken by another process on this machine) and on the phone test (the theme fix above); the rerun is clean.

## Founder proof
2026-12-15 and 2026-12-16, the founder on production after the deploy of #163: "Folders work, I made one and dragged a page in" and "Bulk move works too".
