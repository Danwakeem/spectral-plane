---
task: T-0061
author: worker
---

## Summary
Accounts that own pages, and personal keys (R-0010 §6.1, task 2, no invitations, no sessions, no `links.link_id`).
- `workers/api/migrations/0006_accounts.sql`: `accounts`, `account_keys` (id, SHA-256 fingerprint unique, account, name, created, revoked), and nullable `artifacts.owner` (add-only; old code never names them, and a page it makes has no owner, i.e. a house page).
- `packages/core/src/capabilities.ts`: one `mayActOn(principal, createdBy, owner)` rule used by get, read, revise, take down, put back, preview image, set/read/wait state; `listArtifacts` passes the owner to the store. A person's key acts only where `owner === its account`; a house key and `e2e` only where there is no owner (e2e kept apart as before). Pages a person's key publishes get its owner. `get_artifact` strips `owner` from its answer. New `createAccount`, `createAccountKey`, `revokeAccountKey`: `founder` label only; everyone else (house key, e2e, person's key, no key, web page) gets `not_found "no such route"`, the unknown-route answer (documented in the README).
- `packages/core/src/auth.ts`: `authenticate(key, env, findAccountKey?)` checks Worker secrets and the old list first, then one D1 read of a live `account_keys` row by fingerprint; label `user:<account id>`, `via: "account-key"`. Nothing is cached, so a revoked key gets 401 on the next request.
- `workers/api/src/{store,context,http,mcp,flags}.ts`: store methods (the 5-live-key limit is one INSERT...SELECT, so two requests cannot both take the fifth place), routes `POST /v1/accounts`, `/v1/accounts/<id>/keys`, `/v1/accounts/<id>/keys/<keyId>/revoke`, MCP tools `create_account`, `create_account_key`, `revoke_account_key`; flag id `user:<uuid>` instead of `guest`. These routes log nothing.
- `workers/api/README.md` documents all of it. `scripts/smoke` gains one step (the e2e key is refused `404` on `POST /v1/accounts`, no key in the answer) with a failing case.

## Acceptance criteria
1. Own key publishes, lists only its pages, updates, takes down, puts back, over HTTP and MCP; whoami is `user:<id>` -> `accounts.test.ts` "publishes, lists only its own pages...".
2. `not_found` for a house page, e2e page and another account's page, by id and link, through all 18 HTTP/MCP calls, identical to an unknown page; a house key, other house key, e2e and founder get the same for a person's page; lists exclude, also through cursors -> "gets not_found...", "never sees a page...", "get not_found for a person's page...".
3. Revoked key: 401 with `WWW-Authenticate` on HTTP and `unauthorized` on MCP; the account's other key still works; a sixth live key is `409`, a revoke frees a place -> "revoking and limits".
4. Existing keys: all existing tests pass; smoke is unchanged except for the added step.
5. Founder only: house key, other house key, e2e, person's key and no key, over HTTP and MCP, get the unknown-route answer and change no rows; a founder key sent from a web page (`Origin`, `Sec-Fetch-Site`) is refused; the key is stored only as a fingerprint, is absent from every table dump, other answers and PostHog request bodies. Logging is the closed set in `log-guard.ts`; no new event was added.

## Threat model, line by line
Covered by `workers/api/test/accounts.test.ts` (14 tests): person's key never reaches house/e2e/other account pages (by id, link, list, cursor, MCP); house key and e2e never reach a person's page (founder exception is task 3, and the founder key is also refused here); new key shown once, fingerprint only; only `founder` makes accounts/keys; revoked key stops next request; a key made for one account cannot act as another (body cannot name an account; revoke with another account's key id is `404` and changes nothing).

## How to verify
`npx vitest run --project workers` -> 559 passed (15 files). `npx vitest run --project smoke` -> 45 passed. `npx vitest run --project view` -> 395 passed. `scripts/work-check lint` -> "58 task(s) ok". `npx tsc --noEmit -p .` clean.

## Limitations and follow-ups
- Existing tests changed (nothing weakened, only extended): `api.test.ts` tool list gains the three new tool names; `rollback.test.ts` migration list gains `0006_accounts.sql`; `keys.test.ts` gets `beforeAll(migrate)` because an unknown key is now looked up in `account_keys` last. `vitest.config.ts` gains a test-only `founder` entry in the test key list.
- MCP `tools/list` shows the three tools to every caller; they refuse as an unknown route. Hiding them needs the principal at server build time.
- Production proof with a throwaway account (R-0010 task 2 criterion 5) and the connector step (6, out of scope) are not done: no request was sent to production, and the smoke has no founder key.
- During a deploy, old code still running against the migrated schema lists person-owned pages to house keys (old list query has no owner filter); no person has an account until the founder makes one, so nothing is exposed at deploy time.
- Account suspension, limits other than 5 keys, `HOUSE_GITHUB_ID` and sessions belong to later tasks.

## Proposals
None.
