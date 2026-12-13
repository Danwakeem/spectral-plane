---
task: T-0065
author: worker
---

## Summary
Refused updates no longer leave files, the put-back refusal and the take-down of a page already down are exact, and the storage message names the account's real limit. No schema change; no new file naming.

- **Files of refused updates** (`reviseArtifact`, `packages/core/src/capabilities.ts`). The file is still written first. Once `addVersion` has definitely refused (false: a conflict, or a limit name), the file this request wrote is removed with a new store method `removeUnusedFile(key)` (`workers/api/src/store.ts`). That method first checks that no `versions` or `images` row names the key, and only then deletes. A restore writes no file, so it removes nothing. A retry of an update already saved removes its own new file (the saved version names the first one's file). If `addVersion` throws (an answer that cannot say whether the rows were written), the file is kept, because a row may name it. If the removal itself fails, the refusal is still returned and the file is left (it is then an unnamed orphan, not counted).
- **Put-back refusal.** A distinct `ErrorCode`, `taken_down_by_founder`, answered with status 409 over HTTP (`STATUS` in `http.ts`) and the same `{error:{code,message}}` over MCP. It is given whenever any take-down by the `founder` label is still open on the page (`ArtifactState.takenDownByFounder`, one `EXISTS` in `stateOf`), whichever number the caller named. `workers/api/src/app.ts` now chooses the `founder` sentence by that code; every other `conflict` is `stale`. No text matching remains.
- **Take-down of a page already down.** `store.takeDown` is now one conditional statement: a non-founder's row is written only if a link of the page is live; the founder's only if no take-down of its own is in force. So the founder's take-down of a page its owner took down still writes a row (its force is kept), and its own twice is refused. The links are revoked only if this request's row was written. A refusal is `409 conflict` "this page is already taken down ..." over HTTP and MCP, and adds no row. In the app it reads as `stale`. Of several take-downs at once exactly one writes.
- **Storage message.** `limitRefusal` reads the account's `limit_bytes` (`store.limitsOf`) and names it ("100 MB", "2.5 MB", "216 bytes"). The pages and daily messages still name the defaults (see Limitations).
- **README rollback floor.** `workers/api/README.md`: the floor note now includes "the founder has taken down a person's page" and the reason; the updating section, the limits paragraph, the take-down section and the error list say exactly what happens. `scripts/agent-artifact` help and one hint now say a page already down is refused.

## Acceptance criteria
1. `revise.test.ts` "keeps one file per version when several updates on the same base are sent at once": 8 at once, answers `[201, 409 x7]`, R2 files equal the files the version and image rows name (2), and the page serves the winner's bytes. `limits.test.ts` "are never passed by racing updates...": 6 at once with room for one, one `201`, files equal rows.
2. `limits.test.ts` "leave no file behind when the write itself is refused after the file was written (storage, then daily)": the early check is skipped, so the file is written and `addVersion` refuses; the account's rows and every R2 object are as before. The plain refusals were already covered by the existing "refuse ... at the storage limit" and "... daily limit" tests, which compare all blobs.
3. `limits.test.ts` "is refused with the founder's own answer whenever any open take-down is the founder's, over HTTP and MCP" (code `taken_down_by_founder`, 409, same body over MCP, for the owner's later row, the founder's number and a made-up one) and `my-pages.test.ts` ("says the founder's take-down is in force even when an owner's row is the latest": `?done=founder`). An owner can no longer add a take-down after the founder's at all; the case of an owner's row after the founder's is only reachable with older data, so those tests write that row directly.
4. `takedown.test.ts` "refuses a take-down of a page that is already down, adds no row, and the founder's still takes force" (HTTP, MCP, row counts, founder over owner, founder twice refused) and "lets exactly one of many simultaneous take-downs write a row".
5. Existing tests pass with the changes below; `scripts/deploy-guard`, `scripts/infra-guard`, `npx tsc --noEmit -p .` pass.

Threat model: "never remove a file a version row names": `revise.test.ts` "never removes a file a version names" (two restores at once, and `removeUnusedFile` called on a named file leaves it). "Founder's take-down stays in force": existing and extended founder tests. "Refusal tells nothing about a page that is not theirs": `actableState` is unchanged and still runs first; the existing not-found tests pass unchanged.

## How to verify
```
scripts/deploy-guard && scripts/infra-guard      # ok, ok
shellcheck scripts/*                              # clean
npx tsc --noEmit -p .                             # clean
npx vitest run --project workers                  # 19 files, 654 tests pass
npx vitest run --project smoke                    # 60 tests pass
npx vitest run --project view                     # 11 files, 397 tests pass
npm run test:browser                              # 9 files, 77 tests pass
scripts/work-check lint
```
`bash scripts/agent-artifact.test.sh` gives "823 passed, 700 failed" both before and after my change in this sandbox (the harness has no usable proxy and no `rm` on its test PATH); the one assertion I changed is not among the differences.

## Existing tests changed (no assertion weakened; each is a deliberate behaviour change)
- `workers/api/test/revise.test.ts` "two updates from the same base": `expect(files).toHaveLength(3)` after the race, with the comment "The refused file stays", is now `2` with "the refused file is removed again". This is the contract's change. The "request and its retry overlap" test also gains assertions (2 files, the bytes shown).
- `workers/api/test/limits.test.ts`: `STORAGE` was `/MB of stored pages and images/` and is now `/limit of \d+ bytes of stored pages and images/`: that test sets a 216-byte limit, and the message now names it (it used to claim 100 MB). "is not undone by the owner taking the page down again...": the owner's second take-down is now refused (asserted: 409, no row), so the owner's later row is written directly (as older data may hold it) and every following assertion is kept unchanged.
- `workers/api/test/takedown.test.ts`: tests that made several take-downs on a page that stayed down now put the page back between them, or write the extra row directly with `legacyTakeDown` (the receipt-is-the-request's-own group keeps its labels, times and assertions; the held store now signals when its row is written so the second row is made after it). "gives each of many simultaneous take-downs its own number" is replaced by "lets exactly one of many ... write a row". The MCP test puts back first, then takes down again by another key.
- `workers/api/test/cleanup.test.ts`, `rollback.test.ts`: the extra take-down rows (2 and 3 per page, to prove the cascade and the old code's handling) are written directly after the first.
- `workers/view/test/view.test.mjs` "a taken-down page": the second take-down through MCP is now asserted refused ("already taken down", no number); the page is put back over HTTP, taken down through MCP, and the rest follows; the expected log list gains one `put_back` line and keeps its order.
- `scripts/agent-artifact`, `scripts/agent-artifact.test.sh`: help text and the exit-3 hint of `take-down` (it said every run is a new take-down; taking the page down again would now answer 409). The test's matched sentence changed with it.

## Limitations and follow-ups
- **Old orphans.** Pages already in production may have files no version names: one per update refused after its file was written, since updates were added (conflicts on a race, or a retry of an update that was saved). Agents seldom race, so likely few; the count is unknown and I did not look at production. To find them: list R2 under `artifacts/`, and diff with `SELECT r2_key FROM versions UNION SELECT r2_key FROM images` in D1; every R2 key in neither is an orphan (version 1's file `v1.html` and `images/<uuid>` are named by rows too). Nothing was deleted.
- **A race still holds a file briefly.** Between the write and the refusal each racer's file exists (up to 1 MiB each, and at most as many as requests in flight). They are removed again, so the stored total does not stay past the limit; the 429 counts only rows, so a request in flight does not see another's file.
- A file whose removal fails, or whose `addVersion` throws with an unknown outcome, stays. The second is kept on purpose.
- The pages and daily-limit messages still name the defaults (200 pages, 200 a day) for an account with its own `limit_pages` or `limit_per_day`. The existing tests assert the default numbers, and the contract named only storage.
- An agent whose take-down answer was lost, and which retries, now gets `409 already taken down` (and finds its number with `get_artifact`) instead of a second row. README and the script hint say so.
- Not run: nothing was sent to production, Cloudflare or GitHub; nothing was pushed. No smoke step added: a refused take-down needs a second take-down of the smoke's page, which the existing step order already makes with the `e2e` key only for put-back, and I did not change the smoke's order.

## Proposals
- Count a name for the pages and daily limits the same way (`limitsOf` already returns them) and update the two tests that assert the defaults.
