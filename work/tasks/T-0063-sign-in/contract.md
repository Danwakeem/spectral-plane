---
id: T-0063
title: Sign in with GitHub on app.speck.page, with sessions (R-0010 task 4)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: boundary
---

## Objective
Anyone can open `https://app.speck.page`, sign in with GitHub and land on a signed-in page that is theirs, and sign out again. This is R-0010 §9 "Task 4" (`docs/research/R-0010-sign-in-and-my-pages.md`; read §6.2, §6.3 and §7), changed by the founder's decisions of 2026-12-13 (FDN-045): **anyone may sign in, there are no invitations**. "My pages" itself and the keys page are the next two tasks.

## Scope
- **Set-up that exists (founder, 2026-12-13):** `app.speck.page` is attached to `spectral-api` as a Custom Domain; a GitHub OAuth App with callback `https://app.speck.page/auth/github/callback` and client id `Ov23livGiGF5NZepztQF`; the Worker secret `GITHUB_CLIENT_SECRET`. Put in `workers/api/wrangler.jsonc` `vars`: `GITHUB_CLIENT_ID` (that id), `HOUSE_GITHUB_ID` = `"1753824"` (the founder's public GitHub number; a var, not a secret, by the executive's choice) and `APP_ORIGIN` = `"https://app.speck.page"`. If `scripts/deploy-guard` refuses a var, extend the guard narrowly with its test; do not weaken a rule.
- **A new adapter** beside `http.ts` and `mcp.ts` (it parses, calls a capability, renders; AP-009), answering only when the request's host is `APP_ORIGIN`'s; on any other host these paths answer as unknown routes. Routes: `GET /` (what this is, and a **Sign in with GitHub** form or link; signed in, it leads to `/pages`), `GET /auth/github`, `GET /auth/github/callback`, `GET /pages` (signed in: a page that says who is signed in, with **Sign out**, and an empty list placeholder; not signed in: redirect to `/`), `POST /auth/sign-out`. `/v1`, `/mcp` and `/healthz` are unchanged on every host.
- **Pages** are HTML written by the Worker (S11: A): no script, no framework, every value escaped by one function. Headers on every app response exactly as R-0010 §6.3 (`Content-Security-Policy: default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`); if a style sheet is needed serve it from the app's own path.
- **Sign-in (§6.2, without invitations):** `GET /auth/github` makes a random `state`, keeps it in a short-lived cookie and redirects to GitHub's authorize address with the client id, the fixed callback and no extra scope. The callback checks `state` (once), exchanges the code with the client secret, reads the person's GitHub number and user name. A known number signs in; an unknown number gets a new account (migration `0008`: `sessions`, and the GitHub number and name on `accounts`, add-only). The account whose number equals `HOUSE_GITHUB_ID` is the house account: house keys' pages (no owner) are its pages for the tasks that follow; record how in the README, change no existing row. A suspended account cannot sign in.
- **Sessions:** 32 random bytes; the cookie holds them, the database their SHA-256. Cookie `__Host-session`; `Secure`; `HttpOnly`; `Path=/`; **`SameSite=Strict`**; 30 days. The `state` cookie also has the `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Lax` (it must survive the return from GitHub) and a life of minutes. Every `POST` must carry `Origin` equal to `APP_ORIGIN` exactly and a hidden token tied to the session; `GET` changes nothing. Sign-out deletes the row. Suspension (T-0062) must also end an account's sessions on the next request. The cookie routes never read `Authorization`; `/v1` and `/mcp` never read a cookie.
- **Never logged, never sent to PostHog:** GitHub's `code`, `state`, the access token, the session value, the client secret (`packages/core/src/log-guard.ts`). The access token is used once and not stored.
- **If `GITHUB_CLIENT_SECRET` is missing**, sign-in answers a plain "sign-in is not set up" page (503) and nothing else breaks.
- **Tests:** GitHub's two addresses come from settings that tests point at a stand-in; production values are constants. A browser test (`workers/view/browser-test/` stack or its like, `npm run test:browser`) signs in against the stand-in, reaches `/pages`, signs out. `scripts/smoke`: narrow the "no `Set-Cookie`" rule to `/v1`, `/mcp` and the viewer; add steps against the app's origin: `/` has the header set and no session cookie; `/pages` without a session redirects to `/`; `/auth/github` redirects to GitHub with our client id and callback, or, if sign-in is not set up, prints `smoke: sign-in: NOT SET UP, not checked` and passes. Give `deploy.yml` the app origin only if the smoke needs it as an argument (a workflow change makes the gate print `merge: owner`; avoid it if a default in the script will do).
- Document in `workers/api/README.md` and the set-up in `infra/MANUAL.md` (what the founder did, by hand, and how to replace the client secret). Out: "my pages" content, keys page, storing links, the viewer (`workers/view/`), OAuth for agents, deleting accounts, `infra/*.tf`, governance files.

## Threat model
- A session cookie next to strangers' pages on `speck.page`: `__Host-` cookies on the app's host only; the viewer is untouched and must still set and read no cookie.
- Sign-in forgery and cookie tossing: `state` random, bound to the browser by a `__Host-` cookie, single use; the callback address is fixed; there is no "return to" parameter.
- A forged request from another site, including from a page on `speck.page` (the same site as `app.speck.page`, so `SameSite` alone does not stop it): exact `Origin` check and session token on every `POST`; sign-out by `GET` must not work.
- A stolen or replayed session: only the SHA-256 is stored; sign-out, expiry and suspension end it; a session of one account can never act as another.
- Account mix-up: an account is keyed by GitHub's number, never by user name (names change hands).
- Leaks: no code, state, token, session value or secret in logs, PostHog, redirects' query strings we build, or error pages. GitHub's `code` is stripped from the address by answering the callback with a redirect.
- The existing boundaries stay closed: a cookie gives no access to `/v1` or `/mcp`; a publish key gives no access to the cookie routes; a request from a web page with a key is still keyless.
- HTML injection: a GitHub user name is untrusted and is escaped.
- Out of scope: abuse by people who sign in (limits and suspension exist; a report address does not), private pages.

## Acceptance criteria
1. In a browser test against a stand-in for GitHub: a new person signs in from `/`, lands on `/pages` showing their GitHub name, signs out, and `/pages` then redirects to `/`; signing in again reaches the same account.
2. A `POST /auth/sign-out` with a wrong or missing `Origin`, or without the session token, is refused and the session still works; a callback with a wrong, missing or reused `state` signs nobody in.
3. A suspended account cannot sign in, and a session it already had stops on its next request.
4. `/v1`, `/mcp`, the viewer and every existing key behave as before: existing tests pass with no assertion weakened; an app route on a host other than the app's answers as an unknown route; a session cookie sent to `/v1` gives no access.
5. No test log line holds a code, state, token or session value; `scripts/deploy-guard`, `scripts/infra-guard` and the smoke's own tests pass.

## Dependencies
The founder signs in once in production after the deploy (the executive cannot reach `app.speck.page` from a cloud session); that proof is added to `result.md` after the merge.

## Budget / stopping condition
About 150 tool steps. If sign-in cannot be done without script in the page, a new cloud resource, or a change under `workers/view/`, stop and report. If the work is clearly more than one reviewable pull request, land the adapter, sign-in and sessions with their tests first and report what is left.
Review rounds: 1

## Changes
- 2026-12-13 (executive, after review round 1): the callback no longer hands over with a redirect. With `SameSite=Strict`, a redirect that ends a navigation begun on github.com (the person's first sign-in, through GitHub's Authorize page) is sent without the session cookie, so the person landed on `/` looking signed out. On success the callback answers `200` with an app page that holds `<meta http-equiv="refresh" content="0;url=/pages">` and a "Continue" link, and sets the session cookie; the session cookie stays `SameSite=Strict`. This replaces "GitHub's `code` is stripped from the address by answering the callback with a redirect" in the threat model: the code leaves the address at the refresh, the page is `no-store` and `no-referrer`, and the code is single-use. A failed callback may still redirect to `/`. A browser test must sign in through a stand-in GitHub that shows an Authorize page the person submits. Review rounds: 2 (a real defect in a product feature).
