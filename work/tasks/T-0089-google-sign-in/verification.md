---
task: T-0089
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: a2e40d3e96c3ae3bd5bceb3e09d25f8ad4f16dd8
verdict: pass-with-notes
---

## Round 1 (ce7be41, verdict fail), in short

One blocking finding: the callback checked every provider's code with GitHub's pattern `^[A-Za-z0-9_.~-]{1,256}$` (`app.ts:434`, `github.ts:147`), so a real Google code (`4/0A…`, sent as `4%2F0A…`) was refused before the token exchange, and no real Google sign-in could complete. The stand-ins used codes with no slash, so the tests stayed green. Everything else held: signature/`alg`/`iss`/`aud`/`exp`/`nonce` attacks were refused, the join could not fire with the flag off, the house account was never joined, and nothing leaked. Suggestions: button wording and width per R-0012 §6, the outdated "no email" note, the write-time re-check missing "exactly one" and "hosted", the smoke checking only the client id's shape, the "G" drawn from memory, and `deploy-guard` not refusing the test-only `GOOGLE_*_URL` vars.

## Round 2: what changed (447b275, merge a2e40d3)

- `SignInProvider.isCode`: GitHub keeps `looksLikeCode` (unchanged); Google uses `^[A-Za-z0-9_.~/-]{1,512}$` (`google.ts:43`); `app.ts` `finishSignIn` calls `provider.isCode(code)`.
- Stand-in codes are real-shaped (`4/0AeanS0…`) in the workerd test helper and in the browser test's stand-in Google.
- New tests: "the code Google sends" (traded when real-shaped, refused before the token address when malformed, a slash still refuses GitHub's code) and the store's write-time re-check.
- The store's join statement now also requires `COUNT(DISTINCT account_id) = 1` for the hash and (new identity hosted OR a hosted identity with that hash in the account).
- Buttons in a `div.list` (equal width), the Allow page reads "Sign in to let it publish as you.", and the home note no longer says "no email".
- `GOOGLE_CLIENT_ID` = `700115855936-cedsugj9vj1he1f2b8aojoigchbvcct7.apps.googleusercontent.com` in the production `vars` of `workers/api/wrangler.jsonc`; `scripts/smoke` holds the same id as `app_google_client_id` and requires it exactly (dots escaped); a new failing case is "another Google client id". `workers/view/test/workers.mjs` now uses the configured id.
- Merge of origin/main 3980515: `log-guard.ts` keeps main's `spectral-image-fetch` and adds `sign-in-google`, `sign-in-email-join` in both the `FlagKey` type and the closed check (`git diff 3980515 HEAD -- packages/core/src/log-guard.ts` shows only those two additions). Merge base is origin/main 3980515.

## Criteria

1. **First Google sign-in makes an account and a session; again the same account; flag off: no button, route redirects.** Pass. The round-1 blocker is fixed in the way real use exercises it: my round-1 attack R1, now inverted, starts `/auth/google` (real state cookie and derived nonce), calls the callback with `code=4%2F0AeanS0aBcDe…AB` and the state, and the stand-in token endpoint is called once with the decoded `4/0A…` code; the ID token is signed by the published key with that nonce; the account and session are made. The author's own test and the browser test (stand-in Google over HTTP, `4/0AeanS0-browser-N_…` codes) do the same.
2. **One test per line of R-0012 §7 task 2.** Pass (unchanged since round 1, still green).
3. **GitHub sign-in, sessions, keys, pages, Allow flow unchanged.** Pass. GitHub's code check is the same function; a `4/…` code still refuses GitHub's callback (test). The home and Allow markup moved the GitHub button into `div.list` and changed wording; every existing workerd, smoke and browser test passes, and none was weakened (`git diff origin/main...HEAD` on existing test files shows only additions and the smoke's expected-line rename for the new Google step).
4. **Smoke.** Pass. Unconfigured (no secret): prints `NOT SET UP, not checked` and passes. Configured: requires the redirect to Google with exactly our client id, our callback, the three scopes, a 64-hex state and nonce, and the one `__Host-oauth-state` cookie; eight failing cases.
5. **Checks and MANUAL.** Pass (see "What I ran").

## Adversarial checks (round 2)

Re-ran my round-1 attack file (`$TMPDIR/spectral-plane/T-0089/zz-review-t0089-v3.test.ts`, in place, then deleted) at a2e40d3: R1 (real `4/` code) now signs in with one token exchange; R2 to R8 still pass (`aud` array or another client, missing/string/past `exp`, wrong `iss`, no `nonce`, `alg` none/HS256/`rs256`, oversized token, unpublished key, RS512-marked key all refused; flag off never joins; house account never joined; no secret, code or token in responses).

Reading the new code:
- Google's `isCode` allows `/`, which reaches only the token exchange as a form field (URL-encoded by `URLSearchParams`); it is never put in a page, a redirect or a log. The 512 bound keeps it small. No open redirect: redirects remain `/?signin=<fixed word>`.
- The store's join statement: with `joinAccountId` null (flag off or PostHog down) it still binds `a.id = NULL` and inserts nothing; the added conditions only narrow it.
- `GOOGLE_CLIENT_ID` is a public value (it appears in every redirect to Google); no secret, and no `GOOGLE_*_URL` stand-in, was added to `wrangler.jsonc`. `scripts/deploy-guard` passes.

Boundaries: publish keys (account takeover through Google needs the account's own `(google, sub)`, or the join with its flag on, which stays off), take-down and what the public viewer serves (no change in `workers/view/src`) all hold.

## Alignment

As in round 1: R-0012 §7 task 2, AP-009 (core decides), AP-025 (no flag, project or deploy). Adding the client id to `wrangler.jsonc` was the planned follow-up and is a public value. Once deployed with the founder's secret in place, `/auth/google` works in production with the button hidden, as R-0012 §7 intends; the smoke then checks it for real.

## Blocking issues

None.

## Suggestions

1. **The "G"** is still the hand-drawn four-path logo. It looks right in both new screenshots; replace it with Google's downloaded asset before `sign-in-google` goes on.
2. **Wording:** GitHub's button still says "Sign in with GitHub" next to "Continue with Google"; R-0012 §6 asks for one wording. Cosmetic.
3. `deploy-guard` still does not refuse the test-only `GOOGLE_AUTHORIZE_URL`/`GOOGLE_TOKEN_URL`/`GOOGLE_KEYS_URL` (nor GitHub's) in `wrangler.jsonc`.
4. If the founder ever replaces the Google client (a new id), `wrangler.jsonc` and `scripts/smoke` must change in the same pull request, or the deploy's smoke rolls back; worth one line in `infra/MANUAL.md`.
5. PKCE not used (confidential client; acceptable now).
6. `log-guard.ts` still lacks `spectral-wait` in its closed check (pre-existing on main, not this task).

## Before the flag goes on

1. After this merges and deploys, the smoke must print `smoke: ok: app sign-in with Google: Google with our client id…` (not `NOT SET UP`); if it says `NOT SET UP`, the secret `GOOGLE_CLIENT_SECRET` is not on `spectral-api`.
2. Founder: the console client's redirect URI is exactly `https://app.speck.page/auth/google/callback`; Audience published ("In production"); no billing account.
3. Replace the "G" with Google's own asset (suggestion 1).
4. Executive creates `sign-in-google` and `sign-in-email-join` with `scripts/agent-flags`; turns on only `sign-in-google`; the founder signs in with Google in a private window and lands in a new account (linking is task 4). `sign-in-email-join` stays off until task 4's notice, Account page and removal exist.

## What I ran (at a2e40d3)

```
npx tsc --noEmit -p .                              # exit 0
npx vitest run --project workers                   # Test Files 28 passed (28); Tests 1046 passed (1046)
npx vitest run --project smoke                     # Test Files 1 passed (1); Tests 122 passed (122)
npx vitest run --config vitest.browser.config.ts   # Test Files 17 passed (17); Tests 134 passed (134)
scripts/deploy-guard                               # deploy-guard: ok (2 wrangler config(s))
shellcheck scripts/*                               # exit 0
scripts/work-check lint                            # work-check: 86 task(s) ok
round-1 attack file, R1 inverted (8 tests)         # 8 passed
```

Not verified: anything against the real Google or production (by rule); the "G" against Google's file; dark mode.
