---
id: T-0070
title: OAuth for connectors, the resource side behind a flag that is off (R-0011 task 2)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
Make the API able to accept an OAuth token at `https://app.speck.page/mcp` as the same caller a personal key gives, and serve what a connector needs to start signing in, all behind a feature flag that stays off. Nothing a person can use ships here: the Allow page is a later task. This is R-0011 §10 "Task 2"; read `docs/research/R-0011-oauth-for-connectors.md` §2, §3, §4, §8 and §9, and **all of** `work/tasks/T-0067-oauth-design/verification.md` "Corrections the build contracts must carry": where the report and the review disagree, the review is right (it read the library's code).

Founder decisions (FDN-047): the library `@cloudflare/workers-oauth-provider` with the KV namespace `spectral-oauth-prod`, ID `0ddbd6a0328c41e991045bad17a77343` (created by CI, T-0068); O2: A, client metadata documents, no open registration; O3: A, an Allow lasts while used and ends after 30 days unused.

## Scope
- **Dependency and binding:** add the library at exactly the version the design read (1.4.2) to the API Worker; bind the namespace as `OAUTH_KV` in `workers/api/wrangler.jsonc`; add the compatibility flag `global_fetch_strictly_public`. Read the library from `node_modules` before using it; use only its documented API (`OAuthAuthorizationServer`, `validateToken`, `getOAuthApi`), no internals.
- **The authorization server, configured, on the app's host only:** client metadata documents on, no registration endpoint, the document fallback off, `onError` logging nothing, access tokens one hour, refresh tokens rotating with the O3 lifetime. Routes: the authorization-server metadata and `/oauth/token` go to the library; the protected-resource metadata for `/mcp` is **ours** (the library's authorization-server class does not serve it: review correction 1). Refuse a token request that carries `client_assertion` before it reaches the library (correction 4). `/authorize` is not built here: with the flag on it answers a plain "not available yet" page that redirects nowhere and sets nothing.
- **A token is a caller, decided in the core (AP-009, correction 3):** `authenticate` in `packages/core/src/auth.ts` gains the token branch: a bearer value containing a colon goes to a `findGrant` lookup the adapter supplies (the library's `validateToken`), then the same active-account check keys use, then the principal `user:<account id>` with `via: "oauth"`. Never a founder, house or `e2e` caller.
- **Where a token works (correction 2), explicitly:** only at `/mcp` on the app's host. At `/v1` on any host and at `/mcp` on the workers.dev host it is refused exactly as an unknown key is, never a 500. Pass what is needed (adapter, host) into the step that resolves the caller; do not rely on the library's audience check alone. The `Origin` / `Sec-Fetch-Site` rule applies to tokens as to keys.
- **The `401`:** with the flag on, `/mcp` on the app's host with no credential or a refused one answers `401` with `WWW-Authenticate: Bearer resource_metadata="<the protected-resource metadata address>"`. With a valid key, and on the workers.dev host, nothing changes.
- **The flag:** one new flag in `workers/api/src/flags.ts`, named in the existing style, failing closed, evaluated so that an unauthenticated request does not cost a PostHog call each time if the existing code offers a cheaper pattern (say what you did). Off: every route above answers exactly as today (the three new paths as unknown routes, `/mcp` without a credential as today, a colon-bearing bearer as an unknown key, and no KV read at all). The flag is not created in PostHog by this task: absent is off.
- **Smoke (`scripts/smoke`):** steps that pass with the flag off (today's behaviour on the app's host, and the `e2e` key still publishing at `/mcp` there) and, written so they run when the metadata shows the feature on, R-0011 §8's steps 1 to 4, 6 and 7. One passing and one failing case each in the smoke's tests.
- Tests in workerd: issue a grant and token with the library's own helpers (as the Allow page later will), then: publish at `/mcp` on the app's host with it; refused at `/v1`, on the workers.dev host, from a request with `Origin`, after the account is suspended (and accepted again after restore), after the grant is revoked, with the flag off; `whoami` says `via: oauth`; the per-account limits count it; the metadata documents hold exactly what §4 and §8 say; keys behave byte-for-byte as before on both hosts.
- Document in `workers/api/README.md` (including the rollback floor of R-0011 §7 and that revoking takes up to about a minute while suspension is immediate: correction 5).
- Out: the Allow page and sign-in resume, "agents you allowed" on `/keys` and the limit of 10, turning the flag on, `infra/`, the viewer, governance files, `.github/`.

## Threat model
- A token must never be more than its account's personal key: no founder routes, no house pages, no other account's pages, nothing at `/v1`.
- A value that merely looks like a token (colons, nonsense, another deployment's token, a token for another resource) is refused without error and without revealing why.
- A suspended account's tokens stop on the next request.
- With the flag off the product behaves exactly as today and reads nothing from KV; a KV outage or an exhausted free allowance must not break key sign-in, sessions, the app or the viewer.
- No token, code, grant id or client secret reaches a log line or PostHog.
- A stranger cannot make the Worker write to KV before signing in (no registration, no `client_assertion`).
- Keys keep working unchanged at `/mcp` and `/v1` on both hosts.

## Acceptance criteria
1. The workerd tests above pass, including a token made by the library's helpers publishing a page that then appears in that account's list.
2. With the flag off (the default), every existing test passes with no assertion weakened and a test proves no KV operation happens on any request.
3. `scripts/deploy-guard`, `scripts/infra-guard`, `npx tsc --noEmit -p .`, `shellcheck scripts/*`, and the workers, smoke, view and browser test projects pass.
4. After merge (checked by the executive): the deploy succeeds with the new binding and compatibility flag and the smoke passes with the flag off. If the deploy fails for lack of a KV permission on the deploy token, that is the founder's step 4 in R-0011 §10; report it, change nothing.

## Budget / stopping condition
About 150 tool steps. If the library cannot be used inside our own `fetch` through its documented API, or it needs the Worker wrapped, or `global_fetch_strictly_public` breaks an existing test, stop and report with the evidence.
Review rounds: 0
