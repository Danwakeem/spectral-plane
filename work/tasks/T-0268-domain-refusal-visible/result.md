---
task: T-0268
status: in-review
---

# Result

## What changed

- **Log lines** (new record class in `packages/core/src/log-guard.ts`; the guard's rules are unchanged: closed words and numbers, checked at write time):
  - `{"event":"domain_cloudflare","op":"create","status":403,"codes":[10000]}` for every custom-hostnames call that is not a success. `op`: `quota`, `create`, `get`, `find`, `recheck`, `remove`. `status`: `null` for a thrown fetch or timeout; `200` for an answer not of the documented shape. `codes`: at most five integers. A `404`/`1436` ("not there") is logged too, as it is not a success.
  - `{"event":"domain_dns","status":500}` for a failed DNS read.
- **Kind:** the client throws `hostnameFailure("refused" | "silent")`; the capability picks the words. Refused (401, 403): "custom domains are not set up correctly on our side yet. Nothing is wrong with your record. The problem has been logged for the operator."
- **Stale message:** once DNS is right and a Cloudflare step of a check fails, a stored record problem (`noRecord`, `proxied`, `wrongTarget`) becomes state `failed`, reason "Your record was found. The certificate has not been set up yet, so check again later." It goes through `setDomainState` (state, reason, checked_at only), so no place is taken or freed. A refused create gets the same state instead of `issuing`, since nothing was made.
- A refused create or `get` now reaches the person (both were swallowed). A silent one behaves as before, except that a stale record problem is dropped.
- README (API, one line in the viewer's Logging section) and `infra/MANUAL.md` (no expiry; what to do when not set up).

## Departures from the contract

1. **A refused create does not "take no place".** The place is reserved before the create is sent. Undoing it would free a place without Cloudflare's definite "not there", so it stays, as for any unanswered create; the cron or a later check settles it. A refused quota call (the first call, the likely live case) takes none.
2. **The words do not say the operator "has been told".** Nothing notifies anyone, so they say the problem has been logged.

## Acceptance criteria

1. New tests in `workers/api/test/domains.test.ts`. Mutations, each run alone over the domain test files (84 tests): log record dropped: 5 failed; old words for a refusal: 5 failed; stale reason kept: 7 failed.
2. `log-guard` view tests pass (46); the test with a hostname and token-like string in Cloudflare's message asserts the exact whole line.
3. See checks. No existing assertion changed. The stand-in gained a `refuse` switch.

## Checks

Run in a scratch clone with `npm ci` (the shared `node_modules` lacks `agents`): `npm run check` 0; `vitest --project workers` 0 (2054 passed); `--project view log-guard` 0; `--project smoke` 0 (55 passed); `scripts/deploy-guard` 0; `scripts/deploy-guard.test.sh` 0 (723 passed); `build:app` and the `domain-react` browser test 0. The full view and browser suites were left to CI.

## Not done or uncertain

- Nothing was seen live: which call the founder's token fails on, and with what codes, is still unknown until the deploy's log line.
- Within five minutes of a refused create, a check where `find` succeeds (a token that may read but not edit) still shows "issuing", as for any unanswered create.
- `connect`, `remove` and the cron only log a refusal. The 50-place "no room" answer does not clear a stale record message.
