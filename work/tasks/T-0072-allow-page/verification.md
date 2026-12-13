---
task: T-0072
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 56a92ae108382b0bc1df8e93d9ce5da7335ba0ad
verdict: pass-with-notes
---

## Criteria

`git rev-parse HEAD` -> `56a92ae108382b0bc1df8e93d9ce5da7335ba0ad`; working tree clean before this file.

1. **Browser test: pass.** `npm run test:browser` -> `Test Files 12 passed (12); Tests 91 passed (91)`. `workers/view/browser-test/allow.test.mjs` is a real cross-site flow: the app is `http://localhost:<port>` and the client page `http://127.0.0.1:<port>` (`workers/view/browser-test/stack.mjs:99-101`), so the Strict session cookie is really withheld and the hop really runs (the "signed in" case asserts `_hop=1` and still reaches the Allow page). Signed out through the GitHub stand-in, signed in, Allow -> code exchanged with PKCE -> `publish_artifact` at `/mcp` 200 -> one row on `/keys` -> page in "Your pages"; Deny -> `error=access_denied` + state, no code, row count unchanged; repeat Allow -> one row; https redirect address lands with a code; unknown client stays on our origin.
2. **Workerd tests: pass.** `npx vitest run --project workers` -> `Test Files 23 passed (23); Tests 729 passed (729)`. `workers/api/test/allow.test.ts` covers: no form token / wrong token / `Origin` speck.page, `null`, absent / wrong type / bad decision / no handle -> 403 and no grant (and the page is not spent); no session, another session's token, no binding cookie, replayed handle -> no grant; stored request granted even when the form names another client and `https://evil.example/cb`; suspended -> 403; 10 other agents -> 409, no `code=`; failing KV `list` -> 503; unknown client, unknown document, wrong https and loopback redirect, empty query -> 400, no `Location`, no cookie, signed in or out; resume cookie values `//evil.example/x`, `https://evil.example/`, `"><script>` stay under `/authorize?`, garbage -> `/pages`.
3. **Flag off: pass.** `allow.test.ts:410-430`: `/authorize` GET (three ways) and POST are 404 with no cookie; sign-in with a leftover `__Host-authorize` goes to `/pages`, sets no such cookie; a counting KV proxy records `[]`. `allow.test.ts:404-408` asserts the no-cookie "Signed in" page byte for byte, and I compared it with `finishSignIn` on `origin/main`: same markup, same two cookies; with no cookie `isOauthEnabled` is not even called (`app.ts:447`, short-circuit). Only one existing assertion changed (`oauth.test.ts`, the placeholder test: 200 "Not available yet" -> 400 error page, POST 404 -> 403, workers.dev still 404); `smoke.test.mjs` only gains lines. Nothing else in existing tests was touched (`git diff origin/main...HEAD --stat`).
4. **Checks: pass.** `npx tsc --noEmit -p .` exit 0; `scripts/deploy-guard` -> `deploy-guard: ok (2 wrangler config(s))`; `shellcheck scripts/*` exit 0; `npx vitest run --project view` -> 11 files, 397 tests passed; `--project smoke` -> 1 file, 85 tests passed; `PATH=/usr/bin:/bin:$PATH bash scripts/deploy-guard.test.sh` -> 540 passed, 0 failed; `scripts/work-check lint` -> 69 task(s) ok.
5. Not checked here (after merge, executive and founder).

## Adversarial checks

Read against `@cloudflare/workers-oauth-provider` 1.4.2 (`node_modules/.../dist/oauth-provider.js`), not the author's description.

- **Three gates on a grant.** `decide` (`app.ts:602-651`): `formOf` (exact `Origin` against `APP_ORIGIN`, form type, 2 KB) -> `readFormSession` (session + `csrf`, core, `capabilities.ts:1058`) -> `approveConsent(library, handle)`. The library's `openTransaction` (`oauth-provider.js:2479-2507`) requires the per-transaction binding cookie `__Host-grant-consent-<hash16>` whose SHA-256 is sealed in the KV record, and decrypts the record with a key derived from the handle. The request granted is `approved.request` from that sealed record; the form's other fields are never read. `userId` is `session.value.accountId`. An artifact page cannot drive the POST: the viewer's policy is `sandbox allow-scripts` + `form-action 'none'` + `connect-src {state}` (`workers/view/src/header-constants.ts`), and any request it could make carries `Origin: null`.
- **`readFormSession`** is additive: only `decide` calls it (`grep`); `readSession` and every other form are unchanged.
- **Redirect addresses.** `AuthorizationError.redirectTo` is only set through `withAuthorizationRedirect`, which `parseAuthRequest` calls only after `validateRedirectUri` (https, or http on a loopback host; `allowPrivateUseRedirectUris` is not set) and `isValidRedirectUri` (exact match, loopback port-flexible) against the client's document (`oauth-provider.js:5747-5770, 1256-1264, 5565-5576`). `describeConsent` throws no redirecting error. In `decide`, every `AuthorizationError` is our page (`app.ts:647`), never a redirect. Confirmed: only the validated address. But see suggestion 1.
- **Back-to-client page** (`app.ts:589-599`): `redirectTo` is the library's `URL.toString()` (so `"`, `<`, `>` are percent-encoded), checked `^https?://`, and `esc`aped in both the `content` attribute and the link. The meta-refresh URL begins with `h`, so the refresh parser's quote handling cannot cut it. `javascript:`/`data:` cannot reach it (library refuses those schemes, and the `https?` check).
- **Hop page** (`app.ts:520-526`): path is `request.url`'s, which is exactly `/authorize` (route match); query escaped; `_hop=1` is the loop guard (tested: the second request is answered, not hopped) and is deleted before `parseAuthRequest` (`app.ts:534-536`).
- **`__Host-authorize`**: `__Host-` + `Secure; Path=/`, no `Domain`, HttpOnly, Lax, 600 s; another host (speck.page included) cannot set it. Value must be base64url of 1-1,500 printable ASCII bytes; target is always the literal `/authorize?` + that, so no path or host can be chosen; it is re-parsed from the start. Cleared on a resumed sign-in. Absent -> unchanged flow (above).
- **Escaping / framing / one policy.** `whoAsks`, login, redirect host, csrf and handle all pass `esc`; test with `<script>`/`<img onerror>` names passes. `beginConsent` returns `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY` (`oauth-provider.js:2345-2357`); only `Set-Cookie` and `X-Frame-Options` are copied, so one CSP (ours, `frame-ancestors 'none'`); every test response asserts the exact single policy.
- **No grant on failure.** Suspended: the session is refused first (403) and `mayAllowAgent` returns `suspended` too; limit -> 409 page; `mayAllowAgent` catches store/KV errors -> 503; `beginConsent`/`approveConsent`/`completeAuthorization` throwing -> our page or the generic 500. `approveConsent` consumes the handle before the rule runs, so a refused Allow cannot be retried with the same page (correct).
- **`revokeExistingGrants: true`**: `findGrants` lists with prefix `grant:${userId}:` and re-checks the owner (`oauth-provider.js:5885-5899`), filtered to `clientId === clientId` and the same resource (`:5828`). Only this account's grants of this client. New grant is written before the old ones are revoked.
- **Logs.** New code logs nothing; the library's `console.warn` lines are made inert by `packages/core/src/log-guard.ts`; `onError: () => undefined`. PostHog receives only the flag key and `guest`.
- **Flag off**: `/authorize` is not in `isOauthPath` (`oauth.ts:150`), so it reaches `handleApp`, where both routes require `isOauthEnabled` -> 404.
- **Test-only entry**: `workers/view/test/fixtures/oauth-api-entry.mjs` is referenced only by the two browser tests; both wrangler configs have `"main": "src/index.ts"`; deploy-guard passes.
- **Timers**: `grep setTimeout|setInterval` in `workers/api/src`, `workers/view/src`, `packages/core/src` -> none (the library's own CIMD fetch timeout is not our code).

## Alignment

Serves INIT-003 / R-0011 §5 as contracted. AP-009: account and form token decided in the core (`readFormSession`, `mayAllowAgent`). AP-003: no new pattern; the page reuses `html`, `esc`, `formOf`, the cookie helper. AP-017: real browser flow plus workerd tests per threat-model line; smoke step 5 with a passing and two failing cases. Out-of-scope paths (`infra/`, `.github/`, viewer, governance files) untouched. README updated and accurate apart from suggestion 3.

## Blocking issues

None.

## Suggestions

1. **Pre-sign-in redirect is an open redirect in practice** (`app.ts:500-502`, used from `authorize` at `app.ts:546`). With client metadata documents anyone can be a "client" whose document lists any https address. `GET https://app.speck.page/authorize?client_id=https://evil.example/c.json&redirect_uri=https://evil.example/x&response_type=token&...` answers `302 Location: https://evil.example/x?error=...` with no sign-in and no click (behaviour shown by `allow.test.ts:315-320` with a loopback address). It meets the contract's wording (the library checked that exact address) and grants nothing, so it does not block; but RFC 9700 §4.11.2 asks an AS not to redirect on erroneous requests before authenticating the user, for exactly this case (a dynamically created client). One-line fix: in `authorizeFailure`, show our error page instead of redirecting (at least when there is no session). Real clients send valid requests, so nothing is lost.
2. The library deletes its last-good copy (`deleteLastGoodDocument`, `oauth-provider.js:1688, 1694`) when a client document answers 410 or a redirect, before sign-in and even with the fallback off. The README says "a delete of nothing", but on the Free plan a delete of a missing key still counts against the 1,000 deletes/day, and `approveConsent` and revoking need deletes. A stranger can therefore stop Allow/Revoke for the day (fails closed; keys, sessions, viewer unaffected). Already reachable through `/oauth/token` since T-0070; note it with correction 4's residual risk.
3. README "Off means off" still says "A stranger can cause no KV write before signing in" two sentences away from item 2; reconcile.
4. `cut(…, AGENT_NAME_MAX)` appends `...`, so `metadata.clientName` can be 103 characters, while T-0071's contract for it says at most 100 (`allow.test.ts:194` asserts <= 103). `/keys` cuts again, so nothing visible breaks.
5. A failed sign-in (`to("failed")`) leaves `__Host-authorize` in place for up to 10 minutes; a later successful sign-in in that window resumes to the Allow page. Harmless (re-checked, needs a click); could be cleared on failure too.

## Before the flag goes on

1. Decide on suggestion 1 (redirecting library errors before sign-in). Recommended: render our page instead; it is a one-line change in `authorizeFailure`.
2. Flag-off deploy green first, with the smoke's OAuth "OFF" line present; then turn the flag on and check the next deploy's smoke shows `smoke: ok: oauth: authorize with an unknown client: our error page, no redirect, no cookie`.
3. Confirm in the Cloudflare dashboard that `spectral-oauth-prod` KV usage is near zero before, and look at it again a day after the founder's first real Allow (writes and deletes), given correction 4 and suggestion 2.
4. During the founder's try: confirm the Allow page names `claude.ai` as the domain and the redirect host, and that Claude's in-app browser survives the hop and the `__Host-authorize` resume (never tested with real clients). If it loops or errors, turning the flag off is the rollback; keys are unaffected.
