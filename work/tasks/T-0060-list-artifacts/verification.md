---
task: T-0060
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: f179876d7dac1eb26401d85c42d38143d682bf58
verdict: pass-with-notes
---

## Criteria
1. Same answer over MCP and HTTP, new page first (non-`e2e` key) → **pass**. `list.test.ts` compares `structuredContent` to the HTTP body with `toEqual`. I compared them again for the `e2e` key with `limit` 100 and for error answers (see below); they are the same. Order is `created_at DESC, id DESC` (`workers/api/src/store.ts:99`).
2. `live: false` after take-down, `true` after put-back → **pass**. `live` is `EXISTS` an unrevoked link (`store.ts:95`), the same expression `stateOf` uses (`store.ts:116`). Take-down revokes every link of the page (`store.ts:223`). My probe took down an older page that was not first in the list: it stays listed with `live: false` over HTTP and MCP.
3. `e2e` and other keys kept apart → **pass**. The store filters with `(a.created_by = 'e2e') = ?` (`store.ts:97`), and the capability sets the value from the caller's key on every call (`capabilities.ts:293`). That is `mayActOn` (`capabilities.ts:137`) applied to a list. Tested in `list.test.ts`, and again in my probe with forged cursors (below).
4. 3 pages, `limit` 2 → 2 and a `next`, then 1 and `next: null` → **pass**. `list.test.ts` walks the whole list two at a time and checks that the walk equals the full list. My probe: asking with `limit` equal to the exact count gives `next: null`, so there is no empty extra page.
5. Smoke and README → **pass**. `scripts/smoke:299-302` lists over HTTP with the `e2e` key right after the HTTP publish, which is before any revise or take-down, so `currentVersion == 1` and `live == true` hold. `scripts/smoke:339-342` does the same over MCP after the MCP publish. The smoke suite runs the real workers locally (`startWorkers`), so these steps ran against the real code: 44/44 passed, with two new failing cases. The README has the route row, the tool and a "Listing pages" section.

Production smoke: the page just published is the newest `e2e` page, because `created_at` comes from `ctx.now` at publish time and the list is newest first. Old smoke pages are older, and the nightly clean-up deletes `e2e` pages after 24 hours (`workers/api/src/cleanup.ts:25`). So the page is on the first page of `limit=100` unless more than 99 `e2e` pages are published in the seconds between the publish and the list. That does not happen today. No migration and no flag are involved, so the smoke does not depend on deploy order.

Existing tests: both edits in `api.test.ts` are legitimate. The new tool is inserted before `whoami`, so `tools[9]` still names `wait_for_state`. `GET /v1/artifacts` is now a route, so the unknown-route probe moved to `PUT /v1/artifacts`, which still answers 404. Nothing else changed.

## Adversarial checks
I ran a temporary probe file, `workers/api/test/zz-review-probe.test.ts`, with 3 tests, and deleted it afterwards. Full workers run: 16 files, 548 tests passed.
- Forged cursor `9999-12-31T23:59:59.999Z|ffffffff-…`, accepted as valid: the `e2e` key gets only `e2e` pages, and `KEY` gets no `e2e` page. Foreign cursors are covered both ways by the author's test. A cursor only moves the position.
- SQL-shaped cursors (`…|' OR 1=1 --`, a quote in the time, an extra `|x` field, a missing id, `|`) all give `400 invalid_request`: the decoder checks the time and the UUID with regexes before anything reaches SQL, and every value is bound (`store.ts:101-108`). `before=` empty and a 101-character `before` are `400`.
- Odd `limit` values: `-1`, empty, `1e2`, `%201`, `1000000000` are `400`. `0100` is accepted as 100. `limit=2&limit=999` uses the first value (2). Over MCP, `1.5`, `0`, `101`, `"abc"`, `before: 123`, `before: "x"` and a well-formed but invalid cursor are all `isError` with `invalid_request`, the same as over HTTP.
- No link, link hash, key or fingerprint: I checked HTTP and MCP answers against every `link_hash` in D1, the key string and `/a/`. None appears. Entries have exactly 7 keys (`list.test.ts`).
- Keyless: HTTP with `Sec-Fetch-Site` is 401. MCP with `Origin` returns no list. An unknown key over MCP gives `unauthorized`. `principalOf` drops the key on either header (`workers/api/src/context.ts:16`).
- AP-009: the HTTP adapter only turns a digit string into a number and leaves everything else to the core. All checks are in `listArtifacts`. The store only applies the filter it is given.

## Alignment
The work matches R-0010 §9 Task 1 and the contract scope: no migration, no flag, no `infra/` or governance changes. AP-003: it reuses the existing `Result`, `field` and `advertised` patterns. AP-017: an end-to-end smoke step with one passing and two failing cases.

## Blocking issues
None.

## Suggestions
- The query uses `(a.created_by = 'e2e') = ?`, so it cannot use the index `artifacts_creator_age`. Each call scans all artifacts. That is fine at this stage; when the table grows, write it as `created_by = 'e2e'` / `created_by <> 'e2e'` and add an index on `(created_at, id)`.
- Criterion 4 is tested by walking the list rather than by a fresh 3-page fixture. The behaviour is shown, but a literal 3-page test would read closer to the contract.
- The smoke's MCP list step does not check `all(.createdBy == "e2e")`, unlike the HTTP step. This is minor because the core is the same.
- The branch `t-0060-list-artifacts` was not on `origin` when I reviewed (`git fetch` could not find it). I reviewed the local HEAD named above.
