---
task: T-0060
author: worker
---

## Summary
`listArtifacts` capability (`packages/core/src/capabilities.ts`, exported from `index.ts`), store method `list` (interface in `packages/core/src/store.ts`, D1 query in `workers/api/src/store.ts`), route `GET /v1/artifacts?limit=&before=` (`http.ts`), MCP tool `list_artifacts` (`mcp.ts`), smoke steps (`scripts/smoke`) with cases in `workers/api/smoke-test/smoke.test.mjs`, tests in `workers/api/test/list.test.ts`, README section "Listing pages". No migration, no flag. The `before` cursor is opaque (base64url of `createdAt|artifactId`); it only gives a position, and the e2e/non-e2e filter is applied on every call from the caller's key, so a made-up or foreign cursor cannot widen a list. A malformed cursor or limit is `400`. Entries hold no link, link hash, key or fingerprint.

## Acceptance criteria
1. Same answer over MCP and HTTP, new page first: `list.test.ts` "lists the newest page first, the same over HTTP and MCP…".
2. `live` false after take-down, true after put-back: `list.test.ts` "shows live false…".
3. e2e vs other keys, also through the cursor: `list.test.ts` "keeps e2e and every other key apart…".
4. Paging with `limit` 2 and a final `next: null`: `list.test.ts` "pages with limit and before…" (walks the whole list in twos; the last page ends with `next: null`).
5. Smoke: `scripts/smoke` lists with the e2e key over HTTP and MCP and finds its pages (and fails if the page is missing or a `/a/` link appears: two failing cases in `smoke.test.mjs`); README documents route and tool.

## How to verify
- `npx vitest run --project workers`: 15 files, 545 tests passed (after changes)
- `npx vitest run --project smoke`: 44 passed
- `npx vitest run --project view`: 395 passed
- `scripts/work-check lint`: "57 task(s) ok"
Not run: the browser tests (`npm run test:browser`, not reachable by this change), CI, anything against production.

## Limitations and follow-ups
- The existing tests `api.test.ts` (tool list now includes `list_artifacts`, placed before `whoami` so indices do not shift) and "unknown routes" (now probes `PUT /v1/artifacts`, since `GET` is a route) were adjusted.
- Ties in `createdAt` break by `artifactId`; the test relies on sequential publishes being in order, as uuidv7 ids are time-ordered.
- A web-page request is refused as keyless by the existing `context()` check; tested over HTTP.

## Proposals
none
