---
task: T-0062
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 0e1b4a05abed02e366810b31b584ce34e01adc9c
verdict: pass-with-notes
---

## Summary
All five acceptance criteria hold in real use over HTTP and MCP. Both boundaries hold: the take-down rules and what the public viewer serves. The viewer's own code is unchanged (`git diff origin/main HEAD -- workers/view/src` is empty). Suspension is one more `NOT suspended(...)` condition in the five link reads. A suspended account's links answer exactly as an unknown link, and every other page is served as before. I found no blocking issue. Two refusal paths behave correctly but say the wrong thing. One storage-cost gap is older than this task, and it matters once sign-in opens (suggestions 1 to 3).

## What I ran
| Command | Outcome |
| --- | --- |
| `scripts/deploy-guard && scripts/infra-guard` | `deploy-guard: ok (2 wrangler config(s))`, `infra-guard: ok` |
| `npx tsc --noEmit -p .` | exit 0 |
| `npx vitest run --project workers` | 17 files, 575 passed |
| `npx vitest run --project smoke` | 1 file, 47 passed |
| `npx vitest run --project view` | 11 files, 397 passed |
| Own probes: `workers/api/test/zz-review-probe.test.ts`, 8 tests | Run, then deleted. A copy is kept at `/tmp/claude-0/s/274225900630/scratchpad/spectral-plane/T-0062/zz-review-probe.test.ts` |

Nothing was sent to production or Cloudflare.

## Criteria
1. **Limits.** Pass. `limits.test.ts` "the limits of S2" refuses a publish, an update, a restore and an image with `429 limit_reached`, over HTTP and MCP, and the message names the limit. Its `held()` check counts rows and R2 objects before and after the refused requests and finds them unchanged. Races on publish (pages, day, storage) and on images let exactly the room's worth through. House and e2e keys are never limited, and one account's use does not count against another's. The SQL guard (`workers/api/src/store.ts` `guardSql`) sits inside the `INSERT … SELECT … WHERE` of the write that it guards. The dependent inserts only select from the row that was written. The UTC day is `now.toISOString().slice(0,10)+"T00:00:00.000Z"`, compared with ISO strings in `versions.created_at`, which is correct. There is one exception for racing updates (suggestion 2).
2. **Suspension.** Pass. In `workers/view/test/suspension.test.mjs`, the real viewer and API compare status, the full header set and the bytes of a suspended link with those of an unknown link, at `/a/` (GET and HEAD), `/i/`, GET `/s/` and POST `/s/`. A neighbour's page and a house page are byte- and header-equal before and after the suspension. After a restore, the page, HEAD and image are equal to their state before, and the state is served again. My probe P2 checked that restoring brings back the image and the state slot value (`slots.k.value === 1`).
3. **The founder's take-down.** Pass, over HTTP and MCP (tests, and my probe P6). The founder takes a page down, the owner's put-back is refused with 409, and the founder's put-back works. If the owner takes the page down again and puts that back, the put-back is still refused.
4. **Only the founder.** Pass. Probe P4 checked each of these callers: a house key, `e2e`, a person's key and another person's key all get `404 "no such route"` for `?accountId=`, `?all=true` and MCP `list_artifacts {all:true}`. With no key, the answer is `401` (suggestion 5). A take-down or suspend of another account's page by another person's key gets 404. The founder key from a web page (`Origin` or `Sec-Fetch-Site`) gets 401: `context.ts:16` gives such a request no principal.
5. **Existing behaviour.** Pass. The diff of existing test files is additions only (`api.test.ts` tool list, `rollback.test.ts` migration list), apart from one change in `accounts.test.ts:177`. That change drops `FOUNDER` from the "kept out of a person's page" loop. This is legitimate, because the contract gives the founder exactly that reach. The founder's reach is now tested in `limits.test.ts`, and the other three keys keep the original assertion. The smoke gains two steps only.

## Adversarial checks
**Viewer**
- Suspension and take-down together. A page was taken down, then its account was suspended and restored. The page stayed down at `/a/`, `/i/` and `/s/` (P2). With the founder's take-down, the page also stayed down after a suspend and restore (P6).
- All four viewer RPCs reach the store only through `readLinked`, `readImage`, `readLinkedSlots`, `isLinkLive` and `changeSlotAsGuest`. Each of them has the suspension condition. In `readLinkedSlots` and `changeSlotAsGuest`, the later queries of the batch do not repeat it, but their answer depends on the first query's live row, which does. Nothing leaks.
- e2e and house pages have `owner IS NULL`, so `suspended()` is always false for them. The viewer's header set and rollback floor are untouched.

**A suspended key (P3)**
- These HTTP requests return 401: publish, list, get, state, put-back.
- Restore and make-keys return `404 no such route`, as T-0061 answers for no key. MCP `restore_account` returns "no such route", and `list_artifacts` returns `unauthorized`.
- The suspension stayed in force throughout. A suspended account cannot restore itself, make keys or reach a page by any route.

**Limits**
- Retries and updates instead of publishes: covered by the tests above.
- Restores: they count bytes again.
- Images: they count toward storage.
- A refused publish or image deletes its file. If that delete throws, the request answers 500 and leaves one R2 orphan, with no D1 row. This is acceptable.
- 429 handling: it maps the same way in HTTP (`STATUS`) and MCP (`isError` with the same code). `scripts/agent-artifact:304` treats any 4xx as "refused", so existing scripts are unaffected.

**Founder's reach (P4)**
The founder key cannot do any of these on a person's page: revise, restore a version, set state, add an image. The HTTP answer is 404, and the MCP answer is `isError`.

**Old take-down rows (P5)**
I simulated the old put-back. The founder key takes a house page down (T1). An agent key takes it down again (T2). The agent puts back T2, which under the old code leaves T1 open. The agent then takes the page down (T3) and puts back T3. The put-back is now refused with 409. The founder's put-back of T3 works and closes every open row.

This does not block:
- It needs a founder-label take-down that was later superseded and is still open in production. Agents use their own publish keys, not `founder`.
- The deploy smoke uses only `e2e` pages, and the old code never let `founder` act on an `e2e` page, so the smoke cannot hit it.
- A put-back of a page the founder took down is refused by design under this contract.
- The founder has a one-step recovery.

**Migration 0007**
- Add-only: four nullable `ADD COLUMN`s.
- Old code never names the new columns, so it is safe on the migrated schema.
- New code rolled back after the migration: the columns are ignored. The README's rollback floor note says this correctly, with one gap (suggestion 4).

**Smoke**
- With `e2e`, `POST /v1/accounts/<uuid>/suspend` reaches `suspendAccount`. `isFounder` is false, so the answer is `404 {"code":"not_found","message":"no such route"}`.
- `GET /v1/artifacts?all=true` is refused in `listArtifacts` before any read, so the answer is the same 404 with no `artifactId`.
- Both steps will pass on production. `e2e` publishes have no account and are not limited.

## Blocking issues
None.

## Suggestions
1. **Misleading refusal text.** Located at `packages/core/src/capabilities.ts:577`. The founder-specific message is chosen only when the *latest* take-down is the founder's. When the owner has taken the page down again after the founder (P6), or an old founder row is still open (P5), the refusal says "that is not the latest take-down of this page". That is false, and `get_artifact` would send an agent in a loop. Check for any open founder take-down, as the store does.
2. **A racing update that is refused leaves its R2 file.** The README says "If the second of them loses, its file is removed again". That is true for publish and image, not for an update. `reviseArtifact` (around `capabilities.ts:510`) does not delete the file it wrote with `putFile`. In P1b, two pages had one write of room left and two updates were sent at once: the answers were `[201, 429]`, and 2 new R2 objects were created for 1 new version. Fix the code or the README.
3. **Before sign-in opens: the storage limit does not count orphan files.** This comes from the older §3.3 design ("Refused, the new file stays"). Every update that loses a conflict race leaves its file in R2, and the 100 MB limit does not count it. In P7, 8 updates on the same base gave `[201, 409×7]`, 8 new R2 objects and 1 new version. A stranger can therefore grow R2 without bound, at up to 1 MiB per losing racer, which defeats S2's aim on cost. This is not new and not a boundary, but it should be closed (delete the file of a definite conflict, or count it) before any stranger can sign in.
4. **README rollback floor: one case missing.** A rollback below T-0062 also lets an owner put back the founder's take-down. Add "or once the founder has taken down a person's page" to the floor note.
5. **No key gets 401, not 404, for the list parameters.** `listArtifacts` checks for a principal (`capabilities.ts:357`) before it looks at `accountId` or `all`. So no key gets `401` there, unlike the `404` that T-0061 chose for founder-only routes. This reveals nothing, so it is cosmetic.
6. **The storage message ignores a custom limit.** It always says 100 MB, even when the account's `limit_bytes` is lower. The author has already noted this.

## Not checked
- Production data: whether a founder take-down that was superseded is still open (P5's scenario).
- The real smoke run against speck.page.
- Browser tests (`npm run test:browser`). The diff does not touch them.
