---
task: T-0070
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 2c20c88d82f9c4502c8f81a2c9ffbb7f33540768
verdict: pass-with-notes
---

## Round 1 (2026-12-13), at 2c20c88d82f9c4502c8f81a2c9ffbb7f33540768

**Scope:** `git diff $(git merge-base origin/main HEAD)..HEAD`, base cb816ac, 24 files. Risk class `boundary`. I read the contract, R-0011's named sections and T-0067's "Corrections the build contracts must carry" before `result.md`. The T-0069 files that a two-dot diff against origin/main shows as removed are not part of this change.

**How I probed:** I ran every listed suite. I added a throwaway workerd probe file (`workers/api/test/zz-reviewer-probe.test.ts`, 11 tests, now deleted), ran 13 source mutations against `oauth.test.ts` (each restored), ran `npm ci` on a scratch copy, and compared the lockfile with the registry. I made no call to production, PostHog, Cloudflare or GitHub.

**No blocking findings.** Every acceptance criterion this task can show is met. With the flag off, existing behaviour is unchanged on both hosts (the only difference is during a D1 outage, Suggestion 1). The three boundaries hold: publish keys, take-down, and what the viewer serves. The viewer is untouched.

## Acceptance criteria

1. **Pass.** `oauth.test.ts` (23 tests) makes a grant with the library's helpers (`createClient`, `parseAuthRequest`, `completeAuthorization`) and exchanges the code at our `/oauth/token`. The token then publishes at the app's `/mcp`, and the page appears in that account's list, read with both the key and the token. Every refusal the contract lists is covered, and mutations prove the tests catch it (below).
2. **Pass.** With the flag off, all 691 workers tests pass. Only one existing stub changed (`my-keys.test.ts`, see question 5), and no assertion was weakened. The test "with the flag off…" counts KV operations through a proxy and finds zero. My own probe repeats that count on both hosts: `/mcp` with no credential, with an unknown key and with `x:y:z`; `/v1/whoami` and `/v1/artifacts`; GET and POST on the three new paths and `/authorize`. The count is zero.
3. **Pass.** See "Commands".
4. **For the executive after merge.** From the code, the first run with the flag absent takes the smoke's OFF branch. See question 8.

## The questions asked

**1. Flag off (the state that ships).**
- With an unknown key `abcdef…1234` and with `x:y:z`, my probe compared full responses (status, every header except `date`, and body) and found them identical at:
  - `/mcp` on both hosts;
  - `/v1/whoami` and `/v1/artifacts` on both hosts.
- On both hosts, GET and POST to `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource/mcp`, `/oauth/token` and `/authorize` answer byte for byte like `/no-such-thing`.
- KV is never touched.
- Changing the stub back to every flag on makes exactly 3 tests in `my-keys.test.ts` fail. Each is a refused credential at the app's `/mcp` that now gets the designed `401`.
- **Can a key contain a colon?**
  - A `KEY_…` secret's value must be `^[A-Za-z0-9]{32,128}$` or `sha256:<hex>` (`auth.ts` `KEY_FORM` and `FINGERPRINT_FORM`). The `sha256:` form is stored in the secret and never sent as a bearer, so no `KEY_…` key has a colon.
  - Account keys are letters and digits.
  - The legacy `PUBLISH_KEY_HASHES` list stores only a hash, so its keys have no format rule. A legacy key with a colon would be taken for a token, but only at the app's `/mcp` with the flag on. The result says today's keys are 64 hex characters. See Suggestion 4.
  - With the flag off, nothing changes for any key.

**2. Flag on: where a token works.** A real token is accepted at `https://app.speck.page/mcp`, including spelled `https://APP.SPECK.PAGE` or `:443` (the URL normalises both) and with the scheme `bearer` in lower case.
- **Refused, never `200` and never `500`, on both hosts:**
  - `/mcp` on the workers.dev host;
  - other ports and look-alike hosts: `:8443`, `app.speck.page.evil.example`, `x.app.speck.page`;
  - `/v1/whoami` and `/v1/artifacts`;
  - `/mcp/`, `//mcp`, `/MCP` and `/mcp%2F`.
- **`Origin` and `Sec-Fetch-Site`:** a request with `Origin: https://app.speck.page`, `Origin: null` or `Sec-Fetch-Site: none` gets `401`.
- **Grants that do not name a real account:** grants issued with `userId` `founder`, `e2e`, the all-zero UUID, or an upper-case UUID (no such account) get `401`. The UUID check and `accountIsActive` (D1) both refuse them.
- **Ownership:** a token's principal is `{label: user:<id>, via: oauth, account}` with no `house`, so `mayActOn` gives it exactly the account key's rights.
- **Suspension:** suspension is refused on the next request. So is the account's key.
- **Tampered tokens:** a token with a character appended, a leading or trailing colon, or its last character changed gets `401`.
- **Revoked grants, look-alike tokens and KV failures** are refused in `oauth.test.ts`. My probe repeats the KV case: when KV throws at `/mcp`, `a:b:c` gets `401` and an account key still gets `200`.
- **Audience:** a token issued without a `resource` parameter is accepted at `/mcp`. That is harmless, because only one resource is declared.

**3. Checks a token could skip.** No check is skipped:
- The `Origin` and `Sec-Fetch-Site` rule runs in `principalOf` before the colon branch (mutation M10).
- Suspension is checked per request (M6).
- The per-account limits key on `principal.account`, which a token sets. `oauth.test.ts` covers this with `limit_pages = 1`.
- Other flags see `user:<id>`.

No rate limit lives in the key path.

**4. Token endpoint.** My probe sent four requests:

| Request | Result |
| --- | --- |
| `client_assertion` with percent-encoded names | `400 invalid_request` before the library |
| `client_assertion` with `Content-Type` in mixed case with `; charset` | `400 invalid_request` before the library |
| `multipart/form-data` | refused by the library's own content-type check (`dist/oauth-provider.js:3291-3299`), which matches ours, so multipart cannot bypass the refusal |
| a body of 20 KB | `400` "too large" |

None of these requests wrote to KV (no `put` or `delete`).

Nothing secret is logged:
- the code has no `console` (`deploy-guard`);
- `onError` is silent;
- the `401` body and headers do not echo the bearer;
- the PostHog id for this flag is the constant `guest`.

**5. The `401`.** With the flag on, a valid account key, the `e2e` key and a legacy agent key at the app's `/mcp` get `200`, with no challenge and no PostHog call for this flag. The `my-keys.test.ts` stub hides no regression: the three tests it affects now prove the shipped flag-off answer, and `oauth.test.ts` checks the flag-on `401` for a refused key.

**6. The flag memo.**
- No `setTimeout` or `setInterval` in `workers/api/src` or `packages/core/src`. The memo compares `Date.now()` with a stored value.
- It fails closed: with PostHog throwing, 5 requests make 1 PostHog call and are all off.
- It is its own module variable (`oauthAnswer`), separate from the provider's cache, and `resetFlags` clears it. It cannot change another flag's answer, because other flags never read it and it reads the provider with only this key.

**7. Config and lockfile.**
- `wrangler.jsonc` has `kv_namespaces: [{binding: OAUTH_KV, id: 0ddbd6a0328c41e991045bad17a77343}]` and `compatibility_flags: ["global_fetch_strictly_public"]`.
- `scripts/deploy-guard` and `scripts/infra-guard` are ok.
- In the lockfile, `integrity` equals the registry's `dist.integrity` (`sha512-ftx1R3/q9Qf…CWCg==`, from `npm view`).
- `npm ci --ignore-scripts` on a `git archive HEAD` copy under `$TMPDIR/spectral-plane/T-0070/` exits 0, installs the library, and leaves `package-lock.json` byte-identical.

**8. Smoke.**
- **The first run against production:** with the flag absent, PostHog answers "missing", so the flag is off. The app's metadata path is then `handleApp`'s `404`, and the smoke takes the OFF branch: the three paths and `/authorize` are `404`, and `/mcp` with no credential or with `x:y:z` answers `200 unauthorized`.
  - If the app's host still served the old version for a moment, the OFF steps and the key publish would pass on it too, so a version race cannot fail the run.
- **The key:** it is read from a `0600` file (`-H @$tmp/auth`) and sent only to `https://app.speck.page/mcp`, which is the same API Worker. The test of the deployed run now records exactly one keyed app call, to that URL. The output is checked against `NO_SECRETS`.
- **Tests:** 7 failing cases with the flag off and 12 with it on, plus one passing run of each. All pass.

**9. Mutations.** I broke each guard in turn and ran `oauth.test.ts`. Each broken guard made at least one test fail:

| Mutation | Tests failed |
| --- | --- |
| M1 no host/path guard in `tokenLookup` | 2 |
| M2 no path guard | 2 |
| M3 no host guard | 2 |
| M4 no flag check in `tokenLookup` | 2 |
| M5 no UUID check | 1 |
| M6 no `accountIsActive` | 2 |
| M7 no `client_assertion` refusal | 1 |
| M8 no body cap | 1 |
| M9 no catch around `validateToken` | 8 |
| M10 no `Origin` rule | 1 |
| M11 no memo | 1 |
| M12 OAuth paths without the flag | 2 |
| M13 challenge without the flag | 3 |

All were restored, and `git status` was clean afterwards.

## Suggestions (none blocks)

1. **A D1 outage now gives a `500` at the app's `/mcp`, flag off too** (`workers/api/src/index.ts:26-28`). `principalOf` now runs before `handleMcp`, so a D1 error while resolving an unknown or account key throws into `fetch`'s catch.
   - **Probe:** `DB.prepare` throws, and an unknown key calls `whoami`.
   - **Result:** the app host gives `500 {"error":{"code":"internal",…}}`. The workers.dev host gives, as before, `200` with a tool error whose text is the raw exception (`"d1 down"`).
   - **Assessment:** this happens only when D1 is down, and nothing works then anyway. The new answer reveals less. Note it, or catch the error in `index.ts` if parity matters.
2. **`/oauth/token` with KV down is a `500`, not an OAuth error** (flag on only). The library lets the KV exception through to `fetch`'s catch. The contract's "never a 500" is about `/mcp`, which is satisfied. With the flag on, a KV outage would also fail the smoke's token step, which is arguably right.
3. **The library's `validateToken` and the per-tool `context()` each resolve the caller again**, which is 2 KV reads and 2 D1 reads per token call. The result already says so. Fine at this stage.
4. **A legacy-list key containing a colon** would be read as a token at the app's `/mcp` once the flag is on. No such key is known to exist (today's keys are 64 hex characters). Worth a sentence in the README's "Publish keys", or a check of the production list's hashes before the flag goes on.
5. **With the flag on, `OPTIONS` and `GET /mcp` without a credential are also `401`.** That is what an OAuth client expects; recorded only so the Allow-page task knows it.

## Commands

| Command | Result |
| --- | --- |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `scripts/infra-guard` | ok |
| `npx tsc --noEmit -p .` | ok |
| `shellcheck scripts/*` | ok |
| `scripts/work-check lint` | ok, 66 tasks |
| `npx vitest run --project workers` | 21 files, 691 tests pass |
| `npx vitest run --project smoke` | 83 tests pass |
| `npx vitest run --project view` | 11 files, 397 tests pass |
| `npm run test:browser` | 10 files, 83 tests pass. A first run concurrent with my workerd mutation runs had 21 failures; run alone it passes. I take the failures to be load, not the change. |
| `npm view @cloudflare/workers-oauth-provider@1.4.2 dist.integrity` | equal to the lockfile's |
| `npm ci --ignore-scripts` (scratch copy) | exit 0; lockfile unchanged |
| probe file, 11 tests (deleted) | as reported above |
| 13 mutations of `oauth.ts`, `auth.ts`, `context.ts`, `flags.ts`, `index.ts` | each fails at least one test |

## What I could not verify

- **The production deploy (criterion 4).** I could not check whether the deploy token has a KV permission, or how `global_fetch_strictly_public` affects production's routing to PostHog and GitHub. Both are for the executive after merge.
- **The real smoke run against `speck.page`.**
- **KV's eventual consistency for revocation** (about a minute). Local KV is immediate.
- **PostHog's real answer for an absent flag.** The tests stub it as "missing", which the provider treats as off.
