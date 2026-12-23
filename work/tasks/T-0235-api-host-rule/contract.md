---
id: T-0235
title: "Custom domains D0: the API Worker answers only on its own hosts"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-101 (the founder, 2026-12-23): people will connect their own domains to a space, subdomains first. R-0027 (research, in review on branch `t-0234-custom-domains-research`; not needed to do this task) found that once custom hostnames and Worker routes exist on the `speck.page` zone, a person's own domain could probably be made to reach the `spectral-api` Worker (a proxied CNAME to a name that has a route to it). Today `spectral-api` answers `/v1` and `/mcp` on any host that reaches it; only the app, `/_api/` and sign-in are tied to the app's host (`isAppHost`, `workers/api/src/host.ts`). This build closes that before any route is added: `spectral-api` answers only on the hosts that are its own.

## Scope
1. **The rule.** In `workers/api/src/index.ts` (the first thing a request meets), a request whose host is not one of the Worker's own hosts gets a plain `404`, with no body that tells anything, no redirect, no CORS headers, before any routing, storage read or authentication. Own hosts: the app's host (`APP_ORIGIN`), and the Worker's `workers.dev` host. Find out how the `workers.dev` host is known today (config, `workers/api/wrangler.jsonc`, `infra/`, `scripts/smoke`, the connectors that use it: `spectral-api.spectral-plane.workers.dev`) and name it exactly, not by suffix: any `*.workers.dev` must not pass. If it has to be a new non-secret var in `wrangler.jsonc`, add it there (allowed: it is not a route, a binding or a resource; `scripts/deploy-guard` must still pass) and say so.
2. **Local and tests.** `wrangler dev`, the workers tests, the browser test stack (`workers/view/browser-test/stack.mjs`) and `scripts/smoke` against a local stack must keep working: decide how local hosts are allowed (for example the configured values in dev vars or test config), without a rule in production code that lets `localhost` or `127.0.0.1` through in production. Say what you chose and why it cannot be reached in production.
3. **What is not HTTP.** The RPC entrypoint the viewer calls (`workers/api/src/view.ts`), scheduled handlers and any service binding are not affected; confirm and say so.
4. **Normalise.** Compare hosts in lower case, with any trailing dot and port handled, from `request.url` only (never from a header a client can set).
5. **Docs.** `workers/api/README.md`: the rule in two sentences. `infra/MANUAL.md` is not changed here.
6. **Tests** (workers project): a request for `/v1/whoami`, `/mcp`, `/`, `/_api/…`, `/authorize` and an OPTIONS preflight on a foreign host (`pages.example.com`, `evil.workers.dev`, `app.speck.page.example.com`, the viewer's own host `speck.page`) answers the same 404 and reads no storage; the same requests on the app's host and the Worker's workers.dev host behave as before. `scripts/smoke`: one step only if production can show it cheaply without a new host (if not, none; say so).
- Out of scope: the viewer, routes, custom hostnames, any Cloudflare setting.

## Threat model
- A custom domain serving our API under someone else's name: cookies for their origin, a phishing-shaped sign-in, an agent or key talking to a look-alike host. After this build no API path answers there.
- Host confusion: suffix and prefix look-alikes, case, trailing dot, a port, an IP literal, an empty host. All 404.
- Existing users: the app, the workers.dev endpoint used by publish keys, connectors and the smoke check must keep working byte for byte. Check that the founder's connectors and `scripts/smoke` use only those two hosts (read the scripts and docs; do not call production).
- Deploy order: this is safe to deploy alone, before anything else of custom domains exists.

## Binding rules
No `setTimeout`/`setInterval` in product code. No migration. Do not weaken or delete an existing test; list each changed assertion with the reason (tests that used an arbitrary host may need the configured one: say which). Do not touch governance files. Never run `wrangler deploy` or anything that reaches the Cloudflare account.

## Acceptance criteria
- Scope 1 to 4 hold, each shown by a test that fails without the change.
- `npm run check`, `scripts/deploy-guard`, `npx vitest run --project workers`, `npx vitest run --project view`, alone `npx vitest run --project smoke`, and the browser tests `npx vitest run --config vitest.browser.config.ts allow access-account-react` pass (the stack still starts).

## Budget / stopping condition
Small. Stop and report if the Worker's workers.dev host cannot be known exactly without a new binding or resource, or if a real client of ours uses a third host.

Review rounds: 0
