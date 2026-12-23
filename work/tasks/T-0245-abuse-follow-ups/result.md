---
task: T-0245
---

# T-0245 result

## Done
1. **The count never slows a request.** `note` (`workers/api/src/abuse.ts`) hands the D1 write to `ctx.waitUntil`; a failed one is still dropped by `countAbuse`. `ctx` is passed from `index.ts` through `rateLimit`, and through `handleApp` for the failed sign-in count. Without a context (tests calling `fetch` by hand) the write is awaited.
2. **A waiting agent is not "unusual".** A `tasks/get` message is left out of `requests` (`countedRequests`, core), alone or in a batch. It still counts against the rate limit, and its refusal is still counted. The method is read from the body, not from the `Mcp-Method` header, so a header cannot hide another request. A single message is parsed for this only up to 16 KB.
3. **Wording.** The words moved to `workers/api/app/src/lib/notice-words.ts` (no imports, so the workers tests read them).
   - "Callers with no valid key or sign-in", and the card says this includes the founder's own expired agent tokens and ended sessions.
   - "None in the days before" only for no request at all. An average that rounds to 0 is now stored unrounded (same column, no migration) and reads "fewer than 1 a day in the days before".
   - In the first week of a key or agent (notice day less than 7 days after it was made or allowed): "in its first week, so there is no usual yet". The app works this out from the date on the same row.
   - A revoked key's notice has no "Not you? Revoke it."
4. **README** and the comment in `abuse.ts`, as the contract says.
5. **`wait.test.ts` comment.** Corrected. The contract's "one of them the count" holds for the `wait_for_state` call the test makes (7 rows). Since item 2, a later `tasks/get` check writes no count, and the comment says so.

## The write bound
Waiting for the write never stopped concurrent requests: while a new isolate's first write was in flight, every one of them wrote. So the step now uses the day's count **or what this isolate has itself seen**, whichever is more.

Rows written by one new isolate for one counter, simulated on `countAbuse` (old step against new; "delay" is how many further events arrive before a write is answered):

| Events | delay 0 | delay 50 | never answered |
| --- | --- | --- | --- |
| 100 | 61 → 61 | 94 → 61 | 100 → 61 |
| 3,000 | 135 → 131 | 181 → 131 | 3,000 → 131 |
| 100,000 | 1,105 → 1,101 | 1,151 → 1,101 | 100,000 → 1,101 |

- A flood writes no more than before, and with many requests in flight far fewer.
- **Where it can write more:** one caller that sends requests one after another used to wait for the isolate's first write, then thin by the day's count. In a new isolate on a count already large, it can now write for each request that arrives before that answer, at most about 40. With a day count of 1,000 and 100 events: 2 rows before, 45 if 50 events arrive within one write. With 1 event per write time: 2, unchanged.
- Per isolate the most is now about 40 rows, then thinned. The total still depends on how many isolates Cloudflare starts.

## Changed existing tests
No assertion of T-0239's tests changed. `abuse.test.ts` gained tests, imports and an `afterEach` that restores spies. `wait.test.ts`: the comment only.

## Checks
- `npm run build:app`, `npm run check`, `npm run lint:react`: passed. `scripts/deploy-guard`: `ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 72 files, 1826 passed.
- `npx vitest run --project smoke`: 55 passed, 299 s on a machine at load 11 (other test runs). One full pass of the script alone: 13.9 s with the change, 13.8 s without.
- `npx vitest run --config vitest.browser.config.ts access-account-react`: 20 passed.
- Mutations, each restored: write awaited again (the slow-write test failed, 1,510 ms); `tasks/get` counted (600 checks: 595 counted, failed); step without "seen" (3,000 writes against under 150); old words (the 3 wording tests failed).
- Screen at 390 px (×2), looked at, not committed: the new words, a revoked key without "Revoke it", no sideways scroll.

## Not done, not verified
- Nothing ran against production. How large a real client's `tasks/get` body is was not measured; over 16 KB it would be counted as before.
- A stolen key that only sends `tasks/get` never looks unusual. It is still rate limited, and each check reads one page's state.
- House keys have no creation date, so their notices have no first-week wording.
- The first-week wording uses the browser's clock for the notice's day.
- A notice stored before this change with an average rounded to 0 reads "none in the days before" until it ages out (7 days).
