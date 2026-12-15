---
task: T-0091
author: worker
---

## Summary
The Account page (`/account`, in the top bar beside Your pages and Keys) is built, with the add flow, absorbing an empty account, Remove, the notice, the offer and the switch (R-0012 §4, A2, A5, A6; build task 4 with C1 and C2). Nothing was pushed, no flag was touched, no production system was reached, no cloud resource was made.

- `packages/core/src/capabilities.ts`: every rule. `listMyWays`, `startAddWay`, `checkAddWay`, `addWay`, `removeWay`, `setMatching`, `dismissWayNotice`; `signIn` now also says whether it joined by address (`joined`) and whether rule 4's offer applies (`offer`). The validation of an identity moved into one helper that `signIn` and `addWay` share (same checks, same messages).
- `packages/core/src/store.ts`, `workers/api/src/store.ts`: `listWays`, `identityOwner`, `accountFacts`, `addIdentity`, `removeIdentity`, `setEmailJoinOff`, `dismissNotice`; `signIn` and `joinCandidates` return a little more. Migration `0012_account_page.sql` (add-only): `accounts.absorbed_into`, `identities.notice_dismissed`.
- `workers/api/src/account.ts` (new): the adapter for the Account page and its flows. `workers/api/src/app.ts`: a few `export`s, the Account link in the top bar, the callback's branch on the binding cookie, the landing target after a join or an offer, the notices on Your pages and Keys, five route lines.
- `scripts/smoke`: one step (`/account` needs a session; adding a way without one is refused and sets no cookie). Docs: `workers/api/README.md` ("The Account page"), `workers/api/DESIGN.md`, `infra/MANUAL.md` (the founder's step).
- Screenshots in this folder: `account-390-light.png`, `account-390-dark.png`, `account-1280-light.png`, `account-1280-dark.png` (two ways, one added because its address matched, with the notice), and `landing-1280-light.png` (the page landed on after a join).

## Design decisions to know about
- **The binding.** `SHA-256("link:" + provider + ":" + state + ":" + session secret)`, in `__Host-link-bind` (`Lax`, 10 minutes, same rules as the state cookie). The callback treats a request as an attempt to add a way **only if that cookie is present**; without it the callback is a plain sign-in, which adds no identity to any account. A plain `GET /auth/<provider>` clears a leftover binding, so an abandoned attempt cannot turn the next sign-in into one. The binding is checked in the core before the provider's code is spent (`checkAddWay`) and again in `addWay`.
- **The hop.** The first, cross-site request (no `Strict` session cookie) answers the existing one-hop page and does nothing else: no cookie cleared, no code spent. The second carries the session. A request with `Sec-Fetch-Site: same-origin` or `none` is processed at once.
- **Absorbing is one transaction whose deciding write is one statement.** `store.addIdentity` is a single D1 batch. Its deciding statement is `UPDATE accounts SET absorbed_into = <survivor> WHERE id = <absorbed> AND …` (absorbed has no artifact and no key row, is not suspended, holds no house identity; the survivor exists, is not suspended, shares no provider with the absorbed one; the identity is held by the other account of the two). Every later statement (clear the absorbed `github_id`, move the identities, delete its sessions, store the new session, set the survivor's `github_id`) acts only where that mark exists. D1 batches are transactions, so no stop-condition was hit. Allowed agents live in KV and cannot be in that statement: see "Not verified".
- **Redirect after a POST.** `POST /account/add/<provider>` answers a page that refreshes to the provider rather than a redirect, because the policy's `form-action 'self'` can block a redirect after a form post (the reason the Allow page's hand-back is a page).

## Readings I took where the rules left room (none changes who gets into an account except toward refusing)
1. **"No keys" counts a revoked key as a key**, and "no pages" counts a page in any state (a taken-down one too). Conservative: a refusal is recoverable, a wrong absorb is not.
2. **Both accounts empty:** the signed-in account survives and the other is absorbed (unless the other is the house account, which is never absorbed: then the signed-in one is absorbed into it).
3. **Provider overlap:** if the survivor and the absorbed account both have an identity of some provider, nothing is absorbed ("one identity for each provider"). It is refused with the same A6 words, because the identity named is held by an account the person cannot be given.
4. **A suspended other account** is refused with the same words (nothing says that it is suspended).
5. **The notice after a join** is the A5 landing words once (`/pages?joined=1`, only for a way really added by address), then the "was added to this account on 15 December because its address matched" line on Your pages, Keys and Account until dismissed. I did not record which way each session came in by, so the later line shows at any session, not only "at the next sign-in through an older way": a superset of A5. An agent's sign-in (Allow page) goes back to `/authorize` as before, so the landing words are skipped there and the later line still appears.
6. **The offer** is shown on `/pages?offer=<provider>` after rule 4, only if the matching account is not suspended and has the address through a provider other than the new one; its button is the add flow.
7. **A moved identity** is re-labelled `link` and dated now, so the survivor's first way still names the account ("Signed in as").
8. A GitHub number on an account with no identity row (made by the code before identities) counts as that account holding the identity (C3), and its row is made on the way, as `signIn` does.

## Acceptance criteria
1. **Browser, stand-in providers.** `workers/view/browser-test/account.test.mjs`, test 1: signed in with GitHub, a key and a page made, Add Google on Account (a real cross-site round trip through the hop page), sign out, Continue with Google: the same page and key. Both attempt cookies are gone afterwards. Also in workerd: "end to end: add Google to a GitHub account that has a page and a key…".
2. **The founder's case.** Browser test 2 (a Google sign-in that made its own empty account is absorbed from the GitHub account; the empty row stays with `absorbed_into`; signing in with Google then opens the GitHub account's pages) and workerd "moves the empty account's Google identity…" (its sessions end, the GitHub session goes on). The other direction (the signed-in account is the empty one) "continues in the surviving account…", with a new session and the GitHub number moved. Both hold something: browser test 3 and workerd "refuses it, with the stated words and nothing moved, when both accounts hold something", for every pairing of a page, a taken-down page, a key, a revoked key and an allowed agent on each side (25 pairings), all with "That Google account already signs in to a different account here." and identities, sessions and rows unchanged.
3. **Binding, stale state, plain callback, hop.** See the threat-model table.
4. **Remove.** "removes one while another remains, ends the account's other sessions and keeps the one that asked"; "never removes the last way" (core and store alone); "never removes the identity HOUSE_GITHUB_ID names" (core and store alone); "clears accounts.github_id with the GitHub way, and a later GitHub sign-in makes a new, empty account" (new code and the old query `WHERE github_id = ?`); "switches matching off for good when the way removed was added because its address matched, and it does not join again"; "leaves matching on when the way removed was added by the person". Browser test 4.
5. **Notice with the flag on, nothing joins with it off.** "says so once on the page landed on after a join, and again at the next sign-in through an older way until dismissed" (through the real callback, flag on); "with sign-in-email-join off, nothing joins and no notice or offer appears". The existing joining tests are unchanged in meaning.
6. **Checks** (all run after the last source change): see "How to verify".

## Threat model, item by item
| Item | Test (all in `workers/api/test/account-page.test.ts` unless noted) |
| --- | --- |
| Attacker sends the browser to the callback with a code for the attacker's identity; no binding cookie matching this session and state adds nothing | "refuses a callback without the binding cookie: it is a plain sign-in…"; "refuses a callback with another session's binding…" (the code is not spent, both cookies cleared); "refuses a binding made for another state or another provider, or one that is not a hash at all" (4 variants); "refuses the binding of a Google attempt at GitHub's callback"; browser test 5 (the provider's own authorize address sends a code with the attacker's state to the callback while signed in) |
| A replayed or stale state adds nothing | "refuses a stale or replayed state…"; "refuses a callback whose state is not the state cookie's, or is missing, or the provider reports an error…" (5 variants) |
| No session at the second request | "refuses a callback that reaches the second request with no session…" |
| The hop page does not clear or spend | "answers the first, cross-site request with the one-hop page…"; the helper `arrive` asserts it on every add in the file (no `Set-Cookie`, jar unchanged, no token request) |
| A plain sign-in callback while signed in adds no identity | first test of that group (its own account is made for the other identity; the GitHub account gets nothing); "a plain sign-in start ends a half-made attempt" |
| Absorbing: only an account that holds nothing, the check and the move one transaction that re-checks at write time | "the store checks again when it writes": a page in any state, a key (revoked too), suspended absorbed, suspended survivor, the house account, a plan that does not name the caller's account / names one account twice / points at an identity the other does not hold, a second identity of a provider, an identity somebody already holds; "counts an allowed agent as something held"; "does not absorb when it cannot tell whether an agent is held" |
| A suspended account never absorbs or is absorbed | "never absorbs a suspended account, and is not absorbed into one" (also: a suspended person has no session) |
| The house account is never the absorbed one | "never absorbs the house account, in either direction…" and "…when the person's own account is the empty house account and the other holds something"; store alone: "refuses to absorb the house account, whatever the core asked" |
| One identity for each provider | "refuses a second identity of a provider the account already has"; "keeps one identity for each provider…" |
| Removal: never the last way, never the house identity, in the core and in the store | "never removes the last way…", "never removes the identity HOUSE_GITHUB_ID names…" (each: the page, the core, and `store.removeIdentity` alone, rows and sessions unchanged) |
| After removal the other sessions end | "removes one while another remains, ends the account's other sessions…" |
| Every route that changes something is a `POST` with exact Origin and form token | "starts an attempt only from a form post with the exact Origin and the session's form token…" (9 variants, none sets a cookie); "refuses a way that is not on the account, a made-up provider, and every forged request…"; "the switch…" and "dismisses only the session's own account's notice…" (missing/foreign Origin, missing/wrong token, GET); the account is never named by input: "takes no account from any input" |
| `SECURITY_HEADERS` unchanged; account pages `no-store` | the `app` helper asserts the exact CSP and `no-store` on every response of the file; `app-design.test.ts` covers the Account page, its messages, the landing pages and the page that sends the person to the provider (no style, no script, no outside file but the provider's address) |
| No address, code, token, secret or hash in a response or a log | "puts no code, token, state, binding, secret or hash in a response or a log"; "lists the ways on Account… no address or hash anywhere" |
| The three boundaries | Nothing here touches publish keys, take-down or the viewer. A moved or joined identity gains exactly the survivor's pages, keys and agents; the absorbed account held none (tests above). |

## Moved or changed assertions (none weakened)
- `workers/api/test/google-sign-in.test.ts`, "the store re-checks the joining conditions…": the three `store.signIn` answers are `{ accountId: … }` and now `{ accountId: …, joined: false }` / `joined: true`. Stronger: the store reports whether it joined.
- `workers/api/test/my-pages.test.ts`, "escapes a title everywhere it is shown…": the header's fixed links are now three (`/pages`, `/keys`, `/account`) and the page links start after them (`slice(0, 3)`, `slice(3)`); the check on every other link is unchanged.
- `workers/api/test/rollback.test.ts`: the list of applied migrations includes `0012_account_page.sql`.
- `workers/api/test/app-design.test.ts`: only additions (the new pages), plus a separate check for the page that sends the person to the provider, whose one outside address is the provider's authorize address (as the Allow page's hand-back names the agent's).
- `workers/view/browser-test/google-sign-in.test.mjs`, "puts a Google sign-in with the same verified Gmail address into the GitHub account…": after a join the browser now lands on `/pages?joined=1` (the A5 landing words), not `/pages`; the test waits for that address and also asserts the words. Everything else in it is unchanged.
- `workers/api/smoke-test/smoke.test.mjs`: the passing run's expected output has one more line; three failing cases added.

## How to verify (output lines)
```
npx tsc --noEmit -p .                  # no output
npx vitest run --project workers       # Test Files 29 passed (29); Tests 1096 passed (1096)  (50 new, in account-page.test.ts)
npx vitest run --project smoke         # Tests 125 passed (125)
npm run test:browser                   # all files pass (run as `vitest run --config vitest.browser.config.ts`, 18 files, 139 tests; account.test.mjs is 5 of them)
shellcheck scripts/*                   # no output
scripts/deploy-guard                   # deploy-guard: ok (2 wrangler config(s))
scripts/work-check lint                # work-check: 87 task(s) ok
```
`bash scripts/deploy-guard.test.sh` was not run: no wrangler config and no guard was touched.

## What the founder does (after the merge and the deploy)
1. Sign in with GitHub, open **Account**, press **Add Google**, sign in with Google. The empty account your earlier Google sign-in made is absorbed; the page says so. (If it says "That Google account already signs in to a different account here", that Google account holds a page, a key or an agent: say so to the executive.)
2. Sign out; sign in with each button: both show your pages. Only then does the executive turn `sign-in-email-join` on (`infra/MANUAL.md`, "Add Google to your account").

## Not verified
- **Against the real Google and GitHub.** All of it ran against stand-ins (workerd tests and Chromium); `Sec-Fetch-Site` on the real redirect back from Google is `cross-site`, which the hop depends on, as the Allow page does.
- **An agent allowed in the instant between the core's read of the grants and the write.** KV is outside the D1 transaction. The grant would belong to an account that no longer has any way to sign in to it (the absorbed one), so nothing of anyone's is lost to the wrong person, but the agent is unreachable to its owner. The check refuses when it cannot read the grants.
- **`accounts.github_id` for an account that has the number but whose identity row was deleted by hand and is not the one being added:** left as it is.
- The dark-mode "Sign out" button in the top bar at 390 px is faint (existing top-bar style, not changed here).
- The review the contract allows (2 rounds) and the post-merge smoke of the deploy: not mine.

## Suggestions (do not block)
- Record the way a session came in by, so the "next sign-in through an older way" line can be exact rather than shown everywhere.
- A later task could merge two accounts that both hold something; it is refused here as R-0012 A6 says.

## After merging main (T-0090)

- Merged origin/main (44bcf08). Conflicts: `workers/api/src/app.ts` (`when` kept exported, main's `alert()` helper kept and exported, pages and keys result lines use it plus the way notices) and `workers/api/test/app-design.test.ts` (main's icon check kept, `plus` added; my "page that refreshes to the provider" block kept).
- Account page now uses Lucide icons from `icons.ts`: `plus` on Add buttons, `unlink` on Remove buttons (both added to the `LUCIDE` map, listed in DESIGN.md). `unlink` is asserted in `account-page.test.ts`, since no page in the app-design test has two ways.
- Wording: the browser test uses "Continue with GitHub".
- Screenshots retaken. Checks: tsc clean; workers 1096; smoke 125; browser 139; shellcheck clean; deploy-guard ok; work-check lint ok.
