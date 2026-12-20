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
