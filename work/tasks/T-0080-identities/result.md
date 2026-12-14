---
task: T-0080
author: worker
---

## Summary
Sign-in no longer knows GitHub by name underneath. An account has identities (`provider`, `subject`); GitHub is the first module behind one provider interface; each GitHub sign-in stores a keyed hash of the verified primary address and nothing readable.

- `workers/api/migrations/0010_identities.sql`: table `identities` (A2's columns, index on `email_hash`), `accounts.email_join_off`, and a back-fill of one GitHub identity per account with a `github_id`. Add-only.
- `packages/core`: `signInWithGithub` is now `signIn({ provider, subject, name, email })`, the only place that validates and the only place that decides which account a sign-in opens (by `provider` and `subject` alone). `Session` is `{ accountId, name, house, csrf }`; `findSession` and the house check read `identities`. The core makes the HMAC (`SignInContext.emailMatchKey`) and applies the address rules (254 characters, exactly one `@`, printable ASCII only, only `A` to `Z` lower-cased).
- `workers/api/src/providers.ts` (new): the `SignInProvider` interface and the table; `github.ts` is the first module (`scope=user:email`, `GET /user/emails` with the same bounded, no-redirect, type-checked `ask`). `app.ts` makes `GET /auth/<id>` and `/auth/<id>/callback` from the table.
- `store.signIn` is one D1 batch (see the gap below). `accounts.github_id` and `github_login` are still written for GitHub, so a rollback works.
- Docs: `workers/api/README.md` (new "Identities and the verified address", env table, sign-in tables).

## Acceptance criteria
1. **Old accounts, no second account; nothing weakened.** `sign-in.test.ts` "an account the old code made before the new code was deployed": a `github_id` row with a key and no identity signs in, the same account and key remain, one identity is made for that account, the next sign-in finds it by identity. Existing tests changed only in their set-up (`signInWithGithub` calls became `signIn`, the test cleanup also deletes `identities`, the expected scope list and request count, the hand-made hostile-name row also gets an identity, the migration list in `rollback.test.ts`). No assertion was removed or loosened. The accounts the old code makes through `UPDATE accounts SET github_id` in `my-pages.test.ts` now also go through the back-fill.
2. **Hash, no address, overwrite, clear.** "stores only the keyed hash...": the hash equals an independent HMAC of the lower-cased address; a changed address overwrites it; an unverified or missing one clears it; no address in `identities`, `accounts` or `sessions`. "puts no address and no hash in any log line, any page or PostHog". Browser test: the hash in the real local D1, and the address, its lower-case form, `example.com` and the key absent from both Workers' logs.
3. **Degrading.** Tests: unverified, not primary, no entries, non-ASCII, look-alike letters, over-long, two `@`, no `@`, two primaries, wrong field types, a string for a boolean, not a list; 404 (no scope), 403, 500, over 64 KB, a redirect, a thrown error; `EMAIL_MATCH_KEY` unset and empty. Each still signs in (200, session cookie) with no hash.
4. **Identity row deleted by hand, `github_id` left.** The design: at a GitHub sign-in the row is made again for the account that has that `github_id`, and for no other (`INSERT OR IGNORE ... SELECT ... FROM accounts WHERE github_id = ?`), so the person gets their own account back and no second one. Before that sign-in their old session finds no identity and is not signed in. Tests: "with an identity row deleted by hand..." and "never opens an account through its github_id when its identity belongs to another account's pair".
5. **After merge** (executive and founder): the migration is add-only and the new code works with no secret, so the deploy and smoke pass before the secret exists. The smoke step now requires `scope=user%3Aemail` exactly. The founder then sets `EMAIL_MATCH_KEY` (command below), signs out, signs in, accepts the new consent page and sees their pages as the house account.

## How to verify
```
npm ci
npx tsc --noEmit -p .
npx vitest run --project workers      # Tests 764 passed (764)
npx vitest run --project smoke        # Tests 90 passed (90)
npm run test:browser                  # Tests 109 passed (109) on the second run; the first had one stack fail to start on a port clash
scripts/deploy-guard                  # deploy-guard: ok (2 wrangler config(s))
```
Set the secret: `openssl rand -hex 32 | npx wrangler secret put EMAIL_MATCH_KEY --name spectral-api`.

## Limitations and follow-ups
- **Back-fill gap, how it is closed:** at sign-in, in the same batch (see criterion 4). It is a copy for the account that already has that `github_id`, not a lookup by it; a session of an account with no identity is not valid. A later migration is not used, because migrations run before the deploy and could not cover the window between migration and deploy.
- The browser run showed one flaky stack start (`Address already in use` in `log-guard.test.mjs`, a port race in `stack.mjs`, not touched by this change); the file passed alone with `sign-in.test.mjs`.  A second full run passed (109 of 109).
- `infra/MANUAL.md` lists secrets, but I may not edit `infra/**`; the command is in the README and above. Needs a small change by the executive (see Proposals).
- A session's name is the display name of the account's oldest identity. With one identity this is the GitHub login as before.
- The `PROVIDERS` list in the core holds only `github`; task 2 adds its id there.
- Nothing is verified against the real GitHub or the deployed system; that is criterion 5.

## What task 2 (Google) needs to know
- Provider interface (`workers/api/src/providers.ts`): `{ id, label, ready(env), authorizeUrl(env, { state }), person(env, { code }) }`; `person` returns `{ subject, name, email?: { address, hosted } } | "refused" | "unreachable"`. `id` is typed `"github"` only: widen it, add the module to `providers`, and the routes `GET /auth/google` and `/auth/google/callback` exist. The callback's `redirect_uri` is the module's to write.
- The interface does not yet carry `nonce`, the PKCE `challenge` or `verifier` (R-0012 §3 asks for them): `startSignIn` and `finishSignIn` in `app.ts` pass only `state`, so task 2 must widen `authorizeUrl` and `person` and derive them from the one state cookie by hashing, as §3 says. The name shown after "Signed in" and the "did not answer" text in `SIGN_IN_NOTES` still say GitHub (`label` is unused so far).
- Core: add the id to `PROVIDERS` in `capabilities.ts`; the GitHub-only checks (`subject` a positive whole number, `name` a user name) are keyed on `provider === "github"`. The core sets `email_hosted` from `email.hosted` as given by the module; for Google, set it only for a `@gmail.com` address with `email_verified` true. `emailHash` and the address rules (`normalizedAddress`) are in the core and are shared.
- Store: `signIn` makes the account only when (`provider`, `subject`) is unknown, always overwrites `display_name`, `email_hash`, `email_hosted`, and fills `added_how` with its default `first`. Joining by hash (A2 rule 3, `added_how = 'email'`) is not built; it belongs in `store.signIn` or a new store method called by the core's `signIn`, and must not use `accounts.github_id`.
- The back-fill statement in `store.signIn` applies only to `provider = 'github'`.

## Proposals
- Executive: add `EMAIL_MATCH_KEY` and its one command to `infra/MANUAL.md` next to `GITHUB_CLIENT_SECRET` (outside my scope).
- None else.
