---
id: T-0074
title: Let ChatGPT finish connecting, by accepting its signed client assertion at the token endpoint
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
The founder added `https://app.speck.page/mcp` in ChatGPT on 2026-12-13, signed in and pressed Allow, and ChatGPT then said "We couldn't confirm the connection". The server shows why: a grant for the client `https://chatgpt.com/oauth/client.json` was made and its code was never exchanged. ChatGPT's client document (pasted by the founder) says `"token_endpoint_auth_method":"private_key_jwt"`, `"token_endpoint_auth_signing_alg":"RS256"`, `"jwks_uri":"https://chatgpt.com/oauth/jwks.json"`, redirect address `https://chatgpt.com/connector_platform_oauth_redirect`. Our router refuses every `/oauth/token` request that carries `client_assertion` (T-0070, R-0011 review correction 4a), so ChatGPT's exchange is turned away before the library sees it. Founder decision, 2026-12-13: "ChatGPT: yes".

Make ChatGPT's token exchange and refresh work, without reopening what correction 4a closed for everyone else.

Read `workers/api/src/oauth.ts` (`handleOAuth`, the `client_assertion` refusal), `work/tasks/T-0067-oauth-design/verification.md` correction 4, `workers/api/README.md` "OAuth" and "the Allow page", and the library `@cloudflare/workers-oauth-provider` 1.4.2 in `node_modules` for how it verifies `private_key_jwt` for a client metadata document client (the `jti` marker it writes, the `jwks_uri` fetch, the audience it expects, which algorithms it accepts). Use only its documented configuration.

## Scope
- **A short list in code of client ids that may authenticate with an assertion**, holding exactly `https://chatgpt.com/oauth/client.json`. A token request with `client_assertion` is passed to the library only when the assertion names a client on that list (read the unverified `iss`/`sub` of the assertion, or `client_id` if sent, only to choose; the library still verifies the signature against the client's own keys). Every other assertion is refused exactly as today, before any KV operation. A malformed assertion is refused the same way, never a 500.
- Whatever library configuration `private_key_jwt` with RS256 needs, and the authorization-server metadata saying what is true (`token_endpoint_auth_methods_supported`, signing algorithms). The smoke's metadata step is updated if the metadata changes; one passing and one failing case in the smoke's tests if a step changes.
- If the library expects an audience or issuer that depends on the request's origin, make sure the rebuilt request (`onOwnOrigin`) gives the one ChatGPT will sign for (`https://app.speck.page` or its token endpoint; say which the library accepts).
- Tests in workerd: a client metadata document with `private_key_jwt` and a `jwks_uri` served by the test's `fetch` mock, a key pair made in the test, the whole exchange (authorize as T-0072's tests do, then the token request with a signed assertion, then a publish at `/mcp`, then a refresh); a replayed assertion is refused; an assertion signed by another key is refused; an assertion for a client not on the list is refused with no KV operation; the public-client flow (Claude) is unchanged.
- `workers/api/README.md`: the rule, the list, and the residual risk (each accepted assertion writes one single-use marker; only the listed client's own keys can cause it).
- If you find while reading the library that ChatGPT's flow needs something else to succeed (for example the grant type `urn:ietf:params:oauth:grant-type:jwt-bearer`, a `resource` parameter, or the page after Allow being a plain redirect), do not build it: report it with the evidence.
- Out: the Allow page, `/keys`, the flag, `infra/`, the viewer, governance files, `.github/`, any other client on the list.

## Threat model
- A stranger with a client document and keys of their own still cannot make the Worker write to KV before signing in: their assertion is refused before the library.
- The list is matched exactly; a look-alike client id (another path, another host, a trailing character, different case in the host) is not on it.
- Choosing by the unverified assertion grants nothing: the library verifies the signature with keys fetched from the listed client's own `jwks_uri`, and a replay is refused.
- A token got this way is the same caller as any other OAuth token: the account that pressed Allow, at `/mcp` on the app's host only.
- No assertion, code or token reaches a log line or PostHog.
- Claude's connectors, keys, sessions and the viewer are unchanged.

## Acceptance criteria
1. The workerd tests above pass, including a full exchange and refresh with a signed assertion for the listed client and the three refusals.
2. Existing tests pass with no assertion weakened except any that asserted the blanket refusal, which now assert the refusal for a client not on the list.
3. `scripts/deploy-guard`, `npx tsc --noEmit -p .`, `shellcheck scripts/*`, and the workers, smoke, view and browser test projects pass.
4. After merge (the executive and the founder): the deploy's smoke passes, and the founder adds the connector in ChatGPT again and it connects and publishes a page.

## Budget / stopping condition
About 120 tool steps. If the library cannot verify `private_key_jwt` for a client metadata document through its documented API, or needs RS256 support it lacks, stop and report with the evidence.
Review rounds: 0
