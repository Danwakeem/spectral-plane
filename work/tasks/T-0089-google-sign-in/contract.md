---
id: T-0089
title: Sign in with Google behind a flag, and the email joining rule left off (R-0012 task 2)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
A second way to sign in. Founder decisions FDN-051 (D1 to D4 as recommended) and R-0012 §7 task 2: Google behind the flag `sign-in-google`; the rule that joins a new identity to the account with the same verified address behind `sign-in-email-join`, which stays off. Task 1 (T-0080) is live: the provider interface, the `identities` table and the keyed email hash; the founder set `EMAIL_MATCH_KEY` and signed in again on 2026-12-15.

Read `docs/research/R-0012-more-ways-to-sign-in.md`: Amendment 1 (A1 to A6), §2 "Google" and "Checking an ID token without a library", §3, §5, §6, §7 task 2, and §9. Read `work/tasks/T-0080-sign-in-interface/result.md` and `verification.md` (its suggestions for this task). Start from `workers/api/src/providers.ts`, `github.ts`, `app.ts` (`startSignIn`, `finishSignIn`, `home`), `signIn` in `packages/core/src/capabilities.ts`, the store's identity statements, `flags.ts`, and the sign-in step of `scripts/smoke`.

## Scope
- **The Google module** as a `SignInProvider`: the authorization redirect with our client ID, the scopes `openid email profile`, `state` and a `nonce`; the code exchange with `GOOGLE_CLIENT_SECRET`; the ID token checked without a library as R-0012 §2 says (signature against Google's published keys, `iss`, `aud`, `exp`, `nonce`), and the claims `sub`, `name`, `email`, `email_verified` handed to the core. Client ID in config, the secret only as a Worker secret; with either missing the route answers as a provider that is not set up (say how) and nothing else breaks.
- **The flag `sign-in-google` hides the button, not the route** (R-0012 §7), so the smoke step passes while it is off. Fail closed. This task creates no flag.
- **The joining rule in the core (AP-009), rules 2 to 4 of A2, behind `sign-in-email-join`, off:** exactly the conditions R-0012 writes, each with its test (see the criteria). With the flag off a new Google identity always makes its own new account.
- **The button** per R-0012 §6 on the signed-out home page and wherever GitHub's is (the Allow flow's sign-in). Another task (T-0086) is restyling every page of `app.ts` in parallel: add the button with the same element and class the GitHub one uses and no styling of your own beyond what Google's branding rules in §6 require; keep your edits to `app.ts` small and local so the two changes can be combined.
- **"Signed in as"** keeps showing the account's name as today (T-0080's suggestion 4 stays open; note in the result what R-0012 A5 would have it show).
- **Tests through a stand-in Google and GitHub** (workerd, and one browser test of the whole sign-in), no call to the real Google.
- **Smoke:** `GET /auth/google` redirects to `accounts.google.com` with our client ID and sets the state cookie; when the client ID is not configured the step prints "not checked" and passes, so the deploy cannot fail before the founder's console steps.
- **Docs:** `workers/api/README.md`; `infra/MANUAL.md` with the founder's Google console steps 1 to 5 of R-0012 §2 (redirect address, scopes, where the client ID goes, the one command or dashboard step for `GOOGLE_CLIENT_SECRET`, type Secret), the two flags, and "if the console asks for a billing account or a card, stop" (AP-025).
- Out: Apple, X, the Account page (link, remove, absorb), the privacy page, turning any flag on, changing GitHub sign-in's behaviour, the `identities` schema unless R-0012 task 2 needs a column (then migration `0012_…`, add-only; `0011` is reserved for a parallel task), `.github/`, governance files, any `.tf` file. Do not touch `workers/api/src/images.ts` or the image capabilities (T-0088 is changing them in parallel). Never create a cloud resource, a Google project or a flag; never deploy (AP-025). Never ask for or handle the secret's value.

## Threat model
- **Account takeover is the boundary.** A Google sign-in reaches an existing account only by an identity row with that Google `sub`, or by the joining rule when its flag is on and every condition of A2 holds (verified Gmail address, exactly one matching account, not the house account, matching not switched off, no Google identity already, not suspended). A forged, expired or wrong-audience token, a wrong `nonce`, a stale or missing `state`, or a token signed by a key Google does not publish signs nobody in.
- The house account can never be joined by email; a suspended account's match is refused and makes no account.
- No address is stored or logged, only the keyed hash; no token, code or secret reaches a log, a page or an error.
- The sign-in callback's protections are GitHub's: the `__Host-` state cookie, exact comparison, one use; an open redirect is not possible through `state` or any parameter.
- Fetching Google's keys cannot be turned against us: a fixed address, a bounded response, cached no longer than Google's headers allow or not at all (say which), and a failure to fetch refuses sign-in without breaking GitHub's.

## Acceptance criteria
1. Through a stand-in Google: a first Google sign-in makes an account and a session; signing in again reaches the same account; with `sign-in-google` off the button is absent and the route still redirects.
2. One test for each line of R-0012 §7 task 2's acceptance: with `sign-in-email-join` on, a new Google identity with a verified Gmail address joins the one account whose GitHub hash matches; it does not join when the address is not Gmail, `email_verified` is false, two accounts match, the account is the house account, the account switched matching off, the account already has a Google identity, or the flag is off; a suspended match is refused and makes no account; an existing identity whose address changed stays in its account and matches under the new address only; addresses differing in case match, in dots or plus-tags do not; a wrong `nonce`, `aud` or `iss` and a stale `state` are refused.
3. GitHub sign-in, sessions, keys, pages and the Allow flow behave exactly as before; existing tests pass with no assertion weakened.
4. The smoke step passes with Google configured and prints "not checked" without; one passing and one failing case in the smoke's tests.
5. `npx tsc --noEmit -p .`, the workers and smoke projects, `npm run test:browser`, `scripts/deploy-guard`, `shellcheck scripts/*` and `scripts/work-check lint` pass; `infra/MANUAL.md` has the founder's steps. After merge (the founder): the console steps, the secret, the flag on, and a sign-in with Google.

## Budget / stopping condition
About 220 tool steps. Stop and report rather than widen: if the ID token cannot be checked with Web Crypto alone, if R-0012's rule is ambiguous on a case a test needs, or if the build would need a real Google project.
Review rounds: 1
