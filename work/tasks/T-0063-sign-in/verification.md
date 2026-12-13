---
task: T-0063
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ba4abedd66e09ce4bae46e3b8672b1d1cbdac414
verdict: pass-with-notes
---

## Round 2 (2026-12-13), at ba4abedd66e09ce4bae46e3b8672b1d1cbdac414

Scope: the round 1 blocking issue B1, plus what changed in `git diff 6e57518 ba4abed` (9 files). The contract's "## Changes" note (9261fc6) now defines the callback's behaviour: a 200 page with a meta refresh and a Continue link, with the session cookie still `SameSite=Strict`.

**B1 is resolved.** The verdict is now `pass-with-notes`.

- **The fix** (`workers/api/src/app.ts:169-179`): on success the callback answers `html("Signing you in", …, 200, [noState(), sessionCookie(token)], '<meta http-equiv="refresh" content="0;url=/pages">')`. Failures still answer `303 /?signin=…` through `to()`, unchanged.
- **My Chromium probe, re-run against the new code:**
  - **First sign-in through a stand-in Authorize page that the person submits** (a cross-site POST, then a 302 to the callback): the callback answers `200` and the browser lands on `/pages`, signed in, showing the GitHub name.
  - **GitHub redirects at once:** lands on `/pages`.
  - The probe file is kept at `/tmp/claude-0/s/274225900630/scratchpad/spectral-plane/T-0063/zz-review-probe.test.mjs`.
- **The callback page:**
  - Headers, as captured in Chromium: exactly the four app headers (CSP as in the contract, `no-store`, `no-referrer`, `nosniff`) and `text/html`. Nothing in the CSP or the other headers stops the meta refresh in Chromium: the refresh ran.
  - Body: a fixed string. It holds no script, no code and no state; the refresh and the Continue link both point only to `/pages`.
  - Cookies: the workerd test asserts `__Host-session=<64 hex>; Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Strict` and that the state cookie is cleared (`sign-in.test.ts:135-150`, `:252`).
- **Back from `/pages`:** goes to the stand-in's Authorize page. The callback entry was replaced by the refresh, so the callback does not run again. If it did, it would be harmless: the state cookie is cleared and the code is single use.
- **The author's browser test now catches the old defect.** I temporarily turned the success branch back into `return redirect("/pages", …)` and ran `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/sign-in.test.mjs`: the test "signs a new person in … through GitHub's Authorize page" fails (it times out waiting for `/pages`); 1 failed, 4 passed. I then restored `app.ts` byte for byte from a copy; `git status` was clean afterwards.
- **The smoke's new app gate** (`scripts/smoke:1050-1061`): it waits, with the existing gate helpers and the existing `stale_budget` (60 s), until `/` on the app host answers 200 with "Sign in with GitHub".
  - The old version answers `/` with the JSON 404, so the gate waits for the new one.
  - If nothing good arrives within the budget, it dies with "app home: no answer from the deployed version". So it cannot hide a failure, and the three steps after it still judge the answers in full.
  - When sign-in is not set up, `/` still shows the link, so the gate passes and the `/auth/github` step prints NOT SET UP as before.
  - A healthy deploy would fail only if the custom domain took more than 60 s to serve the new version, the same rule the API and viewer gates already apply.
  - `${app_host:+-H "Host: $app_host"}` expands to two words, as intended (checked in bash).
  - `shellcheck` is clean and the smoke tests pass, 59/59.
- **`cleanup.ts`:** adds `DELETE FROM sessions WHERE expires_at <= ?`, bound to the cron's `now`, so it deletes only expired sessions. The new test keeps a session that has not ended and deletes the one that has (`workers/api/test/cleanup.test.ts:203-211`). This uses the same boundary as `findSession` (`expires_at > now` is live).
- **`workers/api/README.md`:** `git diff 6e57518 ba4abed -- workers/api/README.md` has exactly two changed lines: the callback row (it now describes the 200 page) and the Sessions bullet ("and by the daily clean-up"). Nothing else changed, so the README is intact.
- **Tests changed in `sign-in.test.ts`:** three expectations moved from `303 /pages` to `200` plus checks of the page. That matches the contract's change, and no assertion was weakened: the cookie attribute and state-clearing assertions are unchanged.

### Round 2 commands (at ba4abed)
- `scripts/deploy-guard && scripts/infra-guard`: ok (2 configs), ok
- `shellcheck scripts/*`: exit 0
- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run --project workers`: 622/622
- `--project smoke`: 59/59
- `--project view`: 397/397
- `npm run test:browser`: 8 files, 71/71
- Leak grep over all four outputs (`gho_`, `test-client-secret`, `code=`, `state=`, `__Host-session=`, `access_token`): 0 hits each
- The reviewer probe and the 303 mutation described above

### Notes (non-blocking)
- **Still unverified:** Firefox and Safari. A meta refresh is a fresh same-origin navigation, which should be same-site in every browser, but this is reasoning, not a test. The founder's production sign-in remains the proof that is owed.
- **Suggestions from round 1 that still apply:** an orphan session when someone signs in while already holding one; no limit on how fast sessions are created.

---

# Round 1 (kept for the record; B1 is resolved above)

## Summary
The security boundary holds: I found no way to sign in as someone else, forge a sign-out, reach `/v1` or `/mcp` with a session, or leak a code, state, token, session or secret. But **acceptance criterion 1 fails in real use.** A new person signing in for the first time goes through GitHub's **Authorize** page. When they click Authorize, the navigation back to the app is started by a github.com document. The callback's `303 /pages` belongs to that same cross-site navigation, so the `SameSite=Strict` session cookie is not sent. The person lands on `/`, looking signed out, with no message. The author's browser test does not show this because its stand-in GitHub answers `/login/oauth/authorize` with an immediate 302: the whole chain is then started by the app's own link, which is only what happens once the person has already authorized the app.

## Blocking issues

### B1. A first sign-in through GitHub's consent page lands on `/`, not signed in (AC 1)
- Where: `workers/api/src/app.ts:169` (`return redirect("/pages", [noState(), sessionCookie(...)])`), together with the Strict cookie at `app.ts:76`.
- Reproduce: in Chromium, use the browser stack with a stand-in GitHub whose `/login/oauth/authorize` returns a page with an **Authorize** form. The form POSTs to the stand-in, which 302s to `redirect_uri?code=…&state=…`, as github.com does the first time. Probe: `/tmp/claude-0/s/274225900630/scratchpad/spectral-plane/T-0063/zz-review-probe.test.mjs` (copy it into `workers/view/browser-test/` and run `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/zz-review-probe.test.mjs`). Output:
  ```
  PROBE consent: landed on http://localhost:36173/ cookies: __Host-session
  PROBE consent: body says signed in: false
  PROBE consent: after typing /pages: http://localhost:36173/pages
  PROBE at-once: landed on http://localhost:36173/pages
  ```
  The session was created and the cookie stored, but the redirect to `/pages` did not carry it, so `/pages` sent the person to `/`. Typing `/pages` afterwards works. Clicking "Sign in with GitHub" again works in Chromium, because GitHub now redirects at once. That second sign-in also leaves an orphaned session row behind.
- Same probe, isolated on a minimal server (cross-site POST, then 302 to a callback that sets a Strict cookie): `cb-303` (a 303 to `/pages`, as T-0063 does) gives `cookie=` (not sent). `cb-meta` (a 200 page with `<meta http-equiv="refresh" content="0;url=/pages">`, served with `CSP default-src 'none'` and `Referrer-Policy: no-referrer`) gives `cookie=__Host-s=cb-meta` (sent).
- Other browsers (reasoning only, not run): the immediate-redirect case also depends on the browser ignoring the cross-site hop in the redirect chain. RFC 6265bis (§5.2, "same-site" requests and redirect chains) allows a browser to treat a navigation whose redirect chain crossed sites as cross-site. A browser that does so would drop the Strict cookie on *every* return from GitHub, and nobody could sign in. Firefox and Safari are unverified.
- Smallest robust fix that keeps the threat model (no script, cookie still Strict): answer a successful callback with `200` and a tiny page built by `html()` (so it has the full header set) containing `<meta http-equiv="refresh" content="0;url=/pages">` and a visible "Continue" link to `/pages`. That is a new navigation started by the app's own document, so it is same-site in every browser. CSP has no directive against a meta refresh. A declarative refresh replaces the history entry, and `no-referrer` keeps the code out of the next request. The code is single use and worthless without the client secret. The contract asks for the code to be "stripped by answering the callback with a redirect", so the executive should accept this wording change. Alternative: `SameSite=Lax` for the session. GET changes nothing, and every POST already needs the exact Origin and the token, but that changes a value the contract fixes. Add a browser test with a consent page either way.

## Criteria
1. **Fails in real use (B1).** The test that exists passes (sign in, `/pages` shows the name, sign out, `/pages` goes to `/`, same account again, per the unit tests) only on GitHub's immediate-redirect path.
2. **Pass.** `sign-in.test.ts` covers wrong or missing Origin (including `https://speck.page` and `null`), missing, wrong or other-session tokens, and wrong, missing, reused or foreign state. The browser test covers a cross-site form (403, still signed in). My login-CSRF probe also passes: the attacker's code and state with the victim's own state cookie, or with none, give `/?signin=failed` and nothing is fetched from GitHub.
3. **Pass.** The suspended tests pass. `setSuspended` now deletes sessions in the same batch as the UPDATE. It still returns `changes === 1` of the UPDATE, and the T-0062 tests pass unchanged.
4. **Pass.** All existing suites pass. The only change to an existing test is the migration list in `rollback.test.ts` (legitimate). App paths on other hosts give the JSON 404. A session on `/v1/whoami` or `/v1/artifacts` gives 401 (author's tests and my probe, including the house account's session).
5. **Pass.** I grepped the output of the workers, smoke, view and browser runs for `gho_`, `test-client-secret`, `smoke-test-client-secret`, `browser-test-client-secret`, `code=`, `state=`, `__Host-session=` and `access_token`: 0 hits each. The guards and the smoke tests pass.

## Threat model, line by line
- **OAuth state:** 32 bytes from `crypto.getRandomValues` (256 bits, hex). Kept in `__Host-oauth-state` (Secure, HttpOnly, Lax, Path=/, 600 s). The cookie's value must be 64 characters and is compared with `same` (constant time, length-safe). Every callback answer clears it, so it is single use. There is no server-side list of used states: a replay needs the victim's cookie and fails at GitHub anyway (code used once). Fine at this stage.
  - `error=access_denied`, a missing cookie, a mismatch, a replay: all give `303 /?signin=failed` and clear the cookie (tested).
  - `redirect_uri` is fixed (`APP_ORIGIN` + constant), and there is no return-to parameter.
  - The code leaves the address bar through the 303 (but see B1's fix).
- **Cookie tossing from speck.page:** the `__Host-` prefix forbids `Domain`. Pages on speck.page run under `sandbox allow-scripts` (`workers/view/src/header-constants.ts:10`, no `allow-same-origin`), so their origin is opaque and `document.cookie` cannot set anything. The viewer sets no cookie (the smoke still forbids it). Two cookies of one name are trusted for neither. A case-changed name (`__host-session`) is not read (my probe). Closed.
- **github.ts:** `typeof id === "number"`, and the core requires `Number.isSafeInteger` and ≥ 1. The login must match `^[A-Za-z0-9][A-Za-z0-9-]{0,38}$`. A string `"1753824"` is refused (author's test and my probe). `redirect: "manual"`, and any non-200 is refused. Answers are limited to 64 KB, and the UTF-8 decode is fatal. A GitHub that never answers: `AbortSignal.timeout(8000)` per request; my probe got `/?signin=unreachable` after 8.0 s. The token is used once, never stored, never logged. Accounts are keyed by `github_id` only (`ON CONFLICT (github_id)`).
- **Session cookie:** `__Host-session=…; Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Strict`, no Domain. Only SHA-256 is stored. Expiry is checked in SQL (`expires_at > ?`). Sign-out deletes the row. Suspension makes `findSession` miss and deletes the rows. Another account's csrf is refused (tested).
- **CSRF on POST:** `Origin` must be byte-for-byte `new URL(APP_ORIGIN).origin`, so `null`, a missing Origin and `https://speck.page` are refused. The token is `SHA-256("csrf:"+session)`. `GET /auth/sign-out` is 404.
  - The `Origin: null` claim is correct per the Fetch standard: under the `no-referrer` policy a non-GET request's Origin is serialized as `null` even when it goes to the same origin.
  - The `<meta name="referrer" content="same-origin">` on `/pages` only is sound. `/pages` has no outbound links, `form-action 'self'` blocks posting elsewhere, and its URL carries no secret. The only Referer it causes is `https://app.speck.page/pages` on same-origin requests (`/app.css`, the sign-out POST). The HTTP header set is unchanged.
- **Host routing:** `new URL(request.url).host` against `APP_ORIGIN`'s host. My probe: `X-Forwarded-Host`, `Forwarded: host=` and `X-Original-Host` on the workers.dev address all give the JSON 404. An upper-case host is the app. A port makes it another host. On Cloudflare, `request.url`'s host is the host the request was routed to, so no forwardable header decides it. `/v1`, `/mcp` and `/healthz` are excluded from the app on every host (`isApiPath`). A publish key on cookie routes gets nothing (tested). Keyless-from-a-page is unchanged (browser test `no-key-from-pages` passes).
- **HTML:** one `esc`. The login is escaped. `?signin=` is mapped through a fixed table. The four headers are on every app answer: `respond()` is the only builder, used for pages, redirects, 404, 403, 500, 503 and `/app.css` (the author's helper asserts it on every response). No script; the CSP is exactly the contract's.
- **House account:** nothing in this task reads `HOUSE_GITHUB_ID` except documentation. A house-number session has no access on `/v1` (probe). Only an integer `id` equal to 1753824 from GitHub's answer can map to it.
- **Open sign-up:** there is no rate limit on new accounts or sessions. Every sign-in inserts a session row, and one GitHub account can loop sign-ins to grow `sessions` (30-day rows, pruned only on the next sign-in). Not required by the contract; see the suggestions.
- **Migration 0008:** add-only. The UNIQUE index on nullable `github_id` allows many NULLs (SQLite treats NULLs as distinct). Old code never names the new column or table, so it is safe if the code is rolled back.
- **Smoke:** `cookie_allowed=yes` only inside `app_request`. `/v1`, `/mcp` and the viewer still fail on any `Set-Cookie`: a new test case, and the old "a cookie" cases remain. `Set-Cookie2` is forbidden everywhere. The NOT SET UP path is tested with `signIn: false`. Against production as it is, the three steps should pass: the secret exists and the domain is attached. I did not run them against production.

## Adversarial checks
Probes kept at `/tmp/claude-0/s/274225900630/scratchpad/spectral-plane/T-0063/` (removed from the worktree):
- `zz-review-probe.test.mjs` (Chromium, through `startStack`):
  - consent-page sign-in: **fails, B1**;
  - immediate-redirect sign-in: lands on `/pages`;
  - 303 versus meta-refresh hand-over after a cross-site navigation: 303 loses the Strict cookie, meta refresh keeps it.
- `zz-review-probe.test.ts` (workerd), 5/5 pass:
  - GitHub hangs: `unreachable` after 8 s, no session;
  - a string house id is refused, and a house-number session gets 401 on `/v1`;
  - forwarded-host headers do not reach the app, an upper-case host does, a port does not;
  - login CSRF with a mismatched or missing state cookie: no fetch to GitHub, `failed`;
  - a case-changed or duplicated session cookie name is not read.

## Commands run (at reviewed_head)
- `scripts/deploy-guard && scripts/infra-guard`: ok (2 configs), ok
- `shellcheck scripts/*`: exit 0
- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run --project workers`: 18 files, 621/621
- `npx vitest run --project smoke`: 59/59
- `npx vitest run --project view`: 11 files, 397/397
- `npm run test:browser`: 8 files, 71/71
- Log leak grep: 0 hits (see criterion 5)

## Suggestions (non-blocking)
1. Add a browser test whose stand-in GitHub shows a consent page; the current one only covers the already-authorized path.
2. Signing in again while holding a session leaves the old row alive; delete it when the old cookie is sent (or just let expiry handle it). Consider pruning expired `sessions` in the daily cron, and a per-account cap on live sessions, since every sign-in inserts a row with no rate limit.
3. Smoke: the app steps do not retry for a stale version the way the API gate does (`stale_budget`); a slow propagation to the custom domain would fail the step and roll back a good deploy. Consider the same readiness loop.
4. On a failed or suspended sign-in for an existing account, `signIn` still updates `github_login` (harmless; note it).
5. R-0010 §6.3: record the `Origin: null` / `same-origin` meta finding, as the author proposes.

## Not verified
Firefox and Safari behaviour (not available); anything against real GitHub or `app.speck.page` (no network by instruction); the founder's production sign-in.
