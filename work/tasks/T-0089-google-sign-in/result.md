---
task: T-0089
author: worker
---

## Summary
Sign in with Google is a second `SignInProvider`, behind the flag `sign-in-google` (button only; the route always answers). The rule that joins a new identity to the account with the same verified Gmail address is in the core's `signIn`, behind `sign-in-email-join`, off. No migration: `0010` already has every column needed. No flag, Google project or secret was created.

- `workers/api/src/google.ts` (new): authorize URL (`client_id`, fixed callback, `response_type=code`, `scope=openid email profile`, `state`, `nonce`), code exchange with `GOOGLE_CLIENT_SECRET`, ID token check with Web Crypto only.
- `workers/api/src/providers.ts`: the interface now carries `nonce` (`authorizeUrl` and `person`); `app.ts` derives it as `sha256("nonce:" + state)`, so it is bound to the one `__Host-` state cookie. GitHub ignores it.
- `packages/core/src/capabilities.ts`, `store.ts`, `workers/api/src/store.ts`: `google` is a provider; `signIn` decides the join (`joinCandidates` reads, `signIn` writes). The write is conditional in the same D1 batch (see "Joining").
- `flags.ts`: `isGuestFlagEnabled` (the OAuth flag's 30 s guest cache, generalized; `isOauthEnabled` now calls it, same behaviour). `log-guard.ts` knows the two new flag names.
- `app.ts` (small, local): `googleButton(env)` on the home page and the Allow page's sign-in, same `<a class="button">` as GitHub's; a note for Google being unreachable.
- `scripts/smoke`: a Google step. Docs: `workers/api/README.md`, `infra/MANUAL.md` ("Sign in with Google").

## Facts about Google: what I read and what I took from R-0012
Read on 2026-12-15 (fetched pages treated as data):
- Google's discovery document: issuer `https://accounts.google.com`, authorization `https://accounts.google.com/o/oauth2/v2/auth`, token `https://oauth2.googleapis.com/token`, keys `https://www.googleapis.com/oauth2/v3/certs`, `RS256` only.
- Google's "OpenID Connect" page: check the signature against the published keys and cache them by the response's HTTP cache directives; `iss` is `https://accounts.google.com` or `accounts.google.com`; `aud` is our client ID; `exp`; `nonce`; use `sub`; `email_verified`.
- Google's branding guidelines: wording "Sign in with Google", "Sign up with Google" or "Continue with Google"; the standard-color "G" unaltered; light/dark/neutral colors, Google Sans, 12/10/12 px padding "Follow Google Material design guidelines". It does not say whether the logo SVG may be inlined.
From R-0012, not re-read: that `@gmail.com` with `email_verified` is authoritative and other addresses are not; the console steps and menu names ("inferred from memory" in R-0012; I did not read the console); "Testing" caps at 100 people; brand verification; `Cache-Control` on the keys (I use whatever header arrives and keep nothing without a max-age). The "G" paths are the well-known four-path Google logo written from memory, not copied from a Google file: **check it against the downloaded logo** (see Proposals).

## The ID token, and Google's keys
Not relying on "taken from the token endpoint" (R-0012 §9's point for the reviewer): the signature is checked anyway, as the contract says. Order: size at most 16 KB; three parts; header `alg` exactly `RS256` (`none`, `HS256` refused) and a string `kid`; signature (RSASSA-PKCS1-v1_5, SHA-256) with the key of that `kid`; then `iss`, `aud` (a string equal to the client ID; a list is refused), `exp`, `nonce`; `sub` text of 1 to 255 printable ASCII characters. `email` is handed on only when `email_verified` is the boolean `true`; `hosted` only for an address ending `@gmail.com` with one `@`.
Keys: fixed address, no redirect, 64 KB bound, 8 s timeout, RSA keys only. Cached in isolate memory **only as long as `Cache-Control: max-age` less `Age` allows (at most a day)**; no max-age, `no-store`, `no-cache` or `private`: not cached. An unknown `kid` causes one fresh fetch (a rotation); still unknown: refused. Keys unreachable: the sign-in answers `/?signin=unreachable-google` and GitHub is unaffected.

## Configuration and what happens when it is missing
`GOOGLE_CLIENT_ID` (a var, to be added to `workers/api/wrangler.jsonc` by the founder's pull request; I did not add one because none exists) and the Worker secret `GOOGLE_CLIENT_SECRET`. With either missing (or `APP_ORIGIN`) `/auth/google` and its callback answer GitHub's "Sign-in is not set up" page, `503`; there is no button; the smoke prints "smoke: sign-in with Google: NOT SET UP, not checked" and passes. Tests-only stand-ins: `GOOGLE_AUTHORIZE_URL`, `GOOGLE_TOKEN_URL`, `GOOGLE_KEYS_URL`.

## Joining (R-0012 A2 rules 2 to 4)
The core decides; the adapter reads `sign-in-email-join` only when the sign-in carries an address and passes `emailJoin`. A new identity joins only if: flag on; verified address (keyed hash, lower-cased whole string); exactly one account has that hash; the new or the matching identity is `hosted`; the account has no identity of this provider; not the house account; matching not switched off. The store re-checks all of these (and that the account still has that hash) inside the one batch that writes, so a race cannot join an account that stopped qualifying; if it fails, the identity makes its own account. A suspended match is joined and refused (no session, no new account), as A2 says.

## Acceptance criteria
1. First Google sign-in makes an account and session, again the same account; flag off: no button, route still redirects. Tests: "makes an account and a session...", "shows the button only while sign-in-google is on...", "fails closed", "sends the browser to Google...". Browser test `google-sign-in.test.mjs`.
2. One test per line (all in `workers/api/test/google-sign-in.test.ts`, group "joining a new Google identity..."):

| Condition | Test |
| --- | --- |
| joins the one account whose GitHub hash matches | "joins the one account whose GitHub hash matches, with a verified Gmail address..." |
| not Gmail | "does not join when the address is not Gmail" |
| `email_verified` false (also `"true"`, `1`, absent) | "does not join when email_verified is false, in any form but the boolean true" |
| two accounts match | "does not join when two accounts match" |
| house account | "does not join the house account" |
| matching switched off | "does not join an account whose owner switched matching off" |
| already has a Google identity | "does not join an account that already has a Google identity" |
| flag off | "does not join while sign-in-email-join is off..." and "...while PostHog does not answer" |
| suspended match refused, no account | "refuses a suspended match and makes no account" |
| address changed: stays, matches under the new address only | "leaves an existing identity in its account when its address changes..." and "never moves an identity that exists..." |
| case matches; dots, plus-tags (and googlemail.com) do not | "matches addresses that differ in letter case", "does not match addresses that differ in dots, in a plus-tag, or in googlemail.com" |
| wrong nonce, `aud`, `iss` | the "what signs nobody in" group (one test each, plus expired, wrong signature, unknown key id, `alg` none or HS256, a changed body, a token for another browser's nonce) |
| stale or missing state | "refuses a stale, missing or foreign state, and a state used twice..." |

Also: no address is stored ("keeps no address"); the secret, code and token appear in no page, cookie or location.
3. Nothing weakened: the existing 799 workerd tests pass unchanged; the browser tests of GitHub, Allow and the rest pass.
4. Smoke: passing run prints "smoke: ok: app sign-in with Google: ..."; one passing (also "NOT SET UP") and six failing cases (not Google's client ID shape, another scope, another callback, another host, no nonce, a weaker state cookie). The client ID is not hardcoded in the smoke (it does not exist yet): the smoke checks its Google shape and our callback.
5. See below.

## How to verify (output lines)
```
npx tsc --noEmit -p .                  # no output
npx vitest run --project workers       # Test Files 26 passed (26); Tests 846 passed (846)
npx vitest run --project smoke         # Tests 114 passed (114)
npm run test:browser                   # Test Files 15 passed (15); Tests 129 passed (129)
scripts/deploy-guard                   # deploy-guard: ok (2 wrangler config(s))
shellcheck scripts/*                   # no output
scripts/work-check lint                # work-check: 83 task(s) ok
```
(Run after the last source change except for the type-only edit of the test helper, after which `tsc` and the Google test file were re-run: 47 passed.)

## What the founder does (after the merge, in this order)
1. Google Cloud console: create a project (for example `speck-page`) with no billing account. **If it asks for a billing account or card, stop.**
2. Auth Platform, Branding: app name `speck.page`, support address, authorized domain `speck.page`; Audience External.
3. Data access: only `openid`, `email`, `profile`.
4. Clients: an OAuth client of type Web application, redirect URI exactly `https://app.speck.page/auth/google/callback`. Note the client ID and secret.
5. Give the client ID (public) to the executive to add as `GOOGLE_CLIENT_ID` in `workers/api/wrangler.jsonc` by pull request; set the secret yourself: dashboard, `spectral-api`, Settings, Variables and Secrets, `GOOGLE_CLIENT_SECRET`, type Secret (or `npx wrangler secret put GOOGLE_CLIENT_SECRET --name spectral-api`). Never paste it into chat.
6. Audience: Publish app (status "In production").
7. Executive creates the PostHog flags and turns on `sign-in-google` (`scripts/agent-flags`). Leave `sign-in-email-join` off.
8. In a private window open `https://app.speck.page` and sign in with Google.
The same steps are in `infra/MANUAL.md`.

## Limitations and follow-ups
- Not run: anything against the real Google, PostHog or production. The "G" logo and the button's look against Google's rules are unchecked by eye; a browser test shows only that the link works.
- The Allow page's Google button (same `googleButton` helper as the home page) has no test of its own.
- The button is a plain link with the "G" and no colors beyond what the shared `.button` class has, so Google's light/dark/neutral colors, font and padding are not applied (T-0086 restyles the pages; whoever combines them should check the button against Google's colors then).
- "Signed in as" shows the account's oldest identity's name, as before (so a joined account keeps its first name, which is what R-0012 A5's table says). A5 would show "the name of the first way they signed in"; showing the identity used for this sign-in is not built.
- PKCE is not used for Google (R-0012 §3 lists it); the code is traded with our secret.
- `log-guard.ts`'s flag list still lacks `spectral-wait` (not mine; a failure of that flag logs nothing).
- `workers/view/test/workers.mjs` and `workers/view/browser-test/stack.mjs` (shared test harness) gained a `google` option.
- Joining has no notice, Account page or removal yet (task 4): the flag must stay off until they exist.

## Proposals
- Executive: add `GOOGLE_CLIENT_ID` to `wrangler.jsonc` once the founder has it, and create the two flags with `scripts/agent-flags`.
- Reviewer or founder: compare the inline "G" with Google's downloaded logo before the flag goes on.

## After merging main
Merged origin/main (c5cf862, T-0086) with no textual conflicts; `app.ts` merged cleanly and main's `stack.mjs` (55 s `ready()`) is untouched. Per `workers/api/DESIGN.md` ("Which button": the solid default is the one thing the page is for), GitHub stays the solid default and the Google button is `a.button outline` (a second choice), with the inline "G" SVG (no `style=`, `<style>` or script; `app-design.test.ts` passes). The test expectation in `google-sign-in.test.ts` changed to the new class. Screenshots (light, 1280 and 390 wide, 2x, flag on): `screenshots/home-both-buttons-light-desktop.png` and `-phone.png`; both buttons are stacked, equal height, readable. Results: workers 27 files, 847 passed; smoke 114 passed; browser 16 files, 133 passed; tsc, deploy-guard, shellcheck, work-check clean.

## After review, round 1
- **Blocking (real Google codes start `4/`).** Each provider now owns its code check (`SignInProvider.isCode`, called in `finishSignIn` before anything is asked of the provider). GitHub's pattern is unchanged. Google's is `^[A-Za-z0-9_.~/-]{1,512}$`. What I read of Google's web-server OAuth page: it documents no alphabet or length; its example is `4/P7q7W91a-oMsCeLvIaQm6bTrgtp7` and a wrong format is `invalid_grant` (I read the first 100,000 of 114,087 characters). Both stand-ins (workerd and browser) now issue `4/0A...`-shaped codes, sent as `4%2F0A...`. New tests: a real-shaped code is traded and the token address gets the decoded code; malformed codes (empty, space, 513 characters, `<`, `%`, `\`, `;`) are refused with no token request; a slash still refuses GitHub's code.
- **Wording and width.** R-0012 §6 says "Continue with GitHub". Kept GitHub's wording ("Sign in with GitHub": the smoke reads it on production) and made the two buttons equally wide by putting them in the existing `.list` (no new CSS). Google stays `button outline`. The Allow page's sentence is now "Sign in to let it publish as you." (§6); no test asserted the old one. The note under the buttons no longer says "no email": it says we keep only a keyed hash of a vouched-for address.
- **Race re-check.** The placing statement now also re-checks "exactly one account has that hash" and "a hosted identity is involved" (the new one's, or the matching account's). Test: "the store re-checks the joining conditions when it writes". The README lists exactly what is re-checked.
- **deploy-guard.** Not changed: it refuses neither `GITHUB_*_URL` nor `GOOGLE_*_URL` today, so I left both (the test-only vars are not in `wrangler.jsonc`).
- **Client ID.** `GOOGLE_CLIENT_ID` (public) is in the production `vars`; the secret is not in the repository. `scripts/smoke` now holds the exact id (like GitHub's) instead of its shape; the smoke fixtures read it from `wrangler.jsonc`; a new failing case covers another client id. Production smoke, after deploy: `GET https://app.speck.page/auth/google` with no key; if it answers 503 "Sign-in is not set up" it prints NOT SET UP and passes; otherwise it needs 302 to `https://accounts.google.com/o/oauth2/v2/auth?client_id=<that id>&redirect_uri=https://app.speck.page/auth/google/callback&response_type=code&scope=openid+email+profile&state=<64 hex>&nonce=<64 hex>` and exactly one cookie `__Host-oauth-state=<state>; Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Lax`, then prints `smoke: ok: app sign-in with Google: ...`. It never reaches the callback.
- Results: tsc clean; workers 27 files, 851 passed; smoke 115 passed; browser 16 files, 133 passed; deploy-guard ok; `deploy-guard.test.sh` 540 passed, 0 failed; shellcheck clean; work-check 84 ok. Screenshots retaken.

- Merged main (3980515 T-0088, 9062f6b T-0087): one conflict, `packages/core/src/log-guard.ts` (the closed flag set), resolved by keeping `spectral-image-fetch` and both sign-in flags; all suites pass again (workers 1046, smoke 122, browser 134, deploy-guard.test 542).
