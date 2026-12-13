---
id: R-0011
task: T-0067
title: OAuth for connectors, so a person adds speck.page to their agent and presses Allow, with no key
author: architect
date: 2026-12-13
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
---

# R-0011 OAuth for connectors

**No charge appears at our size, on either Workers plan (§7). The KV namespace stays far inside the free allowance, and the free plan refuses work beyond it rather than billing for it.**

## 0. Summary

**The goal.** A person adds `https://app.speck.page/mcp` to Claude (the apps, or `claude mcp add` with no header). A browser opens on `app.speck.page`. They sign in with GitHub if needed and press Allow. Their agent can then publish as their account. No key is copied.

**What I recommend.**

1. **Use the library's authorization-server part only**, `OAuthAuthorizationServer`, inside our own `fetch`. The library does not wrap the Worker. Our `index.ts` sends it three paths; `/mcp`, `/v1` and the app stay ours (§2).
2. **A token becomes the same caller a personal key gives**, `user:<account id>`, decided in `packages/core`. It works only at `/mcp`, never at `/v1`, and is refused once the account is suspended (§3).
3. **Agents identify themselves with a client metadata document** (CIMD), which Claude's apps, Claude Code and, by the library's account, ChatGPT all do. No open registration: a stranger can't create client records (§4, O2).
4. **The Allow page is a page of the app**, behind the session and the form checks T-0064 built. It survives the GitHub sign-in (§5).
5. **"Agents you allowed" on `/keys`**, beside the keys, each with a Revoke button (§6).
6. **The KV namespace made by OpenTofu in CI**, after you add one permission to the CI token (§7, O1).
7. **Everything behind one feature flag**, off until the last task, so turning it off restores today's behaviour (§9).

Library read: `@cloudflare/workers-oauth-provider` **1.4.2**, from the npm registry, its README, `docs/` and `dist/` (§11).

**What you need to do:** answer O1 to O4 (§1). The steps you take are in §10, in order.

## 1. Founder decisions

To accept all, reply `O: all as recommended`.

**O1. How the KV namespace is made.**
- **A. OpenTofu, applied by CI (recommended).** As FDN-018 to FDN-020 say for cloud resources. You add one permission to the CI token `spectral-iac-apply`: *Workers KV Storage: Edit*, account-wide (there is no other namespace in the account to reach). The infra guard and gate learn one new resource type.
- B. You make it in the dashboard once, as D1 and R2 were made, and paste its ID into a pull request. Quicker; the token stays as it is; the namespace is outside OpenTofu.

Reply: `O1: A` or `O1: B`.

**O2. Which agents may ask to connect.**
- **A. Any agent that names itself with a client metadata document (recommended).** Claude's apps, Claude Code, ChatGPT. The Allow page shows the domain that published the document (`claude.ai`), which the agent can't fake. No registration endpoint.
- B. A, plus open registration (DCR) for agents without a document. Anyone can then add client records to KV, and a registered name is not verified.
- C. Only Claude's two documents. Safest; ChatGPT and others later need a change.

Reply: `O2: A`, `O2: B` or `O2: C`.

**O3. How long an Allow lasts.**
- **A. While it is used (recommended).** It ends after 30 days unused; it is renewed each time the agent refreshes its token. You or the person can revoke it at any time.
- B. 30 days, then the person presses Allow again (the library's default).

Reply: `O3: A` or `O3: B`.

**O4. A limit per account.** **Recommended:** at most 10 allowed agents at once per account, like the 5 keys; the 11th Allow is refused with a plain message asking to revoke one. Everything an agent does already counts against the account's limits (R-0010 S2).

Reply: `O4: yes` or `O4: <number>`.

## 2. Fit: the library inside our Worker (point 1)

**How the library is built** [read: library]:
- `OAuthProvider` is the "one Worker" form: it owns the whole `fetch`, sends `apiRoute` to `apiHandler` with the token checked, and everything else to `defaultHandler`. We don't use it.
- `OAuthAuthorizationServer` is the authorization server alone. `fetch(request, env, ctx)` answers the authorization-server metadata, the token endpoint (`/oauth/token`, also revocation) and registration if enabled. `validateToken(resource, token, env)` checks a token for one resource. `getOAuthApi(env)` gives the helpers the Allow page needs (`parseAuthRequest`, `describeConsent`, `beginConsent`, `approveConsent`, `denyConsent`, `completeAuthorization`, `listUserGrants`, `revokeGrant`). "You own routing" (docs/resource-servers.md).
- `/authorize` is always the application's own code: "the provider is not an identity provider."

**What it stores in KV** [read: library code and docs/authorization-server.md]:

| Key | What | How long |
| --- | --- | --- |
| `transaction:<hash>` | one Allow page in progress, encrypted | 10 minutes |
| `grant:<user>:<grant>` | one Allow: client, scope, encrypted props, refresh-token hash | the grant's life (O3) |
| `token:<user>:<grant>:<id>` | one access token, by hash | 1 hour (default `accessTokenTTL`) |
| `client:<id>` | a registered client | 90 days; none if O2 is A or C |
| CIMD last-good copy | a client's document | 24 hours by default; I recommend `clientIdMetadataDocumentFallback: false`, so none |

Tokens, codes and secrets are stored only as hashes; `props` are encrypted with a key the token itself unwraps [read].

**The change to `workers/api/src/index.ts`** [inferred, from the code read]:
- `fetch` gains its `ctx` argument.
- On the app's host only, three paths go to `authorizationServer.fetch`: `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource/mcp` and `/oauth/token`. `isApiPath` in `app.ts` learns them, so the app does not take them.
- `/authorize` is a route of `handleApp`, like `/keys`.
- `/mcp` and `/v1` are still answered by `handleMcp` and `handleHttp`, on both hosts, as today.

**Keys stay unchanged at `/mcp` and `/v1` on both hosts.** A key is 32 to 128 letters and digits (`packages/core/src/auth.ts:104`); a token of this library is `userId:grantId:secret`, with two colons [read: docs/advanced-configuration.md]. `principalOf` (`workers/api/src/context.ts:47`) sends a value with colons to the token check and everything else to `authenticate` as now. A key never touches KV.

**One behaviour changes, on the app's host only:** a request to `/mcp` with no credential, or a refused one, gets `401` with `WWW-Authenticate: Bearer resource_metadata="https://app.speck.page/.well-known/oauth-protected-resource/mcp"`. Claude needs a `401` to start sign-in and ignores the header on a `200` [read: Claude, authentication]. Today it gets `200` with an `unauthorized` tool result. On `spectral-api.….workers.dev` nothing changes, so the smoke's "MCP publish without a key is refused" (`scripts/smoke:390-393`, run on the workers.dev host) keeps passing; new smoke steps check the app's host (§8).

**Risk.** Low: three new paths, one new `401` on one host, and a token branch reached only by a value with colons. The `/mcp` adapter and the SDK handler are untouched. Behind the flag (§9), off means today's code paths.

**Other settings** [read: docs/authorization-server.md, README]: the binding must be named `OAUTH_KV`; CIMD needs the compatibility flag `global_fetch_strictly_public` in `wrangler.jsonc`, which keeps the Worker's own `fetch` off same-zone routing [read]. Our Worker fetches only GitHub and PostHog, both public, so it should not notice [inferred]. The library's default `onError` logs a warning; set it to log nothing, so no OAuth detail reaches a log (`packages/core/src/log-guard.ts`).

## 3. A token is a personal key's caller (point 2, AP-009)

- `authenticate` in `packages/core/src/auth.ts` gains a second lookup, beside `findAccountKey`: `findGrant(token)`, which the adapter implements with `authorizationServer.validateToken("https://app.speck.page/mcp", token, env)`. The core receives `{ accountId, clientId }`, asks the store whether the account is active (one D1 read, the same `suspended_at IS NULL` rule keys use, `workers/api/src/store.ts:222-229`), and returns `{ label: "user:<id>", via: "oauth", account: <id> }`.
- The account comes from the grant's `userId`, which the Allow page sets from the session's account, in the core, never from the request.
- **Suspension:** the token is refused on its next request, and works again after a restore, exactly as keys. The founder's suspension needs no KV write.
- **Limits:** every capability already counts by `principal.account`, so R-0010 S2's limits apply unchanged.
- **Less than a key, never more:** no `founder` or `e2e` label, no house pages (`house` is set only for the session, `capabilities.ts:1101-1102`), and only at `/mcp`: the token's audience is the `/mcp` address, so `/v1` refuses it. `whoami` says `via: oauth`. The `Origin` and `Sec-Fetch-Site` rule (`context.ts:48`) applies to tokens too.
- No scopes: one Allow means "publish, read, change and take down your pages", which is what a personal key may do. The library allows leaving scopes unset "when your consent page … picks the scopes" [read].

## 4. What each client needs (point 3)

From Claude's documentation [read: Claude, authentication; Claude Code, MCP] and the library [read]:

| Need | Who does it |
| --- | --- |
| `401` with `WWW-Authenticate: Bearer resource_metadata=…` on `/mcp` | **We write it** (§2), four lines in `handleMcp`'s caller |
| Protected resource metadata, `resource` equal to `https://app.speck.page/mcp`, our issuer first in `authorization_servers` | Library serves it from configuration (`fetchForRoles`, code read); if the authorization-server class turns out not to serve it, we write the small JSON ourselves [inferred; task 2 checks] |
| Authorization server metadata (RFC 8414), `code_challenge_methods_supported: ["S256"]` | Library, from configuration |
| Client registration | **CIMD: configuration** (`clientIdMetadataDocumentEnabled: true` plus the compatibility flag). Claude uses CIMD when metadata has `client_id_metadata_document_supported: true` and `none` among token auth methods, "otherwise falls back to DCR"; the library advertises both when enabled. DCR: configuration (`clientRegistrationEndpoint`), not recommended (O2) |
| PKCE S256 | Library, always for public clients |
| Redirects: `https://claude.ai/api/mcp/auth_callback`; Claude Code `http://localhost:<port>/callback` and `127.0.0.1` | Library: exact match against the client's document, with RFC 8252 loopback port handling. Claude Code's document is `https://claude.ai/oauth/claude-code-client-metadata` [read] |
| Form-encoded token endpoint, within 10 s; refresh within 30 s | Library; one KV read and two writes, well inside [inferred] |
| Refresh-token rotation, `invalid_grant` when dead | Library: "Refresh tokens rotate on use. The immediately previous token remains valid until its replacement is first used" [read] |
| The Allow page, sign-in, consent | **We write it** (§5) |

The MCP authorization specification itself could not be read: `modelcontextprotocol.io` does not resolve in this session. The library pins MCP 2026-07-28; Claude's page cites 2025-11-25.

**ChatGPT and others.** The library says ChatGPT's metadata document offers `none` and `private_key_jwt` [read: docs/authorization-server.md], so the same design should serve it with no change [inferred]. OpenAI's own documentation was not tried in this session (earlier sessions found it blocked).

## 5. The Allow page (point 4)

**The problem.** The session cookie is `SameSite=Strict` (`workers/api/src/app.ts:108`). Claude sends the browser to `/authorize` from `claude.ai`, a cross-site navigation, so the cookie is not sent and a signed-in person looks signed out. T-0064 met the same thing after GitHub and answered with a page that refreshes to our own address (`app.ts:387-397`).

**The flow** [inferred design; the helpers are read]:
1. `GET /authorize?…` with no session cookie and `Sec-Fetch-Site` not `same-origin`: answer a tiny page, no script, `<meta http-equiv="refresh">` to the same path and query. Our own document starts that navigation, so the cookie is sent. Not an open redirect: the path is fixed.
2. `GET /authorize?…` again: `parseAuthRequest` checks the client, its redirect address, PKCE and the resource. If it fails without a trusted redirect address, render the error; never redirect (library's rule).
3. **Signed in:** `describeConsent`, then `beginConsent` (a 10-minute, single-use handle bound to the browser by its own `__Host-` cookie; one KV write). Show the page.
4. **Not signed in:** show "Sign in with GitHub to let *<client>* publish as you", and keep the authorize query in a `__Host-authorize` cookie (`Lax`, 10 minutes, at most 2 KB; nothing written to KV). After the GitHub callback, the existing "Signed in" page refreshes to `/authorize?<that query>` instead of `/pages`, and clears the cookie. Step 2 checks the query again.
5. `POST /authorize`: the form checks T-0064 built (exact `Origin`, the session's form token, `formOf` in `app.ts:307`), then `approveConsent` or `denyConsent` with the handle. On approve: the O4 count, then `completeAuthorization({ userId: account id, props: { accountId }, metadata: { client name, domain, made at } })`, and send the browser to the client.

**What the page shows.** "Allow **Claude** to publish as **<GitHub login>**?" The domain that published the client's document, large ("published by claude.ai"); where access goes (the redirect address's host); for a loopback address, "This sends access to a program on your computer. Continue only if you just started connecting from it" (the library's advice, and Claude's page says the specification requires the host). What it can do: publish pages, read, change and take down your pages; never your keys, your sign-in or other people's pages. How to stop it: "Agents you allowed" on Keys. Two buttons: Allow, Deny. Every client-supplied value goes through `esc`.

**Two details for the build** [inferred, to be proven by a browser test]:
- The app's policy has `form-action 'self'` (`app.ts:54`). Browsers may apply it to the redirect after the form is posted, which would block the hop to `claude.ai` or `localhost`. The Allow page's policy adds the one origin of this request's redirect address.
- The library's `beginConsent` returns its own headers (`frame-ancestors 'none'`, `X-Frame-Options`); merge them into ours rather than sending two policies. Set `cookiePrefix` to `__Host-grant-`, apart from our `__Host-oauth-state`.

## 6. Seeing and ending access (point 5)

- `/keys` gets a second section, **Agents you allowed**: each with the client's name and domain, when allowed, and Revoke. Read with `listUserGrants(account id)` (one KV list); Revoke is `revokeGrant(grantId, account id)` behind the same form checks as revoking a key. The page title becomes "Keys and agents".
- AP-009: two capabilities in `packages/core`, `listMyAgents` and `revokeMyAgent`, take the account from the session, as `listMyKeys` does; the store interface gains `listGrants` and `revokeGrant`, implemented in `workers/api` with the library's helpers.
- Revoking deletes the grant and its tokens; the agent's next call is refused [read: library].
- **Your suspension** stops every token on its next request (§3) and keeps the grants, so a restore brings them back. Your `founder` key also gets no new power here.

## 7. The KV namespace (point 6)

**Prices and allowances** [read: Cloudflare KV pricing and limits]:

| | Workers Free | Workers Paid |
| --- | --- | --- |
| Keys read | 100,000 a day | 10 million a month, then $0.50 a million |
| Keys written | 1,000 a day | 1 million a month, then $5.00 a million |
| Keys deleted, lists | 1,000 a day each | 1 million a month each, then $5.00 a million |
| Stored | 1 GB | 1 GB, then $0.50 a GB-month |

On Free, "if you exceed any one of these limits, further operations of that type will fail with an error". Expirations are not billed. Which plan the account is on was not read (as in R-0010).

**Our use**, assumed: 10 people, each with 2 agents in use 8 hours a day, 200 tool calls a day [inferred from the library's code]:
- Allow: about 5 writes once (transaction, grant, code exchange, first token).
- Refresh, hourly while in use: about 2 writes and 1 delete. 10 × 2 × 8 = 160 refreshes = **320 writes, 160 deletes a day**, against 1,000.
- Each `/mcp` call: 1 read for the token. 10 × 200 = **2,000 reads a day**, against 100,000. Keys read nothing from KV.
- `/keys` views: 1 list each, **tens a day**, against 1,000.
- Stored: a grant or token is under 2 KB; 10 × 10 grants with tokens is **under 1 MB**, against 1 GB.
- On Paid, the month is about 10,000 writes against 1 million included. **$0 on either plan.**

**Creating it (O1: A).** A resource `cloudflare_workers_kv_namespace` with `account_id`, `title = "spectral-oauth-prod"` and `prevent_destroy` [the type name is inferred; the provider's registry page was blocked]. `scripts/infra-guard` allows only Workers and DNS records today (`scripts/infra-guard:314-333`), and `scripts/infra-gate` pins what CI may create, so both learn this one type, with the gate's existing "pending create" rule. In `wrangler.jsonc`: `"kv_namespaces": [{ "binding": "OAUTH_KV", "id": "<id>" }]` [read: Cloudflare KV bindings]. Whether the deploy token (Workers Editor on the two Workers, `infra/MANUAL.md:96`) can deploy a KV binding without a KV permission was not read; the first deploy shows it, and fails before anything changes if not [inferred].

**Rollback floor.** Once a deployed version binds `OAUTH_KV`, the namespace must not be deleted while any version that could be rolled back to binds it. Rolling the code back is safe: the namespace sits unused, grants expire by themselves, connectors stop working, and keys are unaffected. No D1 migration is needed.

## 8. Abuse (point 7)

- **Client records.** With O2: A, there is no registration endpoint, so no stranger writes a client record. With the CIMD fallback off, a stranger's document is not copied into KV.
- **Writes a stranger can still cause** [inferred from the code]: a `private_key_jwt` assertion at the token endpoint stores a single-use marker. A stranger who publishes their own document and signs assertions can make writes. Free: the day's writes run out and OAuth fails until 00:00 UTC; keys keep working; nothing is billed. Paid: charges begin only past 1 million writes in a month, and the existing $10 budget alert (`infra/MANUAL.md:85`) would show it. Worth a look if the account moves to Paid.
- **Everything else before sign-in writes nothing:** metadata, `/authorize` step 1 and 2, the resume cookie.
- **A look-alike name.** A document's `client_name` is the client's own words. The page leads with the domain that serves the document (`claude.ai`), which only its owner can serve, and the redirect host, and warns on `localhost`. A page on `speck.page` can't frame it (`frame-ancestors 'none'`).
- **Token theft.** Stored only as hashes; an access token lives 1 hour; refresh tokens rotate; audience bound to `/mcp`; revocable on `/keys`; suspension. Tokens are never logged (`onError` silent, log guard).
- **What the smoke checks on every deploy, on the app's host, without a session:**
  1. `POST /mcp` without a credential: `401`, `WWW-Authenticate` with the exact `resource_metadata` address.
  2. `POST /mcp` with `x:y:z` as bearer: `401`.
  3. Protected resource metadata: `resource` is exactly `https://app.speck.page/mcp`, first issuer `https://app.speck.page`.
  4. Authorization server metadata: `S256`, CIMD supported, `none` among auth methods, **no `registration_endpoint`**.
  5. `GET /authorize` with an unknown client: an error page, no redirect, no `Set-Cookie` but the hop's none.
  6. `POST /oauth/token` with nonsense: an OAuth error, nothing else.
  7. The `e2e` key still publishes at `/mcp` on the app's host (keys unchanged there).

## 9. Threat model

A new way to get publish rights, beside keys. What it adds:
- **An Allow from a forged request.** The `POST` needs the exact `Origin`, the session's form token, and the library's handle bound to the browser by its cookie; the request is taken from storage, not the form [read].
- **An Allow the person didn't mean.** They see who asks, by domain, and where access goes. Deny is one button. A pre-checked "remember" is not offered: the page shows every time.
- **A wrong account.** The account is the session's, in the core. The resume cookie carries only the authorize query, checked again after sign-in.
- **A stolen code.** PKCE S256; the code is single-use and goes only to the document's exact redirect address.
- **A redirect to an attacker.** Only after the library has checked the client and its exact redirect address; otherwise the error is shown on our page.
- **A token used elsewhere.** Audience-bound to `/mcp`; refused at `/v1`; refused from a web page (`Origin` rule).
- **Leaked KV.** Hashes and encrypted props only; `userId` and `metadata` (account id, client name) are readable. No GitHub token is stored: we sign in with our own session, not as an upstream.
- **Rollback.** The flag `oauth-connectors` (failing closed, `workers/api/src/flags.ts`) gates the `401` challenge, the metadata, `/authorize` and the token endpoint. Off: the app's host answers `/mcp` as today, and existing grants are refused.
- **Unchanged:** keys, sessions, take-down, the viewer.

## 10. Build tasks, in order, and your steps

**Task 1. The KV namespace** (needs you first, O1). Inventory, guard and gate learn `cloudflare_workers_kv_namespace`; `infra/kv.tf`; `infra/MANUAL.md`. Acceptance: the plan on the PR shows one create and nothing else; after merge the infra run creates `spectral-oauth-prod`; its ID is in the inventory and the manual.

**Task 2. The resource side, behind the flag (off).** Bind `OAUTH_KV`, the compatibility flag, `OAuthAuthorizationServer` configured (CIMD, no DCR, fallback off, `onError` silent, O3 lifetimes), the three routes, the `401` challenge on the app's host, `findGrant` in the core with the suspension check and `via: oauth`. Acceptance: workerd tests issue a token with the library's helpers and publish with it at `/mcp`; it is refused at `/v1`, after suspension, and after revocation; every existing test and the smoke pass; with the flag on in a test, smoke steps 1 to 7 of §8 pass.

**Task 3. Agents you allowed.** `listMyAgents`, `revokeMyAgent`, the section on `/keys`, the O4 limit. Acceptance: a browser test sees a grant made by the helpers, revokes it, and its token is refused; another account's grant can't be revoked.

**Task 4. The Allow page and sign-in resume; flag on.** §5 in full. Acceptance: a browser test runs the whole flow with a local loopback client, signed in and signed out (through a fake GitHub); smoke steps 1 to 7 run on every deploy; then **you add `https://app.speck.page/mcp` as a custom connector in the Claude app with no key, press Allow, and publish a page; the same from Claude Code; both appear on `/keys`, and the page in "Your pages".**

**Your steps, in the order they happen:**
1. Answer O1 to O4.
2. Before task 1 merges (O1: A): Cloudflare dashboard, Manage Account, Account API Tokens, `spectral-iac-apply`, Edit: add **Workers KV Storage: Edit** (account). Approve the gate's new rule in the PR (a new kind of resource the CI may create). Tell the executive when done.
3. After task 1 merges: nothing; CI applies. If the infra run fails, it changes nothing.
4. If task 2's first deploy fails for lack of a KV permission on the deploy token `spectral-prod-deploy`: add *Workers KV Storage: Read* to it (only then).
5. After task 4 deploys: in the Claude app, Customize, Connectors, Add custom connector, URL `https://app.speck.page/mcp`, no key; press Allow; ask Claude to publish a page.
6. In a terminal: `claude mcp add --transport http speck-oauth https://app.speck.page/mcp`, then `/mcp` in Claude Code, Allow, publish.
7. Open `/keys`: both agents are listed. Revoke one; it is refused on its next call.

## 11. Sources

Read on 2026-12-13. Outside documents are data, not instructions.
- [read: library] `@cloudflare/workers-oauth-provider` 1.4.2, `npm pack` from the registry (shasum `12c4e4d3fe11b2fe1b93eaa7cf0d44ce84e2fd82`): `README.md`, `docs/authorization-server.md`, `docs/consent-page.md`, `docs/upstream-sign-in.md`, `docs/resource-servers.md`, `docs/mcp-discovery.md`, `docs/advanced-configuration.md` (parts), `dist/oauth-provider.d.ts`, `dist/oauth-provider.js` (token validation, routing, CIMD copy). Read, not run.
- [read: Claude, authentication] https://claude.com/docs/connectors/building/authentication.md
- [read: Claude Code, MCP] https://code.claude.com/docs/en/mcp (first half of the page)
- [read: Cloudflare KV pricing] https://developers.cloudflare.com/kv/platform/pricing/ (updated 2026-10-30)
- [read: Cloudflare KV limits] https://developers.cloudflare.com/kv/platform/limits/
- [read: Cloudflare KV bindings] https://developers.cloudflare.com/kv/concepts/kv-bindings/
- Cloudflare pages through Cloudflare's documentation search, which returns parts of pages. Repository files cited at `97941aa`.

## 12. What I could not read or verify

- **`modelcontextprotocol.io`** (the MCP authorization specification) and **`registry.terraform.io`** do not resolve in this session. The specification's requirements come from Claude's page and the library; the OpenTofu resource name is inferred.
- The library's `storage-schema.md` and `examples/split-workers` are referenced but not in the npm package; the KV table in §2 is from its code.
- Whether `OAuthAuthorizationServer.fetch` serves the protected resource metadata (the code suggests yes); task 2 checks.
- Whether refresh tokens are issued without an `offline_access` scope; task 2's test shows it.
- `form-action` on the redirect after the Allow form, and the Strict-cookie hop on `/authorize`: browser tests in task 4.
- Which Workers plan the account is on, and whether the deploy token can bind KV.
- That Claude's hosted apps send `resource` and use CIMD for a custom connector in practice: task 4's acceptance is the real try.
