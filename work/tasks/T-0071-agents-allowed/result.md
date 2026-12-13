# T-0071 result: agents you allowed, on the keys page (R-0011 task 3)

## Files changed
- `packages/core/src/capabilities.ts`, `packages/core/src/index.ts`: `listMyAgents`, `revokeMyAgent`, `mayAllowAgent`, the `AgentGrants` interface the adapter supplies, `MAX_ALLOWED_AGENTS` (10), `AGENT_NAME_MAX` (100), and a new error code `unavailable` (a store did not answer).
- `workers/api/src/oauth.ts`: `agentGrants(env)`, the adapter from the library's `listUserGrants` and `revokeGrant` to `AgentGrants`.
- `workers/api/src/app.ts`: the "Agents you allowed" section and `POST /keys/agents/revoke`, both behind `isOauthEnabled`.
- `workers/api/src/http.ts`: `unavailable` maps to 503 (the type requires every code; no HTTP route returns it yet).
- `workers/api/test/agents.test.ts` (new, workerd), `workers/view/browser-test/agents.test.mjs` (new), `workers/view/test/fixtures/oauth-api-entry.mjs` (new, test-only entry), `workers/view/browser-test/stack.mjs` (new option `posthogToken`, default unchanged).
- `workers/api/README.md`: documented.
- `work/tasks/T-0071-agents-allowed/contract.md`: `status:` only.

## How each criterion is met
1. **Browser test** (`agents.test.mjs`): signs in, an agent is allowed with the library's helpers (`createClient`, `parseAuthRequest`, `completeAuthorization`, then the code exchange at `/oauth/token`), `/keys` lists it, Revoke removes the row, and its token gets `401` at `/mcp` on the app's host while another agent's token still works. The flag is on through a test-only entry script (the flag answered in the stub, plus a `POST /__allow` route that exists only in that file).
2. **Workerd tests** (`agents.test.ts`): another account's grant is neither listed nor revocable, and the answer is identical to an unknown or malformed id (page and core); newest first (fake clock); the Allow rule replaces earlier grants of the same client, refuses the 11th different client (the 10th and a reconnect of one of the ten are allowed; revoking frees a place; another account is unaffected), refuses a suspended or unknown account, and never names another account's grants.
3. **Flag off**: title/heading "Your keys", no section, `done=agent-…` ignored, the revoke route answers exactly as an unknown route, and a counting KV proxy records no operation. **Flag on, KV failing**: `/keys` is `200`, the keys and make form are there, and the section says the agents could not be loaded; the revoke answers a fixed message; the core returns `unavailable` Results, never throws.
4. See verification below. `shellcheck scripts/*` printed nothing. I did not touch scripts or `scripts/smoke`, so no smoke or script test was run.
5. After merge, by the executive. With the flag off nothing changes in production behaviour.

## Verification (real output)
```
scripts/deploy-guard            -> deploy-guard: ok (2 wrangler config(s))
npx tsc --noEmit -p .           -> (no output, exit 0)
npx vitest run --project workers -> Test Files 22 passed (22); Tests 708 passed (708)
npx vitest run --project view    -> Test Files 11 passed (11); Tests 397 passed (397)
npm run test:browser             -> Test Files 11 passed (11); Tests 86 passed (86)
shellcheck scripts/*             -> no output
scripts/work-check lint          -> work-check: 68 task(s) ok
```
The new files: `agents.test.ts` 17 tests, `agents.test.mjs` 3 tests. No existing assertion was changed.

## Limitations
- The Allow rule counts a grant whose code was not yet exchanged (it lives 10 minutes in KV) as an agent until it expires.
- `listGrants` reads at most 10 pages of 100 grants for one account (a bound, never reached at a limit of 10 clients).
- Revoke cannot be proven instant: in production KV may take about a minute to reach every location (stated on the page and in the README).
- No `scripts/smoke` step: nothing here is reachable in production with the flag off other than an unknown route.

## Proposals
- Task 4 could add a smoke step once the flag is on for `e2e`.

## What task 4 needs to know
- **Grant metadata shape:** `metadata: { clientName: string }`, at most 100 characters (`AGENT_NAME_MAX`; the page cuts at 100 anyway), the client's display name from its metadata document. Nothing else, no secret. When absent or blank the page shows "An agent". "When it was allowed" comes from the grant's own `createdAt` (Unix seconds), not from metadata.
- **Calling the Allow rule:** `mayAllowAgent({ accountId, clientId }, { store, now, grants })` from `@spectral/core`, with `grants = agentGrants(env)` from `workers/api/src/oauth.ts` and `store = artifactStore(env)`. It returns a `Result`:
  - `{ ok: true, value: { allowed: true, replace: string[] } }`: complete the authorization. Replace the earlier grants of the same client either by passing `revokeExistingGrants: true` to `completeAuthorization` (the library then ends that user's earlier grants of that client; its default is `false` for a URL `client_id`) or by calling `revokeGrant` for each id in `replace`. Both only touch this account's grants.
  - `{ ok: true, value: { allowed: false, reason: "limit" } }`: the account already has 10 other agents; show a refusal that says to revoke one on `/keys`.
  - `{ ok: true, value: { allowed: false, reason: "suspended" } }`: suspended or unknown account.
  - `{ ok: false, error: { code: "unavailable" } }`: KV or D1 did not answer; do not complete the authorization. `invalid_request` for a malformed account id or empty client id.
- Ask it after sign-in and before `completeAuthorization`, with the account from the session. It does not re-check the session; the caller does.
- A new grant appears on `/keys` at once (the section reads KV on each load).
