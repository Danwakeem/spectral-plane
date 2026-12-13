# T-0074 result

## Files changed
- `workers/api/src/oauth.ts`: `ASSERTION_CLIENTS` (exactly `https://chatgpt.com/oauth/client.json`), `assertionIssuer` (reads the unverified `iss` of a compact JWT, nothing else) and `assertionIsForListedClient`. The blanket refusal in `handleOAuth` now applies unless the request has exactly one `client_assertion` whose `iss` is on the list and any `client_id` sent equals it. No library configuration changed: the library already supports `private_key_jwt` for a client metadata document client.
- `workers/api/test/chatgpt-assertion.test.ts` (new, workerd): see criterion 1.
- `workers/api/README.md`: the token endpoint row, "Off means off", and a new section "Clients that may sign an assertion" (rule, list, what the library requires, residual risk).
- `work/tasks/T-0074-chatgpt-assertion/contract.md`: `status: in-review` only.

No smoke change: the authorization-server metadata is the library's and already says `private_key_jwt` and `RS256` (`token_endpoint_auth_methods_supported` gets `private_key_jwt` and `token_endpoint_auth_signing_alg_values_supported` is `["RS256","ES256"]` whenever client metadata documents are on). The new test asserts both.

## Criteria
1. Met. `chatgpt-assertion.test.ts` (7 tests): a real Allow page for ChatGPT's client document (served by the test's fetch mock with its `jwks_uri`, a key pair made in the test), then the code exchange with a signed RS256 assertion (audience = issuer), a publish at `/mcp` as that account, and a refresh with a new assertion naming the client by `iss` only (audience = token endpoint); the token is refused at `/v1` on the workers.dev host. Refusals: a replayed assertion (401 `invalid_client`, also for a second code); an assertion signed by another key, for another audience, and an expired one (401, no token, and the code is still usable afterwards); an assertion for a client not on the list, six look-alike ids (other host, trailing `/`, trailing space, upper-case host, other path, `chatgpt.com.evil.example`), a `client_id` and an assertion naming different clients, malformed assertions (not a JWT, bad base64, non-JSON, non-UTF-8, `iss` not a string, no `iss`), `client_assertion_type` alone, and two assertions in one request: all `400 invalid_request` with the unchanged body, and a KV namespace that records every operation shows none. Flag off: `404`. Public client (Claude-style, `none`): the exchange is unchanged, and a public client that sends an assertion anyway is still refused. With the old `oauth.ts` the three positive tests fail (checked), so the tests bite.
2. Met. No existing assertion changed: `oauth.test.ts` only sends assertions for `evil.example` or malformed ones, which are still refused.
3. Met, output below.
4. After merge: the executive and the founder.

## Verification (real output)
- `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`
- `npx tsc --noEmit -p .`: exit 0 (after fixing two type errors I had made)
- `shellcheck scripts/*`: no output, exit 0
- `npx vitest run --project workers`: `Test Files 24 passed (24)`, `Tests 736 passed (736)`
- `npx vitest run --project view`: `Test Files 11 passed (11)`, `Tests 397 passed (397)`
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 85 passed (85)`
- `npm run test:browser`: `Test Files 12 passed (12)`, `Tests 91 passed (91)`
- `scripts/work-check lint`: `work-check: 71 task(s) ok`

## What the library requires of the assertion (`node_modules/@cloudflare/workers-oauth-provider/dist/oauth-provider.js`, 1.4.2)
- Algorithm: `RS256` or `ES256` (line 789), and the key must be in the client's `jwks_uri` or `jwks`; `kid` optional. ChatGPT's `RS256` is accepted.
- `iss` and `sub` both equal the client id (883-890).
- Audience: the issuer or the token endpoint, as a string or an array containing either (893-894). Our issuer is explicit config (`https://app.speck.page`), so both are the configured origin, whatever origin the request had; the token endpoint is `https://app.speck.page/oauth/token`. A `typ` of `client-authentication+jwt` must use the issuer alone.
- `exp` required, integer, at most 3600 s ahead (798, 910), 60 s skew; `nbf`/`iat` optional; `jti` a non-empty string (941); assertion at most 16 KiB.
- Replay: one KV marker `client-assertion-jti:` per accepted assertion (802), written after the signature verifies. `client_assertion_type` must be `urn:ietf:params:oauth:client-assertion-type:jwt-bearer` (3435).
- The JWKS fetch refuses redirects (827) and is cached per isolate.

## What ChatGPT's real flow may still need
- The `resource` parameter: the token endpoint checks it against `resources: [https://app.speck.page/mcp]` (`resolveTokenResource`, ~5026); a value of another spelling gets `invalid_target`. If ChatGPT sends `https://app.speck.page/mcp` (the address the founder gave) it passes; it is untested against the real client. The test sends it on both the authorization and the token request.
- Grant types: the library supports only `authorization_code` and `refresh_token`; a document that lists others (for example `jwt-bearer`) is narrowed, not refused, as long as `authorization_code` remains. ChatGPT's actual `grant_types` were not in the contract; I did not build `jwt-bearer`.
- The page after Allow is an HTML page with `<meta http-equiv="refresh">` to the client's redirect (T-0072/T-0073), not a `302`. A browser follows it to `https://chatgpt.com/connector_platform_oauth_redirect`; if ChatGPT's flow runs in a webview that ignores meta refresh, it would stop there. Unproven.
- The client document and `jwks_uri` are fetched by the Worker from `chatgpt.com` (public host, `global_fetch_strictly_public` set); a document the library rejects (for example `jwks` and `jwks_uri` both present) gives "Client not found". Not testable from here.
- The library caches the document and keys in memory per isolate and refetches the keys once after a failed signature, so a rotated ChatGPT key works.

## Limitations
- This session cannot reach chatgpt.com or speck.page; the real client's document, keys and claims were not used.
- The metadata says `private_key_jwt` is supported generally; the list restricts who may use it. The library offers no option to advertise it only for some clients.

## Proposals
- None.

## Review round 1 fix
- Blocking: the gate read the body with `URLSearchParams`, the library with workerd's `formData()`, which normalises `client_assertion%`, `client_assertion_type%` and a leading BOM, so a stranger's assertion passed the gate and wrote a marker. Now `handleOAuth` builds the library's request (`onOwnOrigin`, same text and Content-Type), reads a clone with `formData()` (unreadable: refused), also reads the text with `URLSearchParams`, and when either shows `client_assertion` or `client_assertion_type` requires both parses to satisfy the rules (exactly one string `client_assertion`, `iss` on the list, any `client_id` equal). A disagreement is a refusal.
- New test: five bodies (`client_assertion%`, `client_assertion%%`, `client_assertion_type%`, BOM before each of the first names) carrying a validly signed assertion of an unlisted client: 400 and no KV operation. Checked to fail on the previous gate.
- Suggestion 1: the test's ChatGPT document is now the real one (with `jwt-bearer` among the grant types). Suggestion 2: README residual risk mentions the one KV delete on a 410 or redirect.
- Verification: workers, smoke, browser and the other checks rerun, counts in the PR comment/report.

## After the merge (added by the executive, 2026-12-13)
- Deploy 49164255630 of `56ec964` succeeded; the smoke passed with the OAuth steps on.
- Criterion 4, the founder's try (screenshots sent to the executive): in ChatGPT, "Try again with my plugin" ended with "It worked", and the page "Intergalactic Department of Unnecessary Decisions" was published. A second assistant (the founder called it the "grok bot"; its screen names it "Mildred") published "Sir Quacksworth, Senior Rubber Duck Engineer".
- Checked on the server by the executive through the founder's own connector: `list_artifacts` returns three pages, all `createdBy` the founder's `user:` label and `live: true`: "The Department of Unnecessary Ghosts" (20:19:04Z, the Claude app), "Intergalactic Department of Unnecessary Decisions" (22:10:05Z, ChatGPT), "Sir Quacksworth, Senior Rubber Duck Engineer" (23:09:49Z).
- The OAuth store (read through the Cloudflare connector, key names and metadata only) holds three grants for the founder's account, each with about 30 days left, which means each code was exchanged: client ids `https://claude.ai/oauth/mcp-oauth-client-metadata`, `https://chatgpt.com/oauth/client.json` and `https://cursor.com/oauth/mcp-client.json`. So ChatGPT's token exchange with a signed assertion works in production. The third client id is Cursor's document, not one with "grok" in it; which product presented it is the founder's report, not something the server shows. It is not on the assertion list, so it connected as a public client, like Claude.
- Still not reported: Claude Code, the three agents listed on `/keys`, and a revoke that stops within about a minute.
