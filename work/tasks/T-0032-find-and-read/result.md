---
task: T-0032
author: worker
---

## Summary

An agent with a publish key can now look a page up by its ID or link, see its history, and read any version as it was published, over HTTP and MCP.

- **Core** (`packages/core/src/capabilities.ts`): `getArtifact` takes `artifactId` or `link` and lists the newest 100 versions; `readArtifact` is new; one function, `mayActOn`, holds the `e2e` rule.
- **Adapters:** `POST /v1/artifacts/lookup` and `GET /v1/artifacts/{id}/versions/{n}` (`http.ts`); `get_artifact` extended and `read_artifact` added (`mcp.ts`).
- **Storage:** migration `0002_version_title.sql` adds `versions.title`; publishing now fills it (`workers/api/src/store.ts`).
- **Version gate:** `version_metadata` binding in `wrangler.jsonc`, `version` in `/healthz`, and the wait in `scripts/smoke`.
- **Docs:** `workers/api/README.md`, R-0003 (§1.1 to §1.4, §3.4, revision 6.7) and the root `README.md` status line.
- **Not changed:** `deploy.yml`, `scripts/deploy-guard`, `scripts/deploy-guard.test.sh`, the viewer, `log-guard.ts` (reads add no log event).

## Acceptance criteria

1. **Found by another label; exact bytes.** `workers/api/test/read.test.ts`, "a page published by one key is found and read by another": published by `agent:test`, then found by `agent:other` by ID, by full link on `speck.page` and the old `workers.dev` host, and by bare link ID, over both adapters. `readArtifact` is compared byte for byte over both for a page with a leading byte order mark, non-ASCII text (also U+2028 and NUL) and a trailing CR LF, and for one without a trailing newline.
2. **One `not_found`.** "unknown, malformed and not permitted are one answer": 21 cases (unknown, malformed, oversized, wrong case, wrong scheme or path, and both directions across the `e2e` boundary) give the same HTTP status, headers and body, and the same MCP result. An existing and a missing version look alike across the boundary.
3. **Row without a version title.** "shows the artifact's title for a row without one", and `rollback.test.ts` for a row written by the old statements.
4. **Revoked link.** "finds a revoked link and shows when it was revoked".
5. **No links built, repeated or logged.** "links in responses" checks successes and refusals that were given a link, and that a link the publisher wrote comes back unchanged. `workers/view/test/log-guard.test.mjs` captures both Workers' real log output across found, refused and failing lookups. The smoke test "keeps every link out of API addresses" records every address the smoke requests.
6. **Smoke.** `workers/api/smoke-test/smoke.test.mjs`: the smoke finds its HTTP-published page by link and reads its bytes over HTTP and MCP, and fails on a wrong artifact, wrong bytes or a missing route. With stubs, "scripts/smoke waits for the API version it deployed": it waits out another version or none, needs 3 new answers in a row, fails after the limit having sent nothing but `/healthz`, does not wait out a 500, 503 or odd body, and sends nothing at all if the deploy output has no single version ID. The deployed limit is 60 s.
7. **Rollback case.** `workers/api/test/rollback.test.ts`: statements copied from `store.ts` and `cleanup.ts` at `b3b9bc8` publish, find, serve and clean up against the migrated database, with a row from before the migration and rows written after it. It also checks that the migration only adds a nullable column.
8. **`ci-local` and CI:** below. **The post-merge deploy log is still to be checked.** After the merge it should show `smoke: ok: API version: the deployed one`, `HTTP find by link`, `HTTP read: published bytes`, `MCP find by link`, `MCP read: published bytes` and `smoke: PASS`.

### Choices where R-0005 was silent

- A missing or non-string field, both `artifactId` and `link`, or a version that isn't a whole number of 1 or more is `invalid_request`, decided before any lookup. Any *string* that isn't a known, permitted ID or link is `not_found`.
- A full link may carry a query or fragment (chat apps add them, and the viewer ignores them). It must be `https`, with the path exactly `/a/<linkId>`.
- An ID not shaped like a UUID is `not_found` without touching D1, so an enormous one can't turn into a 500.
- A version that doesn't exist, on a page the caller may read, says `no such version`.
- The smoke waits out only a healthy `/healthz` naming another version or none, as the viewer gate does; anything else fails at once.

### Changed existing tests

`/healthz` expectations gained `version`; one `INSERT INTO versions VALUES (…)` gained the new column; the "API failure" test now uses a UUID-shaped ID so that it still reaches the database; both local harnesses now apply every migration, not only `0001`; the MCP test helper no longer truncates a `data:` line at U+2028.

## How to verify

```sh
npm ci --ignore-scripts
npm run check
npx vitest run --project workers --project view
npx vitest run --project smoke        # about 4 minutes
scripts/agent-git fetch origin && scripts/ci-local
```

`scripts/ci-local` at `8d99aff` (the code commit; later commits add one test assertion and this record):

```text
base:       b3b9bc875f893995a144b61a552bc553220b950f
head:       8d99affd7144ce202e7fe12518877fb991f9e35d
deploy-guard.test: 535 passed, 0 failed
 Test Files  16 passed (16)
      Tests  1031 passed (1031)
 Test Files  4 passed (4)
      Tests  45 passed (45)
N/A  3 lint and tests (/bin/bash 3.x)
ci-local: PASS
```

**Two local runs afterwards failed on timeouts, on a heavily loaded machine** (load average 30 to 49, with another task's guard tests running):

- `ci-local` at `911014b`: everything passed except one browser test, `browser-test/log-guard.test.mjs`, which exceeded its 120 s limit (44 of 45 passed).
- `npm run test:browser` alone, same head: all 45 tests passed, but the `afterAll` of `browser-test/isolation.test.mjs` exceeded its 10 s limit, so the command failed.

Between `8d99aff` and `911014b` only one assertion in `workers/view/test/log-guard.test.mjs` and the task records changed. CI runs the same `ci-local` steps and passed both runs on `911014b` ([push](https://github.com/Danwakeem/spectral-plane/actions/runs/48158048618), [pull request](https://github.com/Danwakeem/spectral-plane/actions/runs/48158079381)).

The tests were also run against deliberately broken code, each restored afterwards:

| Break | Tests that failed |
| --- | --- |
| `TextDecoder` without `ignoreBOM` | the byte-order-mark read |
| no `e2e` rule | both boundary tests |
| no `COALESCE` for the title | the title test and the old-row test |
| lookup skips revoked links | the revoked-link test |

## Limitations and follow-ups

- **Nothing ran against Cloudflare.** The gate relies on the binding's `id` equalling Wrangler's `version_id`. Wrangler 4.170.0 writes the hyphenated version UUID (read in `wrangler-dist/cli.js`); the first deploy is the first real proof. If they differ, the smoke fails and the run rolls back.
- **Timing is not equalised.** An unknown link costs one query and a not-permitted one costs more. Status, headers and body are identical.
- **MCP failures (pre-existing, not changed).** When a tool throws, the MCP SDK returns the raw exception text (for example `D1_ERROR: no such table: …`) to the authenticated caller, and no `error` line is logged. HTTP gives a fixed 500 and logs it. No link can be in the text from these reads, because the store only sees hashes.
- `link` in `getArtifact` describes the page's one link. With several links per page (increment 3) it would need to say which.

## Proposals

- Give MCP tools the same failure answer as HTTP (a fixed `internal` error and the log line). A small, separate task.
- R-0005 needs no correction for Task A.
