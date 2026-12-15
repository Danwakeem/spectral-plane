---
task: T-0091
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: fe5f7d0267e1e680faf6759cb4d926319a735ec6
verdict: pass-with-notes
---

## Verdict

**pass-with-notes.** Nothing blocks this merge or the founder pressing **Add Google** with `sign-in-email-join` off. The add flow, absorbing an empty account, Remove, and the binding hold against every attack I tried. With the flag off, I found no path that adds an identity to the wrong account, moves anything of value, or opens one of the three boundaries.

Two findings (N1, N2) concern only what happens once `sign-in-email-join` is on. They weaken the mitigation R-0012 A3 relies on, and the founder should decide on them **before the flag goes on**. They are not blocking now: the flag stays off, and turning it on is outside this task.

## What I ran (at fe5f7d0, worktree clean apart from this file)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | no output, exit 0 |
| `npx vitest run --project workers` | 29 files, 1096 tests passed |
| `npx vitest run --project smoke` | 125 passed |
| `npx vitest run --config vitest.browser.config.ts` | 18 files, 139 tests passed (includes `account.test.mjs`) |
| `shellcheck scripts/*` | no output, exit 0 |
| `scripts/deploy-guard` | `deploy-guard: ok (2 wrangler config(s))` |
| `scripts/work-check lint` | `work-check: 88 task(s) ok` |

Existing tests: `git diff origin/main...HEAD` on existing test files shows only the documented changes. These are `joined:` added to three `store.signIn` answers, the header's links becoming three, the landing URL `/pages?joined=1` (plus a new assertion on its words), the extra smoke line and the new smoke cases. None is weakened.

## My own attacks

I wrote 23 tests in `workers/api/test/zz-review-t0091.test.ts`, against the real worker, core and D1 store with the same stand-in providers. I deleted the file afterwards (a copy is in `$TMPDIR/spectral-plane/T-0091-review/`). All of these passed (nothing was added, moved or spent) unless the list says otherwise:

**1. Linking CSRF.**
- R1a: the attacker's code and state reach a signed-in victim's callback, cross-site and then with `_hop`, while the victim has no attempt. It is handled as a plain sign-in, the state does not match, and nothing is added to anyone.
- R1b: the victim has an attempt of their own pending, and the attacker's code and state arrive. The answer is `add-failed`, the token endpoint is not called, and nothing is added.
- R1c: the attacker's binding and state cookies are copied into the victim's browser, which is a binding from another session. The answer is `add-failed`, before the code is spent.
- R1d: the victim's spent attempt cookies are replayed in the attacker's signed-in browser. The answer is `add-failed`.
- R1e: the hop page is hit twice. Neither visit sets a cookie or spends the code. A cross-site `_hop=1` without a session gives `/?signin=failed` and spends nothing.
- R1g: a made-up binding with a matching state cookie and the session is refused before the code is spent.
- R1f: the reverse direction. The attacker starts Add in his own session, and the victim's browser completes the Google consent for the attacker's URL. Nothing reaches the attacker's account, and the victim's Google identity is stored nowhere.
- One residual case is inherent to OAuth and not new: if the victim hands the attacker the callback URL with its code, the attacker's browser holds the matching state and binding. The plain sign-in flow has the same exposure.

**2. Absorb.**
- R2a: a page is inserted into the account the core planned to absorb, and then `store.addIdentity` is called with that plan. The answer is `refused`: no mark, the identities and the session stay.
- I read the deciding `UPDATE accounts SET absorbed_into …` statement. It re-checks, inside one D1 batch, the absorbed account's artifacts (any state), its `account_keys` (revoked ones included), suspension, the house identity, the survivor's suspension and absorbed state, shared providers, and who holds the identity. Every later statement keys on the mark.
- Other tables that name an owner: `image_fetches.owner` is a rate counter, and images and state slots hang off artifacts. None of them is something held.
- Agents live in KV and are checked only in the core. This is the race documented in result.md, and nothing of value moves because of it.
- R2b: after an absorb, the absorbed account's sessions are gone and its `github_id` is cleared. Its GitHub identity signs in to the survivor, the old query `WHERE github_id = ?` finds only the survivor, and its old session token is refused.
- R2c: the absorbed person's old cookie gets `/account` → `/`.
- R2e: when the person's own empty account is absorbed into a non-empty one whose identity they proved, they get a new session in the survivor and the old account has no sessions.
- R2d: adding to an account that already has that provider is refused. It says "already signs in to a different account" rather than "has", which is reading 3.
- `absorbed_into` is read only by `accountFacts` and by `addIdentity`'s own guards. Nothing follows it to give access.
- The house account is never absorbed (the worker's tests plus my reading of the SQL).

**3. Remove.**
- R3b: another account's session removes only its own way, whatever extra fields it posts, because the account always comes from the session. The victim's form token in the attacker's session gets 403.
- R3d: `GET /account/remove` gives 404. A body over 2048 bytes gets 403 on remove and on add, and add sets no cookie.
- The worker's tests cover the last way, the house identity (core and store alone), other sessions ending, and GitHub removal clearing `github_id` with a later sign-in making a new account. I read the SQL for each.

**4. Joining and the offer.**
- R4c: with the flag off there is no join and no offer.
- The offer is computed only when the flag is on, because `found` is set only then.
- R4a and R4b cover what the offer discloses (see N4).

**5. Routes.**
- All four new POSTs go through `formOf` (exact Origin, form content type, 2048-byte bound) and the core's `readFormSession` (form token).
- The test helper asserts the exact CSP and `no-store` on every response, and `SECURITY_HEADERS` is untouched by the diff.
- R5a: a display name `<img src=x onerror=…>"'&` is escaped on Account. Provider labels come from a fixed table, and `?p=` and `?done=` choose only fixed words.
- The changed source adds no `console.` call. The binding cookie is a hash and contains neither the state nor the token.

**7. Merge with main (icons).**
- The app-design test now covers `/account`, its messages, `/pages?joined=1`, `/pages?offer=google` and the page that sends the person to the provider, and checks for `plus`. `unlink` is asserted in `account-page.test.ts`.
- All suites pass.
- The viewer (`workers/view/src`) is unchanged.

**Migration and rollback.**
- `0012_account_page.sql` only adds a nullable `accounts.absorbed_into` and `identities.notice_dismissed INTEGER NOT NULL DEFAULT 0`, which SQLite allows for `ADD COLUMN`.
- The code before this change never names either column, so applying the migration first is safe.
- After a rollback, the old code still finds every moved identity in its survivor, an absorbed account has no identity or session left to reach, and the old `github_id` lookup points at the survivor.
- `rollback.test.ts` includes 0012.

## Blocking findings

None.

## Findings the founder should decide on before `sign-in-email-join` goes on (not blocking this merge)

**N1. The way that joined by address can hide its own notice from the owner, and can remove the owner's older way.**
- Reproduction (R6a, flag on):
  1. A GitHub account has the hash of `own.er@gmail.com`.
  2. A Google identity with that Gmail joins it.
  3. The **Google** session posts `/account/dismiss provider=google`, and the GitHub session's `/keys` no longer shows "…because its address matched".
  4. The same Google session posts `/account/remove provider=github`, gets `done=removed`, and the owner's sessions end. The owner is locked out unless GitHub is the house identity.
- Why it matters: A3 names the A5 notice and Remove as what limits the residual risk. A5 shows the later notice "at the next sign-in through any older way". The implementation shows it to every session (reading 5) and lets any session dismiss it, so the intruder can dismiss it first.
- Possible fixes, for the founder or executive to choose: record each session's way, and let only a session that came in through an older way see and dismiss the notice. Possibly also refuse a session that came in through an email-added way when it tries to remove the other ways or turn the switch off. The second part is a design choice R-0012 does not make.
- Today the house identity cannot be removed, so the founder's own account cannot be locked out this way.

**N2. "Off for good" can be switched back on, and the removed way then joins again.**
- Reproduction (R3c, flag on): remove a way added by email, so `email_join_off` becomes 1. Press "Turn on" (`done=matching-on`). The same Google identity signing in again joins the account again.
- A5 says the switch is "off for good once a person removes a way that was added by email (or it would join again)". The implementation reads this as "off until you turn it on", and the page's words say only "Removing a way that was added like this turns it off."
- Acceptable if the founder accepts that reading. Otherwise, keep it off, or warn on the Turn on button.

## Suggestions (do not block)

- **N3. With `HOUSE_GITHUB_ID` unset, Remove is shown but always refused as "that is the only way" (R3a).**
  - In `removeIdentity`, `NOT (r.provider = ?3 AND r.subject = ?4)` with NULLs evaluates to NULL, so the `removable` condition is never true.
  - Production sets the var (`wrangler.jsonc`), so this affects only local or dev stacks without it.
  - Fix: `COALESCE(...)`, or `IS` in place of `=`.
- **N4. The offer discloses more than the hosted rule (R4a, R4b), as A5 accepts.**
  - It is shown to a Google identity with a verified non-Gmail address.
  - It names the matching account's provider, including when that account is the house account, and when its owner switched matching off.
  - A5 says "It tells a person who proved an address at one provider that an account with it exists; I accept that", so this follows R-0012.
  - The founder may want no offer for an account that switched matching off.
- **N5. `/pages?offer=github` shows the offer's fixed words on any session, whether or not an account matched (R4d).**
  - Pressing it only adds a way the person proves themselves, so this is low risk, but the words can be made to appear by a link.
- **N6. Absorbing drops any custom limits set on the absorbed row (R2f).** This is harmless while limits are set only by hand.
- On readings 1 to 4 in `result.md` (revoked keys and taken-down pages count as held; when both accounts are empty the signed-in one survives unless the other is the house account; a shared provider is refused with the A6 words; a suspended other account is refused with the same words): each errs toward refusal and is consistent with A6, and I agree with them.
- Reading 5 (the notice everywhere until dismissed) is the cause of N1.
- Reading 7 (a moved identity is relabelled `link` and dated now): it also clears an `email` label, and with it that way's notice. This is only possible for identities of an empty absorbed account.

## What the founder should know before pressing Add Google (flag off)

- The founder's case works in the stand-in run. Signed in with GitHub, Account, **Add Google**, consent at Google. The empty account the earlier Google sign-in made is absorbed (its row stays, marked), and afterwards either button opens the GitHub account.
- If the page answers "That Google account already signs in to a different account here", the Google account holds a page, a key (even a revoked one) or an allowed agent. Nothing has moved; tell the executive.
- The GitHub (house) way cannot be removed. The Google way can.

## What I could not verify

- The real Google and GitHub. Everything ran against stand-ins, including the assumption that the real redirect back from Google arrives with `Sec-Fetch-Site: cross-site` and the meta-refresh hop then carries the `Strict` cookie. The Allow page already relies on the same behaviour.
- D1 in production. I relied on D1 batches being transactions (Cloudflare's documented behaviour, also used by earlier tasks). I could not test concurrent requests in workerd.
- The KV agent-grant race between the core's read and the D1 write. It is documented in result.md, and nothing moves to the wrong person because of it.
- The post-merge deploy smoke.
