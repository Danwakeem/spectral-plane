---
task: T-0063
author: worker (Claude)
---

## Summary
Anyone can open `https://app.speck.page`, sign in with GitHub, land on `/pages` (their GitHub name, **Sign out**, an empty list placeholder) and sign out. New adapter `workers/api/src/app.ts` (routes, cookies, HTML, one `esc` function), GitHub client `workers/api/src/github.ts`, three capabilities in `packages/core/src/capabilities.ts` (`signInWithGithub`, `readSession`, `signOut`), store methods in `packages/core/src/store.ts` and `workers/api/src/store.ts`, migration `0008_sign_in.sql` (add-only: `accounts.github_id` unique, `accounts.github_login`, table `sessions`), vars in `wrangler.jsonc` (`APP_ORIGIN`, `GITHUB_CLIENT_ID`, `HOUSE_GITHUB_ID`; `deploy-guard` accepted them unchanged), smoke steps, docs. No workflow, `.github/`, `workers/view/src`, `infra/*.tf` or governance file was touched.

Findings that differ from, or are not in, the contract:
- **`Referrer-Policy: no-referrer` and the exact-`Origin` check conflict in a real browser.** Chromium sends `Origin: null` with a form posted to its own origin when the page's policy is `no-referrer` (Fetch standard). The first browser run refused the page's own sign-out. Fix, kept inside the contract: the header stays `no-referrer` on every answer; `/pages`, the only page with a form, adds `<meta name="referrer" content="same-origin">`, so its form sends the exact origin and nothing is sent to any other site. Not accepting `Origin: null` (that would let a sandboxed frame forge). R-0010 §6.3 should say this.
- `SameSite=Strict` is dropped on a redirect that ends a cross-site navigation (found in review round 1, GitHub's Authorize page); see "Round 1 fix": the callback answers a page with a refresh instead. The browser test's stand-in is on a different site (`127.0.0.1` against `localhost`) and shows an Authorize form.
- "State used once" is enforced by clearing the `__Host-oauth-state` cookie on every callback answer plus GitHub's single-use code; there is no server-side list of used states (that would need storage). A replay by someone who holds the cookie fails at GitHub.

## Acceptance criteria
1. **Browser test against a stand-in GitHub:** `workers/view/browser-test/sign-in.test.mjs`: sign in from `/`, land on `/pages` showing the name (no code or state in the address, cookie `__Host-session` HttpOnly, Secure, Strict, `document.cookie` empty), sign out with the page's own form, `/pages` then redirects to `/`, sign in again. "Same account" is proven in `workers/api/test/sign-in.test.ts` ("makes an account ... again later it is the same account", and the rename and reused-name tests): the browser cannot see the account id.
2. **POST refusals and state:** `sign-in.test.ts` "a forged request from another site" (wrong or missing `Origin` incl. `https://speck.page`, `null`, lookalikes; missing, wrong, other-session, upper-cased token; wrong body type; no cookie; each leaves the session working) and "a sign-in that is forged or replayed" (wrong, missing, empty, extended state; no or foreign cookie; reuse; GitHub `error`; a code that is not a code; no return-to parameter). The browser test also posts a form from another site: 403, still signed in.
3. **Suspension:** "a suspended account": sign-in answers `/?signin=suspended` with no session row; an existing session stops on its next request and its row is deleted; restoring does not revive the old cookie; a left-behind row is refused anyway because every request asks the account.
4. **Existing behaviour:** all existing tests pass with no assertion weakened (list below). App paths on another host or a lookalike host: `404 no such route`, no cookie. A session cookie to `/v1/whoami`, `/v1/artifacts` (GET and POST) and `/mcp`, on both hosts: refused. A publish key or the founder key to `/pages` and `/auth/sign-out`: no access. The viewer is untouched (its tests pass; `workers/view/src` not changed).
5. **No leaks; guards:** the browser test checks that neither dev server's output holds the session, any state, any code, `gho_`, or the client secret (npm's echo of the test's own command line excluded). `sign-in.test.ts` shows only GitHub's two addresses are ever fetched (no PostHog), and that the database holds no code, token, secret or session value (only the SHA-256). `deploy-guard`, `infra-guard` and the smoke's tests pass.

Threat-model lines, one test each: session cookie next to strangers' pages (cookie attributes asserted; no `Domain`; viewer tests unchanged; smoke still forbids a cookie from `/v1`, `/mcp` and the viewer), sign-in forgery and cookie tossing (state tests, duplicate-cookie test, un-prefixed cookie ignored), forged cross-site request (Origin and token tests, GET sign-out is 404, browser cross-site form), stolen or replayed session (only SHA-256 stored, sign-out deletes the row, expiry, suspension, another account's token), account mix-up (number not name), leaks (above; the callback's page is no-store, no-referrer, and the code single use), existing boundaries, HTML injection (hostile `login` row escaped; a login with markup refused at sign-in; `?signin=<script>` never echoed).

## How to verify
```
scripts/deploy-guard && scripts/infra-guard
shellcheck scripts/*
npx tsc --noEmit -p .
npx vitest run --project workers     # 18 files, 621 tests
npx vitest run --project smoke       # 59 tests
npx vitest run --project view        # 11 files, 397 tests
npm run test:browser                 # 8 files, 71 tests
scripts/work-check lint
```
Results in this session: deploy-guard ok (2 configs), infra-guard ok, shellcheck no output (exit 0), tsc exit 0, workers 621/621, smoke 59/59, view 397/397, browser 71/71 (`npm run test:browser` ran its `playwright install` step: the pre-installed Chromium was one revision behind the package, the shell for the right revision downloaded; only the ffmpeg download was refused by the proxy, which the tests do not use), work-check "60 task(s) ok".

## Changes to existing tests and guards
- `workers/api/test/rollback.test.ts`: the expected list of migration file names gets `0008_sign_in.sql` appended (the test pins the list; every migration task has extended it). No assertion weakened.
- `workers/api/test/helpers.ts` is unchanged: `call` still fails any response with `Set-Cookie` or CORS headers. The app's own tests use their own helper, which asserts the four app headers on every response instead.
- `scripts/smoke`: the "no `Set-Cookie`" rule is narrowed as the contract says: `cookie_allowed` is `yes` only inside `app_request`; `/v1`, `/mcp` and the viewer still fail on any cookie (proved by the new smoke test "a cookie on one API answer", beside the old "a cookie" cases). `Set-Cookie2` stays forbidden everywhere. No `.github/` change: the smoke's app origin and client id are constants in the script.
- `workers/api/smoke-test/smoke.test.mjs`: the proxy sends app requests by `node:http` (fetch will not send a `Host` header), the deployed-run stand-in `curl` also routes `https://app.speck.page` (to the local Worker, with that `Host`, and asserts the key is never sent there), 13 new failure cases, one NOT SET UP case. `workers/view/test/workers.mjs`: the test Workers now carry `APP_ORIGIN`, `GITHUB_CLIENT_ID`, `HOUSE_GITHUB_ID` and (unless `signIn: false`) a made-up client secret. `workers/view/browser-test/stack.mjs`: optional `github` stand-in address, returns `app`. `vitest.config.ts`: a made-up `GITHUB_CLIENT_SECRET` test binding.

## Round 1 fix (review blocking issue)
On a first sign-in GitHub shows its Authorize page, so a 303 from the callback ends a navigation begun on github.com and Chromium withholds the SameSite=Strict cookie from /pages. Now (`finishSignIn`, `workers/api/src/app.ts`) a successful callback answers `200` with an app page (same header set, no script) that sets the session cookie, clears the state cookie, and holds `<meta http-equiv="refresh" content="0;url=/pages">` and a **Continue** link; failures still redirect to `/?signin=...`. The code leaves the address at the refresh; the page is `no-store` and `no-referrer`; the code is single use. The browser test's stand-in now shows an Authorize form the test submits (first sign-in), with a second case for GitHub sending the person straight back. Workerd tests, README updated. Also done: the smoke waits (the existing gate helpers) until the app's home page is the new Worker's before judging its three steps; the daily clean-up deletes expired sessions (`cleanup.ts`, with a test).

## Limitations and follow-ups
- Not checked here: anything against the real GitHub or `app.speck.page` (no network, by instruction). The founder's first production sign-in is the proof still owed (Dependencies); add it here after the merge. GitHub's exact answer shapes were built from the contract's description only.
- Signing in while holding a session leaves the old session row alive (the cookie is replaced); it ends at expiry or suspension.
- `HEAD` on the app answers its 404 page.

## Proposals
- R-0010 §6.3 should record the `Origin: null` finding above and the `same-origin` meta tag on pages with a form.
