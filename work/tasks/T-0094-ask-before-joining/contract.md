---
id: T-0094
title: Ask before joining a new sign-in to an account with the same address
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-15, on R-0012 rule 3 (a new sign-in whose verified address matches an account is joined "with no question"): "we should show a small screen that would allow them to accept the merge explaining they already have an account." This replaces the silent join: when rule 3's conditions hold, the person is **asked first** and nothing joins until they say yes. It also closes the two notes of T-0091's review that must be fixed before the flag `sign-in-email-join` may go on (N1, N2 in `work/tasks/T-0091-account-page/verification.md`; read them).

Read R-0012 A2, A3 and A5 in `docs/research/R-0012-more-ways-to-sign-in.md`, `workers/api/README.md` ("Identities and the verified address", the Account page), and start from `signIn` in `packages/core/src/capabilities.ts`, `workers/api/src/store.ts` (`signIn`, `addIdentity`, `removeIdentity`, the notice), `workers/api/src/app.ts` and `account.ts`, and the tests `google-sign-in.test.ts`, `account-page.test.ts` and the browser tests `google-sign-in.test.mjs` and `account.test.mjs`.

## Scope
- **The question.** With `sign-in-email-join` on and every condition of rule 3 true, a first sign-in with a new identity does **not** join and does **not** make an account yet. The callback answers a small page (styled per `workers/api/DESIGN.md`, no script): that an account here already signs in with <provider> and has the same verified address, and two buttons: **Yes, this is me: use that account** and **No, keep them separate**. It names the provider of the existing way, never an address, a name or anything else of the account.
- **Yes** joins the identity to that account (`added_how` by email), re-checking every rule-3 condition in the write as today, signs the person in and lands on Your pages. **No** makes the identity its own account, exactly as with the flag off, and records that this identity was asked, so it is never asked again (the Account page's Add remains the way to link by hand).
- **How the pending answer is held.** Between the callback and the answer nothing is stored that grants access: no session exists. Hold the pending identity in a short-lived, single-use, server-side record (or a sealed `__Host-` cookie; choose and justify) bound to this browser, expiring in minutes; both buttons are form `POST`s under the exact-Origin rule with a token. A stale, replayed or foreign answer joins nothing and makes nothing. Leaving the page without answering leaves no account and no identity; the next sign-in asks again.
- **The notice after a join (N1).** Keep the A5 notice, now only as a record for the account's *other* ways: record which way each session signed in by; the "was added to this account because its address matched" line shows only to, and can be dismissed only by, a session that came in through a way older than the joined one. A session that came in through the joined way cannot remove an older way for the first 7 days after the join (state the number in the README; the founder may change it) and cannot dismiss the notice.
- **The switch (N2).** Once a way that was added by email has been removed, matching stays off for good for that account: the switch is shown off and cannot be turned back on (say so beside it).
- Suggestions of T-0091's review to carry if small: N3 (the NULL comparison when `HOUSE_GITHUB_ID` is unset) and N5 (`/pages?offer=` shows its words only when the offer is real). Leave N4 and N6.
- The rules live in the core (AP-009). A migration if needed (add-only, next number). README and `infra/MANUAL.md` updated; R-0012 gets a dated "Amendment 2" paragraph stating the founder's change (ask first) and what it replaces. Screenshots of the question page, light and dark, 390 and 1280 wide.
- Out: turning the flag on (the executive, after merge and the founder's word); Apple and X; merging two accounts that both hold something; the Allow page; the viewer; `.github/`, governance files.

## Threat model
- **The question page is where an account could be taken over or probed.** It appears only after the provider has proved the address and only when exactly one account matches under rule 3's conditions; it says nothing an attacker could not already learn by the rule-4 offer. Nothing is joined before Yes; Yes re-checks every condition in the write.
- **The pending record grants nothing:** it cannot be used as a session, cannot be answered from another browser, another origin, or twice, and expires. An attacker who starts a sign-in and sends the victim the question page (or its POST) gains nothing: the answer is bound to the browser that completed the provider's sign-in.
- **A joined way cannot quietly take the account from its owner (N1):** it cannot dismiss the owner's notice, and cannot remove older ways inside the stated window. Test both.
- **Refusal is sticky where it must be:** "No" is remembered for that identity; matching off after removal cannot be undone (N2).
- With the flag off, behaviour is byte for byte as on main: no question, no join. `SECURITY_HEADERS`, the form rules and the three boundaries are unchanged; no address, hash, code or token in a response or a log.

## Acceptance criteria
1. (Browser, stand-ins, flag on) A GitHub account exists; a first sign-in with a Google identity of the same verified address shows the question. **Yes**: same pages and keys, and the account lists Google as added because its address matched. **No**: an empty separate account; signing in with Google again does not ask.
2. Closing the question page leaves no identity and no account; the next sign-in asks again. A replayed, expired, cross-origin or other-browser answer changes nothing.
3. With the flag off nothing asks and nothing joins; every existing test passes unchanged in meaning (list each moved assertion; the tests of the old silent join move to the Yes path).
4. A session that came in by the joined way sees no dismiss button, cannot dismiss by POST, and cannot remove an older way inside the window; an older-way session sees and can dismiss the notice and can remove the joined way, after which the switch is off and stays off.
5. `npx tsc --noEmit -p .`, the workers project, the smoke project, the browser tests, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened; README, MANUAL and the R-0012 amendment written; screenshots in the task folder. After merge: the deploy's smoke passes with the flag off.

## Budget / stopping condition
About 200 tool steps. Stop and report rather than widen: if holding the pending answer needs a session before the person has answered; if recording the way a session came in by cannot be added without breaking sessions made by the old code (state the fallback you would take); or if an existing security test can only pass by weakening it.
Review rounds: 3

## Amendment (executive, 2026-12-15, after review round 2)
Both review rounds failed on the same class of defect: the 7-day hold is worked out from the ways the account has now, so a joined-way session can change those ways (round 1: remove and re-add in order; round 2: the same by racing an add against the removal) and then remove the owner's way. Patching each sequence is not converging. One more fix round and one more review round are allowed, with the design changed rather than patched:

- **Record the join on the account, durably.** When a way is joined by address, the account records when (for example `accounts.email_joined_at`, in migration 0013, which is not deployed; add-only). The record stays when the joined way is removed.
- **The hold reads that record, not the present ways.** For 7 days after the recorded join, a session may remove a way, dismiss the notice or turn matching on only if the way it came in by was on the account **before** the join. A way added after the join (by address or by hand), a session with no recorded way, and a session whose way is gone are all held. No sequence of adds and removes by a held session can change this, because the record is not theirs to change.
- **An add that outlives its session does not complete:** the write that adds a way also requires that the session that started it still exists (review round 2, B2), with the reviewer's race as a regression test.
- Keep round 1's fix (removing the way you came in by ends that session) and S1.
- The third review checks this amendment and re-runs both rounds' attacks. If it fails again, the task stops and goes to the founder with the option of removing matching by address altogether (Account → Add already links two sign-ins with no matching).

