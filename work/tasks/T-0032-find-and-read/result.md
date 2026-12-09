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
2. **One `not_found`.** A full link is read by the platform's URL parser (see "Which links are accepted"). "unknown, malformed and not permitted are one answer": 21 cases (unknown, malformed, oversized, wrong case, wrong scheme or path, and both directions across the `e2e` boundary) give the same HTTP status, headers and body, and the same MCP result. An existing and a missing version look alike across the boundary.
3. **Row without a version title.** "shows the artifact's title for a row without one", and `rollback.test.ts` for a row written by the old statements.
4. **Revoked link.** "finds a revoked link and shows when it was revoked".
5. **No links built, repeated or logged.** "links in responses" checks successes and refusals that were given a link, and that a link the publisher wrote comes back unchanged. `workers/view/test/log-guard.test.mjs` captures both Workers' real log output across found, refused and failing lookups. The smoke test "keeps every link out of API addresses" records every address the smoke requests.
6. **Smoke.** `workers/api/smoke-test/smoke.test.mjs`: the smoke finds its HTTP-published page by link and reads its bytes over HTTP and MCP, and fails on a wrong artifact, wrong bytes or a missing route. With stubs, "scripts/smoke waits for the API version it deployed": the gate needs 3 matching answers in a row to the `e2e` key and then one to a guest; another or no version in any of them starts again; late answers, long pauses and a hanging request all fail at the limit; it fails having sent nothing but `/healthz`; and it sends nothing at all if the deploy output has no single version ID. The deployed limit is 60 s.
7. **Rollback case.** `workers/api/test/rollback.test.ts`: statements copied from `store.ts` and `cleanup.ts` at `b3b9bc8` publish, find, serve and clean up against the migrated database, with a row from before the migration and rows written after it. It also checks that the migration only adds a nullable column.
8. **`ci-local` and CI:** below. **The post-merge deploy log is still to be checked.** After the merge it should show `smoke: ok: API version: the deployed one`, `HTTP find by link`, `HTTP read: published bytes`, `MCP find by link`, `MCP read: published bytes` and `smoke: PASS`.

### Choices where R-0005 was silent

- A missing or non-string field, both `artifactId` and `link`, or a version that isn't a whole number of 1 or more is `invalid_request`, decided before any lookup. Any *string* that isn't a known, permitted ID or link is `not_found`.
- A full link may carry a query or fragment (chat apps add them, and the viewer ignores them). See below for the rest.
- An ID not shaped like a UUID is `not_found` without touching D1, so an enormous one can't turn into a 500.
- A version that doesn't exist, on a page the caller may read, says `no such version`.
- The smoke waits out only a healthy `/healthz` naming another version or none. Until the first healthy answer, up to 9 unhealthy ones are asked again, as the smoke did before this task; after it, one fails at once.

### Which links are accepted

The text before any query or fragment must be exactly what the URL parser reads back (its origin and path), ignoring only ASCII capitals in the scheme and host. So a link the parser would have to repair is `not_found`.

| Accepted | Refused |
| --- | --- |
| the bare link ID | spaces, tabs or newlines around or inside the address, or around the bare ID |
| `https://<any host>/a/<linkId>`, including `speck.page` and the old `workers.dev` host | backslashes; one, three or no slashes after `https:`; no scheme; `http` or another scheme |
| a non-default port | user info, even empty; `:443`; an empty or non-numeric port |
| capitals in the scheme and host | a host with a space, none at all, percent-encoded, non-ASCII, or a shortened IP address |
| any query or fragment (a newline in it is refused, as before) | dot segments, a doubled or trailing slash, an encoded `?` |

All are tested over both adapters with a link ID that exists (`read.test.ts`, "a link must be written as one"). Two differences from round 1 beyond the blocker: an upper-case `HTTPS://` is now accepted, and `:443` is now refused.

## Review round 1

| Blocker | Fix | Test |
| --- | --- | --- |
| B1: `https:// /a/<id>` found a page | `linkIdIn` parses with `URL` instead of a pattern (`capabilities.ts`) | the table above; 15 of its cases fail on the round-1 code |
| B2: the gate could pass after its deadline | one deadline per gate: each request's `--max-time` and each pause are cut to what is left, and it is checked again after every answer, the last included | late third match, late guest answer, 1.2 s pauses in a 1 s budget, a request that never answers |
| B3: an old version seen after the gate was accepted | the `e2e` request is the gate's probe; the guest request must name the version too, else the count starts again; no `/healthz` request follows the gate | old or missing version to either caller |

18 gate tests fail on the round-1 script. **The viewer's gate (T-0026) had the same deadline flaw** and uses the same helpers now, with the same two late-answer tests. Three matches and a guest answer show what those requests reached, **not that no old instance is left**; later requests could still reach one.

Existing smoke tests changed with this: the harness no longer sets a zero stale budget by default (nothing could pass a strict deadline of 0 s); two viewer tests went from a 2 s to a 5 s budget; labels and request order follow the new gate; the gate tests have a 30 s limit.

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

At `d8d40df` (round 1 fixes), **CI passed** both runs ([push](https://github.com/Danwakeem/spectral-plane/actions/runs/48190302920), [pull request](https://github.com/Danwakeem/spectral-plane/actions/runs/48190312465)); the PR run's log shows `head: d8d40df…`, `deploy-guard.test: 535 passed, 0 failed`, all 16 and 4 test files passing and `ci-local: PASS`.

**Local `ci-local` at `d8d40df` failed on this Mac** (load average 23 to 31 from another task's guard tests):

| Run | Result |
| --- | --- |
| `scripts/ci-local` (base `30f3d47`) | 1055 of 1083 passed; 28 hit Vitest's 5 s default |
| those tests alone, default limits | 20 passed, 24 still hit 5 s |
| all of `vitest run --testTimeout=60000` | 1081 of 1083 passed; 2 time thresholds in `share-metadata.test.ts`, a file this PR does not touch |
| `share-metadata.test.ts` alone | 82 of 82 passed |
| `npm run test:browser` | 45 of 45 passed |

One full smoke run took about 6.2 s at that load with both the round-1 and the new script (two runs each), so the new gate does not account for the timeouts. With the Mac quiet, the smoke project passed 400 of 400.

**The Mac was also sleeping during some runs** (`pmset -g log`), which stretched one 30 s test to 282 s. Later runs used `caffeinate -is`, which holds off sleep only while the command runs. The round-1 local timeouts (`911014b`) may have had the same cause.

The tests were also run against deliberately broken code, each restored afterwards:

| Break | Tests that failed |
| --- | --- |
| `TextDecoder` without `ignoreBOM` | the byte-order-mark read |
| no `e2e` rule | both boundary tests |
| no `COALESCE` for the title | the title test and the old-row test |
| lookup skips revoked links | the revoked-link test |

## Limitations and follow-ups

- **R-0005 §12 Q3 is deferred.** The smoke sends only small pages: there is no report-only probe with a 1 MiB page, and CPU time for the largest case was not measured, locally or in production. Reading it back correctly (which the reviewer checked locally) says nothing about the Free plan's 10 ms.

- **Nothing ran against Cloudflare.** The gate relies on the binding's `id` equalling Wrangler's `version_id`. Wrangler 4.170.0 writes the hyphenated version UUID (read in `wrangler-dist/cli.js`); the first deploy is the first real proof. If they differ, the smoke fails and the run rolls back.
- **Timing is not equalised.** An unknown link costs one query and a not-permitted one costs more. Status, headers and body are identical.
- **MCP failures (pre-existing, not changed).** When a tool throws, the MCP SDK returns the raw exception text (for example `D1_ERROR: no such table: …`) to the authenticated caller, and no `error` line is logged. HTTP gives a fixed 500 and logs it. No link can be in the text from these reads, because the store only sees hashes.
- `link` in `getArtifact` describes the page's one link. With several links per page (increment 3) it would need to say which.

## Proposals

- Give MCP tools the same failure answer as HTTP (a fixed `internal` error and the log line). A small, separate task.
- R-0005 needs no correction for Task A.
