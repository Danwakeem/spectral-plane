---
task: T-0067
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 1ee3a9467e70792c41f6b2ef50d687b26f5db312
verdict: pass-with-notes
---

## Scope

`git diff --stat origin/main..HEAD`: `docs/research/R-0011-oauth-for-connectors.md` (+239), `work/tasks/T-0067-oauth-design/contract.md` (+42, new on the branch), `result.md` (+50). Nothing else. No product code, `infra/`, script or governance file changed.

I read the library myself: `npm pack @cloudflare/workers-oauth-provider` into `$TMPDIR/spectral-plane/T-0067/review/` gave **1.4.2**, tarball sha1 `12c4e4d3fe11b2fe1b93eaa7cf0d44ce84e2fd82`, the same as R-0011 §11. I read the README, `docs/` and `dist/oauth-provider.js` and `.d.ts`. I did not run or install it. I checked KV prices and the compatibility flag with Cloudflare's documentation search.

## Criteria

1. **Points 1 to 7 answered with sources, version stated, read and inferred kept apart** → holds. §2 to §8 answer the seven points. The version is in §0 and §11. Marks are inline, and what could not be read is in §12. I confirmed these load-bearing claims in the source:
   - `OAuthAuthorizationServer` exists. Its `fetch` serves discovery, the token endpoint and revocation. `validateToken(resource, token, env)` is public and documented ("This is what a resource server calls", `dist/oauth-provider.js:2745-2767`). `getOAuthApi(env)` returns the consent and grant helpers. The README says "You own routing" (`docs/resource-servers.md`). So the library does not need to wrap the Worker.
   - Token format `userId:grantId:secret`: documented, not only an implementation detail. See `docs/advanced-configuration.md:304` ("this provider's own `userId:grantId:secret` format"; that page says "Everything else on this page is stable API") and `docs/migration-1.x.md:180` ("The colon separates the parts of issued tokens and KV keys"). `unwrapToken` requires exactly three parts (`:3146-3148`). Our account IDs are UUIDs (`capabilities.ts:1032`), so they contain no colon. Keys match `^[A-Za-z0-9]{32,128}$` (`packages/core/src/auth.ts:25`; the report cites `:104`, which is the wrong line).
   - KV keys and TTLs match §2's table: `transaction:` 10 minutes (`:2471`), `grant:`, `token:` (1 hour by default), `client:`, `cimd:v2:` (24 hours), and also `client-assertion-jti:` (`:802`, `:511-521`).
   - CIMD: `clientIdMetadataDocumentEnabled` and the flag `global_fetch_strictly_public`. Metadata advertises CIMD only when both are set (`:3521-3538`). The flag is read from `Cloudflare.compatibilityFlags` (`:5145`). DCR is off unless `clientRegistrationEndpoint` is set. `clientIdMetadataDocumentFallback: false` keeps no copy in KV.
   - Refresh tokens rotate, and the previous token stays valid until its replacement is used (`docs/authorization-server.md`). `refreshTokenIdleTTL` gives the sliding life that O3:A describes.
   - Cloudflare's docs confirm the flag: "requests to a Worker's own zone will loop back to the front door". `workers/api/src` fetches only PostHog (`flags.ts:68`) and GitHub (`github.ts:61`), so the claim that our Worker won't notice holds.
2. **KV cost with numbers; first line says whether a charge appears** → holds. Line 14 says there is no charge. The prices in §7 match https://developers.cloudflare.com/kv/platform/pricing/ (Free: 100,000 reads, 1,000 writes, deletes and lists a day, 1 GB; on Free a passed limit makes operations fail; Paid: 10M/1M/1M/1M a month, then $0.50/$5/$5/$5 a million). I recomputed the arithmetic. A refresh is 2 writes and no delete (`:3879-4011`: grant put and token put), so the estimate is slightly high, which is the safe direction.
3. **Build tasks ordered with acceptance; founder steps in one place, in order** → holds. §10 has four tasks, each with acceptance criteria, and seven founder steps in order. Task 4 ends with the founder's real try from the Claude app and from Claude Code.
4. **Lint, nothing else changes** → holds. `scripts/work-check lint`: `work-check: 64 task(s) ok`, before and after writing this file.

## Blocking issues

None. If the design is built as written, with the corrections below, keys at `/mcp` and `/v1` on both hosts are unchanged. The `401` applies only to a request on `app.speck.page/mcp` that has no credential or a refused one. The keys page tells people to send `Authorization: Bearer` (`app.ts:287`), and the smoke's keyless MCP check runs on the workers.dev host (`scripts/smoke:390-393`). Take-down and the viewer are untouched. The flag fails closed (`flags.ts`). With it off, today's code runs.

## Corrections the build contracts must carry

1. **`OAuthAuthorizationServer.fetch` does not serve protected resource metadata** (task 2, smoke step 3). R-0011 §4 and §12 say the code suggests it does. It does not: `fetchAuthorizationServer` calls `fetchForRoles(…, "authorization-server")`, and there `servesProtectedResources = role === "combined"` (`dist/oauth-provider.js:3093-3099`). A request for `/.well-known/oauth-protected-resource/mcp` therefore falls through to a `404`. We write that JSON ourselves (`resource`, `authorization_servers`, `bearer_methods_supported: ["header"]`), or route only that path to an `OAuthResourceServer`, which serves it (`:2099-2112`).
2. **Refusing tokens at `/v1` must be an explicit branch, not the audience check.** R-0011 §3 says "the token's audience is the `/mcp` address, so `/v1` refuses it". That holds only if each adapter passes its own resource. `principalOf` is shared by both adapters (`context.ts:15-19`). If it calls `validateToken("https://app.speck.page/mcp", …)` for every request, a token passes at `/v1` as well. Calling `validateToken` with an undeclared `/v1` resource throws a `TypeError` (`:3173`), which becomes a `500`. Task 2 should pass the adapter or host into the principal step, so that tokens are tried only for `/mcp` on the app's host. The same applies to the workers.dev host, which the report doesn't address: decide whether a token works at `spectral-api.….workers.dev/mcp` (recommend no). Task 2's acceptance already includes "refused at `/v1`". Keep it, and add "refused at workers.dev `/mcp`".
3. **Put the token branch in `packages/core`.** §2 says `principalOf` routes values that contain a colon, and §3 says `authenticate` gains `findGrant`. Per AP-009 the decision (token shape → `findGrant` → account active → principal) belongs in `authenticate`. The adapter only supplies `findGrant` and the active-account lookup. Test for `includes(":")`, not "two colons". Also add `"oauth"` to the `KeyPath` type, because `whoami` documents `via`.
4. **A signed-in stranger can use up KV writes too.** Sign-in is open to anyone ("Anyone may sign in", `capabilities.ts:1020`). Each signed-in `GET /authorize` calls `beginConsent`, which writes a `transaction:` entry. O4 limits grants, not page views. About 1,000 page loads stop OAuth until 00:00 UTC on Free. Keys, sessions and the viewer are not affected, because nothing else uses KV. §8 lists only the `private_key_jwt` route. Cheap mitigations for the build:
   - (a) In our router, refuse any `/oauth/token` request that carries `client_assertion`. Claude's clients use `none`, so this removes the only write a stranger can cause before sign-in. Library code (`:829-853`) confirms that a valid signature from the stranger's own document is enough to make a `jti` write.
   - (b) Optionally, show the page without `beginConsent`: use our session form token, and re-parse the query on POST.
   Neither is needed for the founder's stage. Record the residual risk in task 2's or task 4's contract.
5. **Revocation and refresh run on eventually consistent KV.** Cloudflare docs say changes "may take up to 60 seconds or more to be visible" in other locations. `revokeGrant` deletes token records, and `validateToken` reads them from KV. A revoked agent can therefore keep working for about a minute. Suspension doesn't have this delay, because it is checked in D1. In §6 and §9, change "its next call is refused" to "refused within about a minute". Founder step 7 should wait a minute before it checks. Task 3's local test will not show the delay.
6. **CIMD grants pile up.** With CIMD, `revokeExistingGrants` defaults to `false` (`docs/authorization-server.md`, "Client ID Metadata Document clients are the exception"). Every reconnect from Claude makes a new grant, and the old one stays until it idles out (30 days under O3:A). With O4's limit of 10, the 11th reconnect in a month is refused. Task 3 or 4 should choose one of these: replace the account's earlier grant for the same `client_id` and redirect host, or let the person see and revoke stale grants (already planned) and make the refusal say so. O4's text should state this interplay.
7. **Allow-page details for task 4's browser tests**:
   - (a) The meta-refresh hop keys on `Sec-Fetch-Site`. A browser that doesn't send that header would loop, so add a loop guard (a marker in the query, or a short-lived cookie).
   - (b) Encode the `__Host-authorize` value, for example with base64url. A raw query can contain `;` or `,`.
   - (c) For the `form-action` issue, the report proposes adding the redirect origin to the policy. Another way: answer the POST with a page that meta-refreshes to `redirectTo`, as `finishSignIn` already does (`app.ts:387-397`).
8. **Minor**:
   - The citation `auth.ts:104` should be `:25`.
   - The `401` decision happens before `handleMcp`, and the per-tool `context()` resolves the caller again (`mcp.ts`). For a token, that is two KV reads and two D1 reads per request. That's fine at this scale, but pass the principal down if it is easy.
   - The library's default `onError` uses `console.warn`. The API aliases `console` to `inert-console` (`wrangler.jsonc`), so it is already silent. Setting `onError` explicitly is still right.

## What I could not verify

- The MCP authorization specification and `registry.terraform.io`: not read. The resource type `cloudflare_workers_kv_namespace` is still inferred, as the report says. Cloudflare's docs show only the Terraform *binding* form (`type = "kv_namespace"`).
- Whether the deploy token can bind KV without a KV permission. The report correctly defers this to task 2's first deploy.
- Claude's connector behaviour in practice: whether it sends `resource` and whether it uses CIMD for a custom connector. Task 4's founder try settles both.
- Which Workers plan the account is on.

## Other checks

- **Founder decisions.** O1 to O4 are the founder's: a cloud resource and a CI token permission, what a stranger can do, how long access lasts, and a limit a person sees. The recommendations suit one user and a $0 budget. Nothing is presented as decided: the status line says "informs founder decisions; is not a decision", and the untested parts are marked `[inferred]` and given to a task.
- **Refresh tokens.** Refresh tokens are issued whenever `refreshTokenTTL !== 0`, whatever `offline_access` says (`:3816`). That answers an open item in §12.
- **What R-0011 got right.** Several claims in R-0011 hold:
  - PKCE S256 is required for public clients.
  - A redirect is made only after `parseAuthRequest` has validated it.
  - `describeConsent` gives the client's domain, the redirect host and whether it is a loopback address.
  - Props are encrypted and tokens are stored as hashes.
  - `house` is set only for a session (`capabilities.ts:1101-1102`).
  - The limit of 5 keys (`capabilities.ts:308`).
  - Suspension is a D1 check (`workers/api/src/store.ts:222-229`).
