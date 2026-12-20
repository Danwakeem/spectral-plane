---
task: T-0196
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 7440deee8a283fa0c91bba66dc9d9ac64b9e0b3f
verdict: pass-with-notes
---

# T-0196 independent review

## Round 2 (head `e9aaf56`, on `origin/main` `faa91a4`)

### What I ran
- `ls -la node_modules/@spectral`: `api`, `core` and `view` point into this worktree.
- `npm run check`: clean. `npm run lint:react`: clean.
- `npx vitest run --project workers`: the first run had 3 failures in 1 file, under load from other agents. I ran the whole project twice more, and both runs passed: 58 files, 1,531 tests. That is the same count as round 1, so 1,531 is correct, and the 1,529 that `result.md` gives for round 1 was wrong.
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts` on `bulk-react`, `folders-react` and `app-react`: 3 files, 31 tests, all pass. `bulk-react` alone, verbose: 7/7. The new 51-page test took 8.7 s here.
- I wrote a scratch Playwright script against the real test stack (`startStack`, both Workers, with a GitHub stand-in). It is outside the tree, at `$TMPDIR/spectral-plane/T-0196/pw/partial.mjs`, and it changes nothing in the repository. It publishes 55 pages and ticks all of them. Results are below.

### Server unchanged since round 1
The `+`/`-` lines of `git diff 0663edc...c9e8d43 -- packages workers/api/src` (round 1) and of `git diff origin/main...HEAD -- packages workers/api/src` (round 2) are identical. `origin/main` changed nothing in `capabilities.ts`, `app-react.ts` or the core since round 1's base: its changes in that range are the comments view and its lib. So round 1's attacks on `bulkMyPages` and `POST /_api/pages/bulk` (foreign, viewer and editor pages, unknown ids, founder take-down, receipts, wrong types, the size limit, cross-site, the storage failure) still apply as written. I did not repeat them.

### The blocker, re-tested as a person would use it
- **55 ticked pages, Make private, no fault injected** (case A's retry, and case B's first request): requests of 50 and 5, and one notice. The bundled test covers 51: requests `[50, 1]`, the notice "51 pages made private.", and the last page restricted.
- **Make public… with 55 ticked:** the dialog "Make 55 pages public?" appears once. One confirmation sends both requests, and no dialog is left open.
- **Move to… with 55 ticked:** this is not the bulk path. It sends one `/_api/folders/move` (`MOVE_MAX` 100, unchanged). The notice is "Moved 55 items to Box.", and all 55 are filed on the server.
- The on-screen refusal of more than 50 pages is gone. **The blocker is closed.**

### Partial failure across requests (scratch script)
- **A. The second request answers 503 `unavailable`.** Two requests (50, 5), each sent once, with no retry. The notice reads "50 of 55 pages made private. 5 pages were not changed because it could not be reached just now. They stay ticked." Screen and server agree: 50 restricted, 5 public. Exactly those 5 stay ticked. Pressing Make private again sends one request of 5, and all 55 end up restricted with the selection cleared.
- **C. The session ends between requests** (the second request answers 401). The first 50 are changed on the server and the second request is not retried. The app goes to `/` through `signedOut()`, as every `/_api` write already does on a 401. In my run the session was still valid, so `/` sent it back to `/pages`, and the list read the server's state. This matches the per-page loop before the change, which would also have stopped at the first 401.
- **B. The second request fails at the network** (`route.abort`). `fetch` rejects, and nothing in `runBulk` catches it. The result is an unhandled "Failed to fetch". The bar stays in its working state with its buttons disabled. No notice is shown and the list is not read again: the screen shows all 55 as before, while the server has 50 public. A reload shows the truth. The old per-page loop behaved the same way, because `post` throws on a network error there too. So this is **not a regression and not blocking**, but `result.md` and the README say that a network failure "leaves only its own pages not changed", which does not happen. See the suggestions.
- Nothing loops. Each request is sent at most once per press, and a failed request does not stop the later ones (only a 401 stops everything).

### Acceptance criteria
1. **Met.** A selection of 50 or fewer is one request. A larger one is sent as consecutive requests of at most 50 with one merged notice, and the list ends as it did before the change (re-tested above). Archive and Make public confirm once.
2. **Met.** The server is unchanged since round 1, and round 1's workers tests and attacks stand.
3. **Met.** `bulk-react` 7/7: the one-request assertion stays, and the 51-page test was added.
4. **Met.** See "What I ran".
5. **Met.** The README documents the route and the batching. See the suggestions about its failure wording.

### Boundaries and rules
- Publish keys, take-down and what the viewer serves: the server is unchanged, so round 1's findings hold. The route is session-only, with no key and no MCP route.
- FDN-027: the diff contains no effect hook and no timer. The loop is a plain `for` with `await` inside the event handler, and `lint:react` is clean.
- CI time: the new browser test took 8.7 s here (the author measured about 12 s). That is under the 15 s that AGENTS.md asks a contract to justify. It is worth keeping, because it is the only automated coverage of the round-1 blocker.

### Blockers
None.

### Suggestions (not blocking)
- Make `runBulk` survive a request that throws, with a try/catch around `bulkPages` that marks that request's pages as failed with "something went wrong", then continues. Then a network failure would behave as the README says: a notice, the list read again, and the bar freed. Today it leaves the bar stuck and the screen stale until a reload. This was already the case before the change, and the person can recover by reloading.
- Correct the README's sentence "A request that fails as a whole (network, session ended) leaves only its own pages not changed". It holds for an error answer (4xx or 5xx other than 401). A 401 sends the person to sign-in, and a network failure is as described above. The T-0135 "Result" bullet could also list `unavailable` among the codes that have their own reason.
- `BULK_MAX` in `pages.tsx` restates the core's `BULK_PAGES_MAX`. If the server's limit is ever lowered, every batch would get 400 until both are changed. A comment already links them, which is enough at this stage.

## Round 1 (history)


# T-0196 independent review

## What I ran
- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0196/...`, so every run used this worktree's code. Head `c9e8d43` on `origin/main` `0663edc`.
- `npm run check`: passes (both `tsc` projects).
- `npm run lint:react`: clean.
- `npx vitest run --project workers`: 58 files, 1531 tests, all pass.
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/bulk-react.test.mjs workers/view/browser-test/folders-react.test.mjs workers/view/browser-test/app-react.test.mjs`: 3 files, 30 tests, all pass.
- A reviewer attack file in workerd (7 tests: 6 attacks and 1 that prints what was seen), kept outside the tree under `$TMPDIR/spectral-plane/T-0196/attack/` and run with a scratch config that reuses the repository's `workers` project. Nothing in the tree was changed except this file. All 6 attacks pass; their answers are below.

## Acceptance criteria
1. **Not met for every selection a person can make.** For 1 to 50 pages: one request, the list ends as before, and the notices are the same (browser test, plus my reading of `runBulk`). For 51 or more ticked pages the action is now refused. See the blocker.
2. **Met.** The new `POST /_api/pages/bulk` group in `app-react.test.ts` covers mixed lists (own, another's, viewer, editor, founder take-down, unknown, malformed, duplicate), the limit, no session and cross-origin. My attacks below confirm the same results independently.
3. **Met.** `bulk-react` passes, with the assertion that the only `/_api/pages/*` POST is `/_api/pages/bulk`.
4. **Met.** See "What I ran".
5. **Met.** `workers/api/README.md` documents the route as app only, with no MCP tool and no key route. It does not say that the screen refuses more than 50 pages.

## Attacks against the running Worker (workerd)
In every case I compared the bulk answer with the single route's answer for the same page and the same state.
- **Another person's page, and pages shared with me as viewer and as editor, plus an unknown id**, for archive, pin, unpin, public and private: each bulk answer equals the single route's answer (`not_found` for all four). No link was revoked. The owner's pages stay public and unpinned.
- **Restore with an item's `takedownId`:** my own receipt on a page the founder took down gives `taken_down_by_founder`. Another person's page with their valid receipt gives `not_found`, and so does a page shared with me as editor, with its owner's receipt. My page with my other page's receipt gives `conflict`. A string receipt gives `ok`, which is what put-back answers too. Each answer equals the single route's. A duplicate is done once (5 answers for 7 items). The founder's page, the other person's page and the editor-shared page all stay down.
- **Take-down boundary:** "public" on my page that the founder took down answers `ok`, exactly as `/_api/pages/visibility` does, since it is the same function. Its `speck.page` link stays 404, and so does that of another person's archived page. The screen only offers Make public for published pages.
- **Wrong types:** items `null`, `1`, `"x"`, `[]`, a numeric id, an upper-cased real id, an id with a trailing space and an object id each get one entry with `artifactId: null`. The code is the single route's (`invalid_request` for take-down, `not_found` for pin and visibility). There was no 500, and no request text came back. Extra fields on an item (`token`, `csrf`, `visibility`) are ignored. The upper-cased copy of a real id did not act on the page. These actions are refused with 400 and change nothing: `["archive"]`, `{a:1}`, `"ARCHIVE"`, `"__proto__"`, `"constructor"`, `null`, and `items` as an array-like object. A JSON body with a repeated `action` key is refused with 403 and nothing changes.
- **Size:** 50 restore items take 3,601 bytes and all are restored. 50 archives answer `ok`. 51 empty items give 400. 5,000 items exceed 8,192 bytes and get 403.
- **Cross-site:** no `Origin` gives 403, a foreign `Origin` 403, `application/x-www-form-urlencoded` 403, `multipart/form-data` 403, and no cookie 401. A GET gives 404. The same POST to the API host (not `app.speck.page`) gives 404. The page stayed live after all of them. The worker's own tests also cover `text/plain`, `Sec-Fetch-Site: cross-site`, an `Authorization` bearer key, and a missing, wrong or other person's form token.
- **Storage failure:** I made D1 writes throw from the third onwards, so every page failed. Each page answered `unavailable`, and each page was either live with no take-down row or down with one; none was in between. The worker's own test covers the mixed case, where the second pin write fails.

## Code
- **Single-page functions, no copied rule: holds.** `bulkMyPages` checks the session and form token once (`personOf(..., true)`), then calls `takeDownMyPage`, `putBackMyPage`, `pinMyPage`, `unpinMyPage` or `setMyPageVisibility` for each distinct valid id. It passes the same `token` and `csrf`, and reads only `artifactId` and `takedownId` from each item. It decides nothing about a page itself. Dedup is on the validated id only; invalid ids fall through to the single function, which refuses them.
- **Thin adapter: holds.** `app-react.ts` adds the route to `KNOWN`, uses the folder-move body limit (8,192 bytes), runs `jsonBody`'s checks and calls the capability with the session token. It is not an MCP tool or a key route: `mcp.ts` and `http.ts` do not change, and a request with a key as bearer gets 403.
- **FDN-027: holds.** The diff has no effect hook and no timer, and `lint:react` is clean.

## Blocking findings
1. **A bulk action on more than 50 ticked pages, which worked before, is now refused. Existing behaviour breaks.** Before this change, `runBulk` looped over every ticked page, so any number worked. Now `runBulk` returns early when `list.length > BULK_MAX` (50) and shows "Choose at most 50 pages for one action. Nothing was changed." (`workers/api/app/src/routes/pages.tsx`). A person can tick more than 50:
   - every card has its own checkbox;
   - `getPages` loads every page (it follows `before` to the end);
   - nothing caps the selection (`bulk-bar.tsx` has no limit);
   - a search shows matching pages from all folders in one list.

   Move, in the same bar, accepts up to 100 (`MOVE_MAX`). So 51 to 100 ticked pages can be moved, but not archived, restored, pinned, unpinned or made public or private. For archive and make public, the person confirms the dialog first and only then gets the refusal.
   **Fix:** keep the server limit. In `runBulk`, send the list in requests of at most `BULK_MAX` pages, one after another, and merge their answers: per-page refusals go into `failed`, and a request that fails as a whole marks only its own pages as failed. Then the notices and the selection work as before for any size. Remove the on-screen refusal, and update the README sentence about the screen.

## Suggestions (not blocking)
- If the session ends partway through a bulk request (for example, the person signs out in another tab), the capability returns `unauthorized` for the whole request, even after some pages were already done. The screen then reports all of them as not changed. The next list read shows the truth. This is rare and harmless, but the result could return what was done before the session ended.
- `WHY` has no wording for `unavailable` or `conflict`, so those show as "something went wrong". This was the same before the change.
- The README's bulk paragraph could say how the screen handles more than 50 pages once the fix is in.

## Note from the executive

Main moved (#248, #249, #250) after the review, so the task's commits were replayed onto `origin/main` at `35ad116` with no conflict. The reviewed commit `e9aaf56` is `7440deee8a283fa0c91bba66dc9d9ac64b9e0b3f` here, and `reviewed_head` names it. Re-run on the replayed tree: `npm run check`, `npm run lint:react`, `npm run build:app`, the browser files `bulk-react`, `folders-react`, `app-react` and `pins-react` (4 files, 38 tests, all pass) and `workers/api/test/app-react.test.ts` in the workers project.
