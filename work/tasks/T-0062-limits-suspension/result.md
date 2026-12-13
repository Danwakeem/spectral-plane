---
task: T-0062
author: worker
---

## Summary
Per-account limits, suspension and the founder's reach, all in `packages/core/src/capabilities.ts` (AP-009), with the SQL in `workers/api/src/store.ts` and migration `0007_limits_suspension.sql` (nullable columns only: `accounts.suspended_at`, `limit_bytes`, `limit_pages`, `limit_per_day`; `suspended_at` did not exist before).

- Limits: `ACCOUNT_LIMITS` (100,000,000 bytes, 200 pages, 200 writes a UTC day, 5 keys) is the one place the numbers are. The guard is SQL inside the statement that writes (`guardSql`): artifact insert in `create`, version insert in `addVersion`, image insert in `addImage`; the dependent rows only insert if the first did. A read-only `breach` check runs first so a refused request writes no file; a race loser's file is deleted. Refusal is `429 limit_reached` (new error code) naming the limit. House keys and `e2e` have no account and are not limited.
- Suspension: `suspend_account` / `restore_account` (HTTP `POST /v1/accounts/<id>/suspend|restore`), founder only. `findAccountKey` joins `accounts` (suspended keys are not found: 401); the viewer's reads (`readLinked`, `readImage`, `isLinkLive`, `readLinkedSlots`, `changeSlotAsGuest`) add a `NOT suspended` condition, so links answer as unknown at `/a/`, `/i/`, `/s/`. No take-down rows.
- Founder's reach: new `mayReach` (founder on any non-e2e page) for get, read, take down, put back; revise, state, images stay on `mayActOn`. `list_artifacts` takes `accountId` or `all` (founder only; others get "no such route"); entries in an `all` list carry `account`.
- Founder take-down: `putBack` refuses non-founder callers while any founder take-down on the page is undone-less, which also stops "owner takes it down again, puts that back". The founder's put-back ends its earlier take-downs too. Owner sees a 409 saying so.

## Acceptance criteria
1. Limits refused, message names it, nothing stored, house never limited -> `workers/api/test/limits.test.ts` "the limits of S2" (pages, storage incl. restore and images, daily, race for each, image race, per-account, house/e2e unlimited; row and R2 counts compared before/after).
2. Suspend: key 401, links unknown at /a/ /i/ /s/, restore brings back -> `limits.test.ts` "suspension" (core view functions, byte-equal to an unknown link) and `workers/view/test/suspension.test.mjs` (real viewer: status, full header set, bytes; neighbour and house pages unchanged).
3. Founder takes down, owner put-back refused, founder put-back works -> `limits.test.ts` "a take-down by the founder" (HTTP and MCP, plus the re-take-down trick and a house page) and the viewer test.
4. Only founder suspends/restores/reaches -> `limits.test.ts` for house key, `e2e`, person's key, no key, and a web page (Origin / Sec-Fetch-Site).
5. Existing behaviour -> all suites pass; smoke gained two steps (e2e refused suspend and `?all=true`, with passing and failing cases in `smoke.test.mjs`).

## How to verify
`scripts/deploy-guard && scripts/infra-guard`; `shellcheck scripts/*`; `npx tsc --noEmit -p .`; `npx vitest run --project workers` (17 files, 575 tests); `--project smoke` (47); `--project view` (11 files, 397); `scripts/work-check lint`. All passed in the worktree.

## Limitations and follow-ups
- Existing tests changed (no assertion weakened): `accounts.test.ts` "a house key and e2e ... get not_found for a person's page" no longer loops over the `founder` key (T-0061 asserted the founder was kept out; this contract gives it reach; the new tests cover the founder). `api.test.ts` tool list gained `suspend_account`, `restore_account`. `rollback.test.ts` migration list gained `0007`.
- Behaviour change for house keys: a non-founder key cannot put back while a founder take-down is still open on the page, including house pages. Old production rows with an open founder take-down (an earlier one under a later agent take-down) would also block an agent put-back; the founder can put back.
- A restore counts its version's bytes again toward storage (conservative). There is no route to set an account's own limits; only the `limit_*` columns, by hand.
- Not run: nothing against production or Cloudflare. A rollback floor note was added to the API README (suspension and limits).
- Not covered by a test: the storage message always says 100 MB even for an account with a lower custom limit.

## Proposals
none
