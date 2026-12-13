---
task: T-0075
reviewer: reviewer
reviewed_head: f3957608489346691369d8cc1c183169e385e433
verdict: pass-with-notes
---

## Scope

`git diff --stat origin/main...HEAD` (merge base `583d5ce`): `docs/research/R-0012-more-ways-to-sign-in.md` (+260), `work/tasks/T-0075-sign-in-providers/contract.md` (+39), `result.md` (+52). Nothing else. No product code, `infra/`, script or governance file changed. `git diff 1ad7b90 HEAD -- workers packages` is empty, so the report's citations "at `1ad7b90`" hold at the reviewed head.

This is a design task (`risk: standard`). I checked the claims about our code against the code, read the schema change and the linking design for account-takeover holes, checked the marking of outside claims and recomputed the arithmetic. I fetched no outside page.

## Criteria

1. **First lines say the new charges per provider, with source or "could not be read"** → holds. Lines 14-24: Google $0 [inferred, pages could not be read], Apple $99 [read: Apple, programs] with the need for membership marked as a search summary, X about $0.01 a sign-in [search summary; page could not be read]. The list of facts to confirm before any payment follows at line 24 and in §9. Arithmetic recomputed: $99 / 12 = $8.25, 8.25 / 15 = 55%; 10 × 12 × $0.01 = $1.20; total about $100.
2. **Set-up steps in order and what could block strangers, per provider** → holds. §2 has "Your steps, in order" and "What could block strangers" for Google (lines 79-89), Apple (107-114) and X (122-124). Each says where the steps come from: Google's and X's are [inferred], Apple's are [read] except enrolment.
3. **Separate or linked has a recommendation; the schema change is shown** → holds. P3 recommends B (linking from a signed-in session, never by email), §4 gives the steps and the reasons, and §3 shows `0010_identities.sql`, add-only, with the back-fill from `accounts.github_id`.
4. **Build tasks ordered with acceptance criteria; lint passes; nothing else changes** → holds. §7 has six tasks, cheapest and most certain first; each names its acceptance and the first one that needs the founder (task 2: P1 and the Google console steps; tasks 5 and 6: the confirmations and a payment, with AP-025). `scripts/work-check lint`: `work-check: 72 task(s) ok`. The diff is the three files above.

### Claims about our code, checked

| Report | Code | Holds |
| --- | --- | --- |
| Form rule refuses any `Origin` but ours, `app.ts:351-352` | `formOf`, line 352 compares `origin` with `APP_ORIGIN` | yes |
| State cookie is `Lax`, `:118` | `stateCookie(...) cookie(STATE, ..., "Lax")` | yes |
| GitHub by name in `app.ts:415-456` | `startSignIn` at 415, `finishSignIn` to 456; route at 660 | yes |
| One-hop page for a `Strict` session, `:533-535` | `authorize`, `hopPage` on `Sec-Fetch-Site` | yes |
| Allow page text, `:554` | "Sign in with GitHub to let it publish as you." | yes |
| `signInWithGithub`, `capabilities.ts:1024` | line 1024 | yes |
| `signIn`/`findSession` keyed by `github_id`, `store.ts:274-301`; `:297` needs a GitHub number | `ON CONFLICT (github_id)`; `AND a.github_id IS NOT NULL` at 297 | yes |
| `github.ts` bounds size, follows no redirect | `MAX_ANSWER_BYTES` (8, 34); `redirect: "manual"` (61) | yes |
| House account found by `HOUSE_GITHUB_ID` | `capabilities.ts:1115` compares it with `session.githubId` | yes |

The migration fits the schema: `accounts.github_id INTEGER` with a unique index and `github_login TEXT` (`0008_sign_in.sql`); `signIn` always writes both together, so `display_name NOT NULL` is satisfied by the back-fill. The rollback reasoning (old code signs a Google-only account out, finds every GitHub account) matches `store.ts:297`.

### Marking of outside claims

Every cost figure is marked, and nothing unread is presented as read. The report uses a third mark, `[search summary]`, defined in §8 as "a lead, not read"; that is stricter than `[inferred]`, not looser, so it meets the contract's intent. The protocol points I know from the standards are right and correctly marked as unread: a `Lax` cookie is not sent with a cross-site `POST`; OpenID Connect Core 3.1.3.7 lets a client that took the ID token straight from the token endpoint rely on TLS instead of the signature; Apple allows `response_mode=query` only when no scope is asked for.

## Blocking issues

None. The design changes none of the three boundaries: keys, take-down and the viewer are listed as untouched (§3), and no product code changed.

## Corrections the build contracts must carry

1. **Removing a way to sign in must also clear `accounts.github_id`** (task 3), or the dual write in §3 opens a takeover. §3 keeps `accounts.github_id` written for GitHub sign-ins so a rollback still works; §4 step 6 lets a person remove a way. If Ana removes her GitHub identity (for example because it was compromised) and `accounts.github_id` stays, then after a rollback the old code (`store.ts:278-286`, keyed by `github_id`) signs whoever holds that GitHub account into Ana's account. The new code must also not fall back to `github_id` when `identities` has no row. Task 3's acceptance should add: remove GitHub from an account, sign in with that GitHub, get a new empty account, both with the new code and with the old store query.
2. **Removing a way should end the account's other sessions** (task 3). Sessions belong to the account, not to the identity (`sessions` in `0008_sign_in.sql`). Someone who signed in through the removed way stays signed in for the life of the session. Suspension already does this (`store.ts:269`); the same `DELETE FROM sessions WHERE account_id = ?`, keeping the current one, fits.
3. **The lazy back-fill leaves a gap the link check must see** (tasks 1 and 3). An account made by the old code between migration and deploy has `github_id` but no `identities` row until its next sign-in. If, before then, that GitHub identity is added to another account, §4 step 5's check ("already opens another account") finds nothing in `identities`, and the dual write then collides with the unique index on `accounts.github_id`. No stranger gains anything (linking needs that GitHub account), but the person ends up split. Simplest: re-run the migration's `INSERT ... SELECT` as `INSERT OR IGNORE` once after task 1 deploys, or have the link check also read `accounts.github_id`.

## Suggestions

- **The rationale for the binding cookie is overstated** (§4, "Why the binding in step 2"). The existing `state` check already stops an attacker from sending your browser to our callback with *their* code: they cannot set or read `__Host-oauth-state`. What the binding actually does is mark the attempt as "add to this account" rather than "sign in", and tie it to the session that started it, so a plain sign-in while signed in never links and a session that changed in between does not receive the identity. Worth saying that way in task 3's contract, with the acceptance "a plain sign-in callback while signed in adds no identity".
- **Say whether the `sign-in-google` flag gates the route or only the button** (task 2). Task 2 adds a smoke step that expects `GET /auth/google` to redirect to Google, and the flag goes on only after the founder's try. If the flag gates the route, the deploy's smoke fails and rolls back. Either the route answers while the button is hidden, or the smoke step accepts the flag-off answer.
- **The hop across the `Strict` cookie must not consume the state** (§4 step 3). Today `finishSignIn` clears the state cookie on every answer. The link callback's first request (without the session) must answer the hop page without clearing state or exchanging the code, and the second request does both. Task 3's browser test covers it if it runs in a real browser.
- A few outside statements in §4 and §5 carry no mark (that GitHub and X let an email be changed, that a company can reassign a Google address). They are common knowledge and change nothing in the design.
- The report is 260 lines against an aim of 220. The sources and §9 take 28 lines and are worth keeping; §2's Apple section could lose a few.

## What I could not verify

- Every outside page: Apple's and Google's documentation, X's pricing. I relied on the report's marks and on what I know of the standards; nothing here confirms a price.
- That ECDSA P-256 signing works in workerd, and that the app's content security policy allows the providers' logos (the report lists both as not tried).
