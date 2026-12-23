---
task: T-0239
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 86435e06777db5b7e6627404d4350a1cdb8e2416
verdict: pass
---

# T-0239 verification

## Blocking findings

None.

## What counting costs in D1 (read in the code, and measured on local Workers with the limits replaced by in-memory stand-ins at their real numbers)

- **What writes.** Every request with a valid key or token (`requests`, not only refusals; a second write if it is refused, and a JSON-RPC batch counts twice), each refused key, token or cookie, each limited sign-in and each failed callback. Not: a request with no credential (200 sent, 0 writes) and a signed-in browser's ordinary requests. One upsert is 1 row written and 1 row read (measured).
- **It is awaited on the request.** A write made 1,500 ms slow made the request take 1,512 ms and still answer 200. A failing write is dropped: 20 of 20 good requests answered 200. There is no time limit on it.
- **Normal use.** About 40 writes for the first 40 requests of a credential, then thinned: about 80 for 300 requests in one isolate. Every new isolate adds at least one. A few hundred to low thousands a day, never more than about the number of requests.
- **A flood from strangers, one isolate, 3,000 wrong keys:** 90 rows, whether from one address (60 answered 401, the rest 429) or a new address each. From an empty count, with 50 ms writes and 100 requests at once: 181 rows. Refused-from-memory requests write once per 100.
- **Many isolates.** Each starts with "total 0", so it writes for every event until its first write returns, then adopts the global count. Writes are about: 40, plus isolate starts × requests in flight at the start, plus requests / 100. Emptying the memory every 20 requests with 50 in flight (far worse than real) gave 2,497 rows for 3,000 requests: thinning is then nearly lost.
- **Can a stranger use up the day's 100,000 rows? Not in practice, and never before the service is down anyway.** A stranger's request writes at most 1 row (2 only for a failed sign-in callback that also carries a false session cookie, in a new isolate each time). The account is on Workers Free (`infra/MANUAL.md`, founder's check of 2026-12-15), which stops at 100,000 requests a day. So 100,000 rows would need nearly every one of the day's 100,000 requests to land in an isolate that has not yet had its first answer. With thinning working, 100,000 requests are about 1,100 rows plus the isolate starts. Reads are the same number, against 5 million. A signed-in person who makes and revokes keys in a loop gets a fresh count per key, but making a key already writes more rows per request than this does.
- This bound rests on Workers Free. On a paid plan the request stop goes away: judge it again then.

## Other points checked

- **Who sees what.** With three accounts on local Workers: A saw only its own key's notice, B nothing (`service: null`), the house account only the service's. A publish key on `/_api/notices` gets 403, nothing gets 401, `/v1/notices` and `/v1/abuse` 404, and no MCP tool has it. Stored rows held ids, labels and numbers only: not the key name (made with markup in it), key, cookie or address.
- **Migration 0030.** Two new tables, nothing existing altered; applies after 0029; the older code never names them.
- **`rollback.test.ts`:** a fair addition to a list.
- **`wait.test.ts`:** acceptable, but its new comment is wrong. The test held one check of a waiting agent to 6 rows read, the same each time. Each check is its own HTTP request (`tasks/get` every 30 s), so a check now really reads 7 rows and may write one; without the exclusion the test says 7 and 7. The test still guards what it was for: a check's own reads do not grow. One more row is harmless (2,880 checks a day).
- **Nightly check.** In the existing `17 3 * * *` cron; no change to `wrangler.jsonc`. Run twice it leaves the same rows. Rows older than 30 days go, found by the primary key.
- **Screen.** At 390 px no sideways scroll (390 of 390) with long notices, for a person and for the founder. Revoke beside a notice revoked the key (401 after).
- **The viewer** is unchanged: the only file under `workers/view` in the diff is a browser test.

## Suggestions (none blocks)

1. **The README does not say the thresholds are untested guesses.** It only lists them, and `abuse.ts` says they are "argued in" that README section, where there is no argument. `result.md` says it; move that sentence there.
2. **"Strangers" is not always true.** The founder's own expired agent token or ended session is counted there and shown as "Strangers: N keys or sign-ins were refused". "Callers with no valid key or sign-in" would be.
3. **An honest waiting agent will look unusual.** `wait_for_state` checks every 30 s, so a little over 4 hours of waiting is 500 requests, and the key says "far more than usual … Not you? Revoke it." Leave `tasks/get` out of `requests`, or raise the floor.
4. "none in the days before" also shows when the average rounds to 0, and in the first week when nothing was counted yet. "Few or none counted" would be true.
5. The README's "about 1,100 rows for 100,000 requests" holds for one isolate; add the isolate caveat that is in `result.md`.
6. `ctx.waitUntil` for the write would take its latency off the request.
7. Correct the comment in `wait.test.ts` (above).
8. A revoked key's row still says "Not you? Revoke it."
9. If the nightly e2e clean-up throws, the abuse check does not run and that day is never checked.

## What was run

- `npm run build:app`, `npm run check`, `npm run lint:react`: exit 0. `scripts/deploy-guard`: ok (2 wrangler configs).
- `npx vitest run --project workers`: 72 files, 1817 passed.
- `npx vitest run --project smoke`, alone: 55 passed.
- `npx vitest run --config vitest.browser.config.ts access-account-react app-react`: 2 files, 32 passed.
- Mutations, each restored: owner filter removed, service warnings to everyone, thinning removed (1 test failed for each); a failed write thrown instead of dropped (5 failed).
- The local Workers trial described above, from scratch files outside the repository.

## Not verified

- The view project was not run (`node_modules/@ui-sdk` is absent here).
- Nothing ran against production: real D1 latency, how many isolates Cloudflare starts, and the real rate-limit bindings are not measured.
- An agent's notice was checked by the test only, not on the screen.
