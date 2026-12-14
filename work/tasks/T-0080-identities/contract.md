---
id: T-0080
title: One provider interface and the identities table; GitHub sign-in reads the verified email (R-0012 task 1)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
Sign-in stops being GitHub-only underneath: an account has one or more identities (a provider and that provider's unchanging identifier), GitHub becomes the first provider behind one interface, and each GitHub sign-in stores a keyed hash of the person's verified primary address. Nothing a person sees changes except GitHub's consent page. This is R-0012 §7 "Task 1", the base for Google (task 2).

Founder decisions, 2026-12-14 (R-0012 A8): **D1: A** (automatic combining only when one side is Google with a Gmail address), **D2: X out**, **D3: Apple is the paid program**, **D4: yes**, ask for email and keep only a keyed hash.

Read `docs/research/R-0012-more-ways-to-sign-in.md` §3, A2 (the table, "Comparing", "Stored", "Refreshed", "Schema"), A5's first bullet and §7 task 1; `work/tasks/T-0075-sign-in-providers/verification.md` corrections 1 and 3; `work/tasks/T-0079-sign-in-email/verification.md` correction 5. Where the report and a review disagree, the review is right.

Start from `workers/api/src/github.ts`, `workers/api/src/app.ts` (`startSignIn`, `finishSignIn`), `signInWithGithub` in `packages/core/src/capabilities.ts`, `signIn` and `findSession` in `workers/api/src/store.ts`, `workers/api/migrations/0008_sign_in.sql`, and the fake GitHub of the browser tests.

## Scope
- **Migration** (add-only, the next free number): the `identities` table of §3 with A2's columns (`email_hash`, `email_hosted`, `added_how`, an index on `email_hash`) and `accounts.email_join_off`; back-fill one GitHub identity for every account that has a `github_id`.
- **Provider interface** (§3): GitHub is the first module behind it; no GitHub-only name is left in the app's sign-in routes or in the core's sign-in capability (AP-003: one pattern, so Google is one more module). `signIn({ provider, subject, name, email })` in the core is the only place that decides which account a sign-in opens (AP-009).
- **Finding an account:** only by (`provider`, `subject`) in `identities`. The new code never falls back to `accounts.github_id` when `identities` has no row (T-0075 correction 1, first half). `accounts.github_id` and `github_login` are still written for GitHub sign-ins so a rollback to the old code works. The house account is still found as today.
- **The back-fill gap** (T-0075 correction 3): an account made by the old code between the migration and the deploy must still find itself. Say how you close it (for example the same `INSERT OR IGNORE … SELECT` run again by a later migration, or at sign-in when `identities` has no row for a `github_id` that `accounts` has); a person signing in with GitHub must never get a second account because of it.
- **Email:** GitHub sign-in asks for the scope `user:email` and calls `GET /user/emails` with the same care as the existing call (bounded size, no redirect followed, every field's type checked, nothing logged). An address counts only when its entry has `primary` and `verified` both true; never the public profile address. Treat as none: over 254 characters, not exactly one `@`, or any non-ASCII character; lower-case only `A` to `Z` (T-0079 correction 5). Stored: `HMAC-SHA-256(EMAIL_MATCH_KEY, address)` in hex, `email_hosted = 0` for GitHub; overwritten at every sign-in of that identity with what the provider says now, or cleared (A2 rule 1).
- **Degrading:** a GitHub answer without the scope, a failing or malformed `GET /user/emails`, or a missing `EMAIL_MATCH_KEY` secret still signs the person in, with no hash stored. No address and no hash reaches a log line, PostHog or a page.
- **No joining:** email decides nothing in this task. No Google, no Apple, no Account page, no flag.
- Smoke: keep the existing sign-in step passing; if the redirect to GitHub is checked, check that it now asks for `user:email`, with one passing and one failing case in the smoke's tests.
- Document in `workers/api/README.md`: identities, the secret `EMAIL_MATCH_KEY` and the one command that sets it (`infra/MANUAL.md` if secrets are listed there), what is stored, and that changing the key only stops matching until each person's next sign-in.
- Out: `infra/`, the viewer Worker, governance files, `.github/`, keys, take-down, limits, suspension rules, the OAuth connector's behaviour, anything of R-0012 tasks 2 to 6.

## Threat model
- A sign-in can open only the account of its own (`provider`, `subject`). An email address, a login name or a display name never finds, moves or joins an account.
- No path signs a person into an account through `accounts.github_id` alone once `identities` is the source; the back-fill cannot attach a GitHub identity to any account but the one that already had that `github_id`.
- GitHub's answers are a stranger's data: bounded, typed, never followed, never logged.
- The database holds no readable address; the hash is keyed by a Worker secret that is never in the repository, a log or a response.
- Sessions, suspension, the house account, keys, allowed agents and take-down behave exactly as before for every existing account.
- Out of scope: the residual risks of combining (A3); nothing combines yet.

## Acceptance criteria
1. Through the fake GitHub, an account made by the old code (a `github_id`, no `identities` row before the migration ran, and one made after it) signs in and finds the same pages, keys and allowed agents; no second account is made. Every existing workerd, browser and smoke test passes with no assertion weakened.
2. After a sign-in with a verified primary address, `identities.email_hash` is the keyed hash and no address is in any table or log line; a later sign-in with a changed address overwrites it, and with none clears it.
3. Sign-in still works, storing no hash, in each case: GitHub grants no email scope; `GET /user/emails` fails, is too large or is malformed; the address is unverified, not primary, non-ASCII or over-long; `EMAIL_MATCH_KEY` is not set.
4. With an `identities` row deleted and `accounts.github_id` left in place by hand, the outcome is the one your back-fill design states, and it is never "signed in to someone else's account".
5. After merge (the executive and the founder): the deploy succeeds and the smoke passes before the secret exists; the founder sets `EMAIL_MATCH_KEY`, signs out, signs in with GitHub, accepts the new consent page and sees their pages as the house account.

## Budget / stopping condition
About 200 tool steps. Stop and report if the schema of §3 cannot be added without changing or dropping an existing column, if the old code could not run against the migrated database (rollback), or if the database's (Cloudflare D1) migration tooling cannot back-fill inside the migration.
Review rounds: 1
