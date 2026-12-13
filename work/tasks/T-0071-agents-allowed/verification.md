---
task: T-0071
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 1a85fd14ef7dc4c1351d9d61a2cbb726ed9d31df
verdict: pass-with-notes
---

## Criteria

`git rev-parse HEAD` → `1a85fd14ef7dc4c1351d9d61a2cbb726ed9d31df`; worktree clean before this file.

1. **Browser test: see, revoke, row gone, token refused at `/mcp`** → pass. `npm run test:browser` → `Test Files 11 passed (11); Tests 86 passed (86)`, including `workers/view/browser-test/agents.test.mjs` (3 tests): a grant made with the library's `createClient` / `parseAuthRequest` / `completeAuthorization` plus the real `/oauth/token` exchange is listed on `/keys`, Revoke is clicked in Chromium, the page lands on `?done=agent-revoked`, the row is gone (also after reload), the revoked token gets `401` at `/mcp` on the app host and the other agent's token still gets `200`. A name `<b>Other</b> agent` renders as text (`main b` count 0).
2. **Workerd tests** → pass. `npx vitest run --project workers` → `Test Files 22 passed (22); Tests 708 passed (708)`. `workers/api/test/agents.test.ts` (17 tests) covers: another account's grant id, a made-up id, a malformed id, `../../x` and `""` all give the identical `303 /keys?done=agent-refused` and B's grant survives; core `revokeMyAgent` returns equal `not_found` results for another account's id and an unknown id; newest-first ordering with a fake clock inserted out of order; Allow rule replaces both earlier grants of the same client, allows the 10th, refuses the 11th (`reason: "limit"`), allows a reconnect of one of the ten, is per-account, frees a place after revoke, refuses a suspended (and restores) and an unknown account, never names another account's grant.
3. **Flag off / KV failing** → pass. Flag off: test with a counting KV proxy records `[]` operations for `GET /keys?done=agent-revoked` and for `POST /keys/agents/revoke`; the revoke route's 404 body equals an unknown route's body. "Byte-for-byte as before" holds by construction (`workers/api/src/app.ts` `keys()`: with the flag off `heading` is `"Your keys"` and `${agents ?? ""}` is empty, so the template output is the same string as on `origin/main`; `KEY_RESULTS`, CSP and headers untouched); the test asserts title, heading and absence rather than a byte comparison (see suggestions). Flag on with every KV call throwing: `/keys` is `200`, has `<h2>Keys</h2>`, the make-key form and "The agents you allowed could not be loaded just now."; the error text does not leak.
4. **Checks** → pass. `npx tsc --noEmit -p .` exit 0; `scripts/deploy-guard` → `deploy-guard: ok (2 wrangler config(s))`; `shellcheck scripts/*` exit 0, no output; `npx vitest run --project view` → `11 files, 397 tests passed`; `npx vitest run --project smoke` → `1 file, 83 tests passed`; browser and workers as above. No existing test file changed except `workers/view/browser-test/stack.mjs`, which adds an optional `posthogToken` whose default `""` gives the same `POSTHOG_PROJECT_TOKEN:` argument as before. No assertion was weakened.
5. **After merge** → not checkable here (executive).

## Adversarial checks

- **Cross-account list/revoke.** `listMyAgents` / `revokeMyAgent` take the account only from `personOf` (session). The adapter calls `listUserGrants(accountId)` whose KV prefix is `grant:${accountId}:` (library `oauth-provider.js:6052`); `accountId` is a session UUID so one prefix cannot cover another account. `revokeMyAgent` checks the id against `GRANT_ID` (`^[A-Za-z0-9_-]{16}$`, matching the library's `generateRandomString(16)` alphabet), then only revokes an id found in this account's own list; the library's `revokeGrant(grantId, userId)` is itself keyed `grant:${userId}:${grantId}` (`:6126`). No path names another account's grant. Answers are identical for foreign, unknown and malformed ids (core and HTTP).
- **Form protection.** `revokeAgent` (`app.ts`) is a line-for-line copy of `revokeKey`: `formOf` (exact `Origin` = `APP_ORIGIN` origin, form content type, `MAX_FORM_BYTES`), session cookie, then `personOf(..., true)` checks `csrf` with `same()` before anything else. Missing session / wrong or missing csrf / other-site Origin / no Origin → `403`, GET → `404`, grant unchanged (tested).
- **Client name.** Shown only in `agentRow` as `<strong>${esc(agent.name)}</strong>`; `esc` covers `& < > " '`. It never reaches the title, a link, the `done` message (fixed `AGENT_RESULTS` keyed by `Object.hasOwn`) or a log. `agentId` is also escaped in the attribute. Name is trimmed and cut to 100.
- **Flag off.** `/keys` and the revoke route call `isOauthEnabled` first and touch `agentGrants` only when on; `authorizationServer(env)` is built inside each adapter call, not at import. No KV op (tested with a proxy).
- **KV failing, flag on.** All adapter calls (including building the library object, and `toISOString` on a malformed `createdAt`) sit inside the core's `try`; result is `unavailable`, rendered as a fixed section message or `?done=agent-failed`. The top-level `catch` in `handleApp` is not reached, so no 500.
- **Secrets.** No new `logEvent`; core returns only `agentId`, `name`, `allowedAt` (test asserts no `clientId`/`userId`/`encrypted` in the result). The page carries the grant id only as the hidden Revoke field.
- **`mayAllowAgent`.** Validates `accountId` against `ACCOUNT_ID`; checks `accountIsActive` (D1 `suspended_at IS NULL`, unknown account → no row → refused) before reading grants; `replace` is drawn only from this account's list filtered by exact `clientId`; limit counts distinct *other* client ids, `>= 10` refuses, so the 11th distinct client is refused and the 10th and a reconnect are allowed. It revokes nothing.
- **Test-only entry and `/__allow`.** `workers/api/wrangler.jsonc` `"main": "src/index.ts"`; `oauth-api-entry.mjs` lives in `workers/view/test/fixtures/` and is referenced only by `agents.test.mjs` (grep). Nothing under `workers/api/src` imports it, so it cannot be bundled into the product Worker; `deploy-guard` passes.
- **`unavailable` error code.** Added to `ErrorCode` and `STATUS` (503) only; no pre-existing capability returns it (only the three new functions do), so no existing HTTP or MCP answer changes.
- **Scope.** No changes in `scripts/`, `.github/`, `infra/`, the viewer Worker's source, or governance files.

## Alignment

Serves INIT-003 / R-0011 task 3 as contracted. AP-009: authorization lives in `capabilities.ts`; adapters only map results. AP-003: the core sees grants through a small `AgentGrants` interface, as `findGrant` was supplied in T-0070, and imports no library type. AP-014/AP-017: proven by workerd tests with the library's own helpers and a Chromium test against the local stack. README documents the route, the flag-off behaviour, the metadata shape for task 4 and the eventual-consistency caveat (correction 5). Correction 6 (replace on reconnect) is implemented in `mayAllowAgent`.

## Blocking issues

None.

## Suggestions

- The flag-off test asserts title, heading and absence, not a byte comparison with the page before this change; the code makes it identical, but a snapshot of the flag-off `/keys` body against a fixed expected string would pin criterion 3's wording.
- Agent rows reuse the `.key` CSS class, so the browser test's `.key` count would also count key rows if a key were made in that test; a distinct class (or scoping to the section) would make the test and later styling less fragile.
- A grant whose code is never exchanged counts toward the limit of 10 for up to 10 minutes (author-noted); task 4 may want to say so on the refusal or not count them.
- `listGrants` silently stops after 10 pages of 100; unreachable at a limit of 10, but a truncated list then feeds the limit count. Harmless at this stage.
- With the flag off, `/keys` now asks `isOauthEnabled` on each load (cached by the flag TTL); behaviour is unchanged, only a possible PostHog round trip.

## Not verified

- Production deploy and smoke with the flag off (criterion 5): this session cannot reach speck.page.
- KV eventual consistency of revoke across locations: not reproducible locally (stated on the page and in the README).
