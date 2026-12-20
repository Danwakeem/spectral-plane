# T-0196 result

## Files changed
- `packages/core/src/capabilities.ts`, `packages/core/src/index.ts`: `bulkMyPages`, `BULK_PAGES_MAX`.
- `workers/api/src/app-react.ts`: route `POST /_api/pages/bulk` (body limit 8,192 bytes, as folder move).
- `workers/api/app/src/lib/api.ts`, `workers/api/app/src/routes/pages.tsx`: `bulkPages`; `runBulk` sends one request; a selection over 50 is refused on screen before sending.
- `workers/api/test/app-react.test.ts`: new group `POST /_api/pages/bulk` (6 tests).
- `workers/view/browser-test/bulk-react.test.mjs`: one-request assertion; partial-failure test now fakes the bulk answer.
- `workers/api/README.md`: route documented (app only, no MCP tool, no key route).

## The capability
`bulkMyPages({token, csrf, action, items:[{artifactId, takedownId?}]})`, action: archive | restore | pin | unpin | public | private. Session and form token are checked once; then each distinct page is done in turn by `takeDownMyPage`, `putBackMyPage`, `pinMyPage`, `unpinMyPage` or `setMyPageVisibility`. It writes no rule of its own. Answer: `{results:[{artifactId, ok:true}|{artifactId, ok:false, code}]}` in order first named; a duplicate is done once; an item with no valid id answers `artifactId: null`. Limit 50 items (`BULK_PAGES_MAX`); empty, longer, non-list or unknown action is `invalid_request`, nothing changed. Move already was one request (`/_api/folders/move`) and is unchanged.

## Threat model
- Foreign / viewer / editor / unknown ids: each goes through the single capability, so they answer `not_found` (tested against the single route's answers, and the pages stay live).
- Take-down: restore of a founder take-down answers `taken_down_by_founder`, stale receipt `conflict`; public/private on archived and removed pages answers what the single route answers and their links stay 404 (tested).
- Cross-site: same `jsonBody` origin, content-type, Sec-Fetch-Site, size, Authorization and form-token checks (tested, incl. a key as bearer).
- Huge list: 51 refused whole; 50 answered. Answers carry only ids in valid format and fixed codes, never request text.
- Partial failure: a storage throw on one page makes that page `unavailable`; the rest still run; each page is a single action, so no state the single action could not make (tested with a failing second pin write). The screen shows "N of M … not changed because something went wrong" and keeps those ticked. A whole-request failure (network, 5xx) marks all as not changed.

## Criteria
1. One request, same notices: browser test asserts the only `/_api/pages/*` POST is `/_api/pages/bulk`; the other bulk tests pass unchanged.
2. Workers tests: mixed lists (own, not own, viewer, editor, founder take-down, unknown, malformed, duplicate), limit, no session, cross-origin.
3. `bulk-react` passes with the assertion.
4. Commands: `npm run lint:react` clean; `npm run check` clean; `npx vitest run --project workers` 58 files, 1529 tests pass; `npm run build:app` after last source change, then `bulk-react` 6/6, `folders-react` + `app-react` 24/24 (2 files).
5. README documents the route.

## Not done
Nothing outstanding. The cost of one request is one session read per page (each single capability reads the session); fine at the 50 limit.

## Round 2

Blocker from the review: a selection of 51 or more was refused on screen, where any number worked before.

- `workers/api/app/src/routes/pages.tsx`: `runBulk` no longer refuses. It sends the selection in requests of at most 50 (`BULK_MAX`, the server's limit unchanged), one after the other, in a plain async loop in the event handler (no effect, no timer), and merges the per-page answers into one `done` / `failed` so the notice reads as for one action. A selection of 50 or fewer is still exactly one request.
- Partial failure: a request that fails as a whole (network, session ended) marks only its own pages as not changed (the reason is the answer's code, or "something went wrong"); pages done by earlier requests are reported and cleared as done (answers the review's first suggestion). The later requests are still tried.
- Wording: `unavailable` now reads "it could not be reached just now" (one line in the `WHY` table; `conflict` already had its wording).
- `workers/api/README.md`: the route paragraph and the T-0135 section (which still said "once per page") describe batching.
- Test: `bulk-react.test.mjs` keeps the one-request assertion for three pages and adds one test: 51 pages published through the API, all ticked, Make private → exactly two bulk requests of 50 and 1 items, notice "51 pages made private.", the last page private. It costs about 12 s (51 publishes and ticks), slightly over the 10 s guide; I kept it because it is the only coverage of the blocker. No workers test (server unchanged). Partial failure across requests has no automated test beyond the existing single-request partial test.
- Commands: `npm run check` clean; `npm run lint:react` clean; workers 58 files, 1531 tests pass (round 1 recorded 1529; I added no workers test and did not find why the count is 2 higher); `npm run build:app` after the last source change; `bulk-react` 7/7, `folders-react` + `app-react` pass (3 files, 31 tests).
