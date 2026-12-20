---
task: T-0196
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: c9e8d437975c6f2aa452e07451a45966b9ea6bf9
verdict: fail
---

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
