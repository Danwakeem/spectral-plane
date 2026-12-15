---
id: T-0091
title: Account page: add and remove a way to sign in, absorb an empty account, the notice and the switch
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
risk: boundary
---

## Objective
R-0012 build task 4 (§7), skipping task 3 (Apple, not started; nothing here depends on it). The founder signed in with Google on 2026-12-15 with `sign-in-email-join` off and got, as designed, a second, empty account: "Google sign in worked but it didn't merge my GitHub account". Build the **Account** page of R-0012 §4 with Amendment A5 and A6, so that a person signed in with GitHub can press "Add Google", and the empty account their Google sign-in made is absorbed; and build the notice, the Remove button and the switch that R-0012 requires before `sign-in-email-join` may go on.

Read only these parts of `docs/research/R-0012-more-ways-to-sign-in.md`: A2 (the combining rule), A5, A6, §4, and task 4 in §7 with its corrections C1 and C2. Start from `packages/core/src/capabilities.ts` (`signIn` and the account capabilities), `packages/core/src/store.ts`, `workers/api/src/store.ts` (`signIn`, identities, `email_join_off`), `workers/api/src/app.ts` (the sign-in routes, the state cookie, the one-hop page the Allow page uses, the top bar), `workers/api/src/google.ts`, `workers/api/DESIGN.md`, `workers/api/README.md` ("Identities and the verified address"), and the tests `workers/api/test/sign-in.test.ts`, `google-sign-in.test.ts` and `workers/view/browser-test/sign-in.test.mjs`.

## Scope
- **Account page** (`/account`, in the top bar beside Your pages and Keys): each way the account signs in (provider, the name it had last time, when it was added, and how: "added by you" or "added because its address matched"), a Remove button on each, an "Add …" button for each provider that is set up and not yet on the account, and the switch "Add new sign-ins that have my verified address". Styled per `workers/api/DESIGN.md`; no script, no inline style.
- **Add a way (R-0012 §4 steps 2 to 5).** A form `POST` (Origin rule, form token) sets the state cookie and a second short `__Host-` cookie binding this attempt to this session (a hash of the session's secret and the state). The provider's callback arrives without the `Strict` session cookie, so it answers the one-hop page, which must not clear the state or spend the code; the second request carries the session. Only if session and binding match is the identity added (`added_how` "by you"). A plain sign-in callback while signed in adds no identity.
- **An identity that already opens another account (A6):** if one of the two accounts is empty (no pages in any state, no keys, no allowed agents), neither is suspended, and the empty one is not the house account, the empty account's identities move to the other, its sessions end, and the person continues in the surviving account; the empty row stays. Otherwise refused with the words "That Google account already signs in to a different account here." (provider name as fits). One identity for each provider in an account. `accounts.github_id` moves with the GitHub identity.
- **Remove a way.** Allowed while another remains; never the last; never the identity named by `HOUSE_GITHUB_ID`. Removing ends the account's other sessions (C2). Removing the GitHub way also clears `accounts.github_id` (C1). Removing a way that was added by email sets `email_join_off` for good, so it does not join again.
- **The notice (A5).** When rule 3 joins: once, on the page landed on, the A5 words; and at the next sign-in through an older way, until dismissed, "Google was added to this account on <date> because its address matched." Dismissing is a form `POST`.
- **The offer (A2 rule 4, A5):** shown where A5 says, leading through the same add flow.
- **The rules live in the core** (AP-009): the adapter parses, calls, and maps the `Result`. A migration if needed (add-only, the next number in `workers/api/migrations/`).
- **Docs:** `workers/api/README.md` (the Account page, the flows, what each refusal says), `infra/MANUAL.md` if the founder has a step. A smoke step: `/account` needs a session (as `/pages` does), with one passing and one failing case in the smoke tests.
- **Screenshots** of the Account page (two ways; one added by email with the notice), light and dark, 390 and 1280 wide, under the task folder.
- Out: merging two accounts that both hold something; Apple and X; turning `sign-in-email-join` on (the executive does, after merge and the founder's test); any change to the Allow page's words or checks, to the viewer, to publish keys or limits; `.github/`, governance files. The icons task T-0090 is changing `app.ts`, `app-style.ts` and adding `icons.ts` in parallel: use plain buttons now; you will be asked to merge main before review.

## Threat model
- **Linking is an account-takeover surface.** An attacker who sends a signed-in person's browser to our callback with a code for the attacker's identity must add nothing: without the binding cookie matching this session and this state, no identity is added, whatever else is valid. A replayed or stale state adds nothing. Test each.
- **Absorbing must never move anything of value to the wrong person.** Only an account with no pages in any state, no keys and no agents is absorbed, and the check and the move are one statement or one transaction that re-checks emptiness, suspension and the house account at write time. A suspended account is never absorbed and never absorbs. The house account is never the absorbed one.
- **Removal cannot lock a person out or take over the house account:** never the last way, never the house identity; both enforced in the core and again in the store's statement. After removal the account's other sessions end.
- Every new route that changes something is a `POST` with the exact-Origin rule and the form token; `SECURITY_HEADERS` are unchanged; pages with account details are `no-store`. No address is stored or shown (only the keyed hash exists); no code, token, secret or hash appears in a response or a log.
- The three boundaries hold: nothing here changes who may use a publish key, take a page down, or what the viewer serves. A joined or absorbed identity gains exactly the surviving account's pages, keys and agents, which is the purpose; no other account's.

## Acceptance criteria
1. In a real browser (Chromium), through the stand-in providers: signed in with GitHub, add the stand-in Google on Account; sign out; sign in with Google; the same pages and keys.
2. The founder's case: a Google identity that already opened its own empty account is added from the GitHub account's Account page; the empty account is absorbed, its sessions end, and signing in with Google then opens the GitHub account. With a page, a key or an agent on both accounts it is refused with the stated words and nothing moves.
3. A callback without the binding cookie, with another session's binding, or with a stale state adds nothing; a plain sign-in callback while signed in adds no identity; the hop page does not spend the code.
4. The last way and the house identity cannot be removed (refused in the core and by the store alone); removing a way ends other sessions; removing GitHub clears `accounts.github_id` and a later GitHub sign-in makes a new empty account; removing a way added by email turns matching off and it does not join again.
5. With `sign-in-email-join` on in the test stack, a join by address shows the notice once on landing and again at the next older-way sign-in until dismissed; with the flag off nothing joins (existing tests unchanged in meaning).
6. `npx tsc --noEmit -p .`, the workers project, the smoke project, `npm run test:browser`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no existing assertion weakened; README accurate; screenshots in the task folder. After merge: the deploy's smoke passes; the founder adds Google on Account and sees their pages through either button.

## Budget / stopping condition
About 250 tool steps. Stop and report rather than widen: if absorbing cannot be made one atomic, re-checked write on D1; if the binding cannot be done with `__Host-` cookies under the current cookie rules; if a rule of A2, A5 or A6 is ambiguous in a way that changes who gets into an account (state the reading you would take, do not pick silently); or if an existing security test can only pass by weakening it.
Review rounds: 2
