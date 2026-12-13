---
id: T-0072
title: The Allow page, so a person adds speck.page to their agent and presses Allow (R-0011 task 4)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
A person adds `https://app.speck.page/mcp` to their agent with no key, the browser opens our Allow page, they sign in with GitHub if needed, press Allow, and the agent publishes as them. This is R-0011 §10 "Task 4": build §5 in full, still behind the flag `spectral-oauth-connectors`. The executive creates and turns on the flag in PostHog after the deploy; this task does not.

Read `docs/research/R-0011-oauth-for-connectors.md` §4, §5, §8 and §9; **all of** `work/tasks/T-0067-oauth-design/verification.md` "Corrections the build contracts must carry" (4, 6 and 7 apply here; where the report and the review disagree, the review is right); `work/tasks/T-0070-oauth-resource/result.md` "What the next two tasks need to know about the library"; and `work/tasks/T-0071-agents-allowed/result.md` "What task 4 needs to know".

Start from `workers/api/src/app.ts` (`handleApp`, `notAvailableYet`, `finishSignIn`, `formOf`, the session and `__Host-oauth-state` cookies), `workers/api/src/oauth.ts` (`authorizationServer`, `onOwnOrigin`, `agentGrants`), `mayAllowAgent` in `packages/core/src/capabilities.ts`, `scripts/smoke`, and `workers/view/browser-test/agents.test.mjs` with its test-only entry.

## Scope
- **`GET /authorize`** on the app's host, replacing the "not available yet" page, following R-0011 §5 steps 1 to 4:
  - the cross-site hop (a page with no script that refreshes to the same path and query so the `SameSite=Strict` session cookie is sent), with a loop guard for a browser that sends no `Sec-Fetch-Site` (correction 7a);
  - `parseAuthRequest` on a request rebuilt on the app's origin; a request that fails without a trusted redirect address shows our error page and redirects nowhere;
  - signed in: the Allow page;
  - not signed in: "Sign in with GitHub to let *client* publish as you", the authorize query kept in a `__Host-authorize` cookie (`Lax`, 10 minutes, at most 2 KB, value encoded, correction 7b), and after the GitHub callback the browser returns to `/authorize` with that query, which is checked again from the start; the cookie is cleared. Nothing is written to KV before sign-in.
- **What the page shows** (§5): who asks, leading with the domain that serves the client's document, then its name; the account's GitHub login; where access goes (the redirect address's host), with the warning for a loopback address; what the agent can and cannot do; that it can be revoked under "Agents you allowed" on Keys; two buttons, Allow and Deny. Every client-supplied value is escaped and is never markup, a link or a script.
- **`POST /authorize`:** the same form checks as the other forms of the app (exact `Origin`, the session's form token, `formOf`), plus the library's consent handle bound to the browser by its own cookie (`cookiePrefix` apart from our cookies). Deny sends the browser back to the client with the library's denial. Allow asks `mayAllowAgent` with the account from the session, then: on "limit", a page that says to revoke one under Keys (no redirect to the client that could be mistaken for success is required; say what you chose); on "suspended" or "unavailable", a refusal and no grant; on allowed, complete the authorization with `metadata: { clientName }` exactly as T-0071 reads it, replacing the earlier grants of the same client (correction 6), and send the browser to the client.
- **Leaving the page after the POST:** the app's policy has `form-action 'self'`. Make the hop to the client's redirect address work in a real browser for both an `https` address and a loopback address, by correction 7c's way (a page that refreshes to the address) or by adding that one origin to this response's policy; the browser test decides. Merge the library's response headers into ours instead of sending two policies.
- **Unfinished grants:** an Allow whose code is never exchanged counts toward the limit of 10 for up to 10 minutes (T-0071 review, suggestion 3). Leave it, and say so on the "limit" page or in the README; do not build around it.
- **Flag off (the default until the executive turns it on):** every route here answers exactly as today with the flag off (unknown route), the sign-in flow is byte-for-byte as before when no `__Host-authorize` cookie is present, and no KV operation happens.
- **Smoke (`scripts/smoke`):** add R-0011 §8 step 5 (`GET /authorize` with an unknown client: an error page, no redirect, no session or grant cookie) beside the steps T-0070 added, still running only when the metadata shows the feature on. One passing and one failing case in the smoke's tests.
- **Browser test:** the whole flow with a local loopback client (PKCE, a client metadata document served locally or the nearest thing the local stack allows; say what you did): signed in, and signed out through the fake GitHub; Allow ends with a token that publishes a page at `/mcp`, the agent appears on `/keys`, and the page in "Your pages"; Deny gives the client the denial and no grant; a second Allow by the same client leaves one row on `/keys`.
- Document in `workers/api/README.md`, including the residual risk of correction 4 (a signed-in person loading the Allow page writes one short-lived KV entry each time; about 1,000 loads stop OAuth for the day on the Free plan; keys, sessions and the viewer are unaffected).
- Out: creating or turning on the flag in PostHog, `infra/`, the viewer Worker, governance files, `.github/`, MCP tools or `/v1` routes for grants, changes to what a token may do.

## Threat model
- An Allow cannot be made by a forged or cross-site request: exact `Origin`, the session's form token and the library's browser-bound handle are all required, and the request allowed is the one stored at `beginConsent`, never one rebuilt from the form.
- The account is the session's, decided in the core; the resume cookie carries only the authorize query, which is checked again after sign-in.
- The browser is sent to a client's address only after the library has checked the client and that exact redirect address; otherwise the error stays on our page. The hop page is not an open redirect: its path is fixed.
- The sign-in resume cannot send a person anywhere but `/authorize` on the app's host, and cannot be set by another site.
- A client's name, domain and redirect address are a stranger's text: escaped everywhere; the page cannot be framed.
- A suspended account, an account at the limit, or a KV or D1 failure never ends in a grant.
- No code, token, consent handle, grant secret or authorize query reaches a log line or PostHog.
- With the flag off nothing here is reachable and KV is untouched; keys, sessions, take-down and the viewer are unchanged in both states.

## Acceptance criteria
1. The browser test above passes: signed in and signed out, Allow leads to a published page, the agent on `/keys` and the page in "Your pages"; Deny leaves no grant; a repeat Allow by the same client leaves one row.
2. Workerd tests show: a POST without the form token, with a wrong `Origin`, or without the library's handle makes no grant; a suspended account and an account with 10 other agents get no grant; an unknown client or a wrong redirect address gets our error page and no redirect; the resume cookie cannot point outside `/authorize`.
3. With the flag off, existing behaviour is unchanged (existing tests pass with no assertion weakened, and a test proves no KV operation on `/authorize` and during sign-in).
4. `scripts/deploy-guard`, `npx tsc --noEmit -p .`, `shellcheck scripts/*`, and the workers, smoke, view and browser test projects pass.
5. After merge (the executive and the founder): the deploy succeeds and the smoke passes with the flag off; with the flag on, smoke steps 1 to 7 pass on the next deploy; the founder adds `https://app.speck.page/mcp` as a custom connector in the Claude app with no key, presses Allow and publishes a page; the same from Claude Code; both appear on `/keys`; one is revoked and stops within about a minute.

## Budget / stopping condition
About 200 tool steps. If the library's documented helpers cannot run the consent flow inside our own routes, if a real browser blocks the hop to the client in both ways named above, or if the local stack cannot serve a client metadata document the library accepts, stop and report with the evidence.
Review rounds: 0
