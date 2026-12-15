---
task: T-0094
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: dd7b2e5d71441b9943a2f94f781e95820f1ccd7c
verdict: pass-with-notes
---

# Round 3 (at dd7b2e5, the amendment's durable join record; main `3c0fc00` merged)

## Verdict

**pass-with-notes.** The amendment's design holds. I re-ran both earlier attacks: B1's four steps, and B2's race, both by `Promise.all` and in a forced order. I also attacked the new record from every direction the brief names. No sequence I could build lets a held session remove the owner's way, dismiss the notice, turn matching on, make a key or allow an agent inside the 7 days. None of them lets it move or clear the join record either. Each check is in the core, and for remove, matching and dismiss it is in the store's statement too. The add carries the session condition in its statement, which closes B2. With the flag off, no record is written and nothing is held. For the founder's real account the back-fill writes no record. Every suite is green. There are no blocking findings. The notes below are suggestions.

## Attacks tried (my workerd tests)

My tests ran against the real handlers, the D1 store and the stand-in Google and GitHub, with helpers copied from `ask-before-joining.test.ts`. They were in `workers/api/test/zz-review3.test.ts`, which I deleted before the final runs. A copy is at `$TMPDIR/spectral-plane/T-0094/review3/zz-review3.test.ts`. All 10 passed, which means every attack was refused.

| # | Attack | Outcome |
| --- | --- | --- |
| R1 | **B1's four steps.** From the joined session: remove GitHub, remove Google, add Google, remove GitHub. | Remove GitHub gives `done=held`. Remove Google gives `/?signin=way-removed`. With the kept cookie and form token, `POST /account/add/google` gives 403 and the later remove of GitHub gives 403. The account keeps `github:5001:first`, and the record stays (`p=google`, `locked=1`). |
| R2 | **B2 race.** 8 Add Google callbacks plus `remove google`, sent by `Promise.all` with the removal at each of 9 positions, 3 times over (27 runs). | Every run ended with GitHub only. A new Google sign-in makes a separate account. |
| R3 | **B2 in a forced order.** A D1 proxy runs `POST /account/remove provider=google` inside the add callback, after the add's session read and before its 1st…7th later statement. | Triggers 0–2: the remove succeeds and the add answers `done=add-failed`. Trigger 3: the remove succeeds and the add answers `done=has`. Triggers 4–6: the add finished as `already` before the trigger point, so the hook never ran. No `link` Google was ever written. In every case a later Google sign-in could not remove GitHub. |
| R4 | **Sign in again by the joined way**, from three new browsers. | Each new session is held: remove GitHub, key, dismiss and matching-on are all refused. This holds because `viaAt` equals `joinedAt`, and the comparison is strictly-before. |
| R5 | **Move the record.** Matching off and then on from the held session; then remove its own way; then sign in with g-1 and with another Google `g-2` that has the same address. | Matching-on gives `matching-held`. After the removal there is no question and no join (the account is locked). `email_joined_at` is unchanged. The owner's account holds GitHub only. |
| R6, R6b | **A6, absorbing in either direction.** The intruder's own empty account (GitHub 7777) adds the joined Google. The held session adds GitHub 7777 (which has its own empty account) and a fresh GitHub 8888. | The three adds give `refused`, `refused` and `has`. Nothing moves. Remove GitHub is still `held`. While the account has both providers, no absorb is possible: the statement refuses two accounts that share a provider. Identities moved by an absorb are dated now, as `link`, so they would be held anyway. |
| R7 | **NULL via.** A session made as the code before 0014 makes it, on the owner's account, then a join. | It is held (remove Google gives `held`) and sees **no notice**. The owner signs in again by GitHub, is not held, sees the notice and removes Google. |
| R8 | **The back-fill on the founder's shape.** GitHub `first`, Google added by hand (`link`), a NULL-via session; the migration's own `UPDATE` run again. | `email_joined_at` stays NULL. Both sessions make a key, turn matching on and remove Google. With a way `added_how='email'` present, the same `UPDATE` writes that way's time and provider. |
| R9 | **Flag off.** | No question, no join, no record. The owner makes keys. A raw `POST /account/dismiss` with no record answers 403, where main answers `303 done=dismissed` as a no-op (suggestion S8). |

I also checked these by reading the code:
- **`via_*`.** These are written only by the two `INSERT INTO sessions` statements: sign-in, and an absorb's continued session. The continued session records the identity it proved. No route updates them.
- **`email_joined_*`.** These are written only by the Yes batch, and only when the identity was placed by address in that write. Nothing clears them. A second join needs an account with a provider missing and matching on. After a join, both providers are present. Removing the joined way locks matching. So with two providers the record cannot be moved forward.
- **`mayChangeWays`.** This condition is in every statement of the `removeIdentity` batch, in `setEmailJoinOff` when turning on, and in `dismissNotice`. A race between the core check and the write therefore cannot slip through.
- **Allow.** The check is in the adapter's `/authorize` POST, before the library is called. A held session stays held for the whole window, so there is no race there.
- **Other credentials.** `createAccountKey` is founder-only. No other path makes a key or a grant from a session.

## Brief questions

- **Durable access that outlives the window.** Inside the window: none. A held session cannot make keys or grants. The intruder's own session lasts 30 days, though, and stops being held after 7. At that point it may remove the owner's way. This is the contract's design ("for the first 7 days"), not a defect, but the founder should know that the notice is the only mitigation after day 7.
- **Signing the owner out.** A held session can remove its own way, which ends every session of the account. It can do this **once**. The removal locks matching, so the intruder cannot rejoin, and a new Google sign-in gives a separate account. This is a nuisance, not a lock-out. The owner signs in again and sees the notice: "It has since been removed".
- **Owner in ordinary use.** These are covered by the worker's N1 tests and the new-record tests, which I ran, plus my R7 and R8:
  - an owner whose way predates the join is not held;
  - they see the notice, also after the joined way is removed;
  - they can dismiss it and remove the joined way;
  - they can make keys and allow agents.

  An account with no record behaves as on main: all T-0091 tests in `account-page.test.ts` pass, and my R8 confirms it.
- **Migration 0014.** It is add-only, and every new column is nullable. The old code names none of them, and `rollback.test.ts` passes. The back-fill can mark only accounts that have an `added_how='email'` identity. Such an identity exists only after a join by address, which needs this flag. The flag has never been on, so no account in production can have one. The founder's Google way was added by hand. Both `addIdentity` and an absorb write `link`. So **no record is back-filled and nobody is held** (I proved this by code and by R8; I did not query production). One more point: the founder's existing sessions have NULL via. They would be held only on an account that has a record inside its window.
- **`props: { clientName }`.** It changes no answer. `allow.test.ts` has the allowed agent comment, and the comment reads `via: "oauth"`, `viaName: "Stored"`. That test passed in the full run.

## Checks (worktree at dd7b2e5; my test file deleted; only `verification.md` untracked)

`node_modules/@spectral/{core,api,view}` resolve into this worktree (`readlink -f`).

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | exit 0 |
| `npx vitest run --project workers` | 32 files, 1187 passed. No timeouts. The state test did not need a rerun. |
| `npx vitest run --project smoke` | 144 passed |
| `npx vitest run --project view` | 414 passed |
| `npx vitest run --config vitest.browser.config.ts` | 20 files, 185 passed, on the first run |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `scripts/work-check lint` | `92 task(s) ok` |

## Suggestions (do not block)

- **S7. NULL-via sessions see no notice.** They are held, and the owner's sessions from before 0014 last up to 30 days. If the flag goes on soon after the deploy, the founder's existing browser would not show the notice of a join. Either the founder signs in again before the flag goes on, or a NULL-via session could at least show a "sign in again to see account notices" hint.
- **S8. Flag-off deviation.** `POST /account/dismiss` on an account with no record answers 403. Main gave a no-op `303 done=dismissed`. No page offers that button without a notice, so no real client sends it.
- **S9. The Allow check is in the adapter, not the core.** `/authorize` in `app.ts` checks `held`. It would sit better in `mayAllowAgent` (AP-009).
- **S10. Session expiry in the store's hold.** `mayChangeWays` does not check `expires_at` on the session. The core does, so nothing is reachable, but the store's own guard would be complete with it.
- **S11. MANUAL, "how to try it".** For the founder, Google is already on the account, so a Google sign-in finds the identity and never asks. To try the question, the founder needs a second test account with the matching address. Also mention that a Yes session cannot make keys or allow agents for 7 days.
- From earlier rounds: S3 and S4 still stand.

## Not verified

- The real Google and GitHub (stand-ins only).
- Real D1 concurrency. In workerd, batches are serialized.
- Production data: I did not query D1. The back-fill conclusion rests on the code paths that write `added_how`.
- The post-merge deploy smoke.

## Is `sign-in-email-join` fit to turn on for a one-user service?

It is safe to turn on now. The hold is sound, and for the founder's account it is moot: the account already has both GitHub and Google, so no join by address can target it. A mailbox intruder signing in with Google would find the identity, or get the rule-4 offer at most. Turning it on changes nothing for the founder, and it also gains nothing until other people arrive with a second provider. Before the first outside user, I would want two things:
1. The founder should know the limit: after 7 days the joined way is a way like any other, so the notice is the real defence.
2. Ideally, an out-of-band signal to the older way when a join happens.

If the founder sees no value in matching by address, the contract's fallback (drop matching; Account → Add already links two sign-ins) remains the simplest option.

Scratch: `$TMPDIR/spectral-plane/T-0094/review3/` holds my test file and a copy of the round-2 report. Remove it with `scripts/clean-scratch T-0094` at close-out.


# Round 2 (at c2d6bad, fail)

The front matter of round 2 was `reviewed_head: c2d6badc9292c5e1bc1b89c06760c9df27ab2e50`, `verdict: fail`, `model: claude-opus-5-5`. Its text follows unchanged.

## Verdict

**fail**, on one new finding (B2), which is the same takeover as B1 reached through a race. The fix closes B1 as it was reported: the four steps, run one after another, now stop at step 2. But ending the session does not stop a request that the session already has in flight. An Account → Add Google callback that read the session before the removal still writes after it. With that, the joined way ends up as a plain `link` way dated now. A fresh Google sign-in then removes the owner's GitHub inside the 7 days. I won this race 8 times out of 8 in workerd, with plain concurrent requests and no hooks. It is the takeover N1 exists to prevent, so it blocks. Nothing is exposed in production: `sign-in-email-join` is off, and with it off nothing is joined or held.

The fix is one condition in one statement (see B2). Everything else in the diff holds.

## Blocking finding

**B2. An add that is in flight survives the end of its session: a joined way can re-add itself as `link` and then remove the owner's way inside the window.**

`finishAddWay` → `addWay` → `checkAddWay` reads the session (`readSession`) and then, in separate D1 calls, reads `accountFacts` and `identityOwner`. Then it writes with `store.addIdentity`. Statement 1 of `addIdentity` (the plain add, `added_how = 'link'`) checks the account, the provider and the identity, but **not that the session that began the add still exists**. `removeWay` deletes the session in its own batch. A remove that commits between the add's session read and its writes leaves the add free to finish.

Steps, as an intruder who said Yes (flag on; GitHub is one day older):
1. From the joined Google session, start Account → Add Google several times (`POST /account/add/google`). Each attempt has its own state cookie and binding: the binding ties an attempt to the session, not one attempt per session. Finish each at Google, and keep the callback URLs without opening them.
2. Send `POST /account/remove provider=google` and the add callbacks at the same moment.
   - Callbacks that run before the removal answer `has` or `already` and change nothing, so they cost nothing.
   - Callbacks that run after it fail on the session.
   - One callback that straddles the removal answers `/account?done=added&p=google`.
3. Google is now on the owner's account as `link`, dated now. Signing in with that Google identity finds the identity and gives a session with `via = google`. No way added by address is left, so nothing binds it.
4. `POST /account/remove provider=github` gives `done=removed`. The account, with its pages and keys, now has only the intruder's Google.

Evidence (my workerd tests, against the real handlers and the D1 store, deleted before the final runs; copy in `$TMPDIR/spectral-plane/T-0094/review2/zz-review2.test.ts`):
- **R8** (no hooks). One remove google plus six add-google callbacks, sent together with `Promise.all`, with the remove placed at each of 8 positions. Every run ended with identities `[github first, google link]`: one callback answered `added`, the remove answered `/?signin=way-removed`, and the rest answered `has`.
- **R7** (a D1 proxy that runs the remove just before the add's `accountFacts` batch). The remove answered `/?signin=way-removed`, then the add answered `/account?done=added&p=google`. A new Google sign-in got 200 and a session on the owner's account. `removeFrom(github)` then answered `/account?done=removed&p=github`, leaving identities `["google"]`.

The result.md argument "step 3 has no session to run in" holds for a request started after the removal, but not for one started before it. On the second question of the brief: ending the session is enough with two providers **only if every write a session can start re-checks, in its own statement, that the session still exists**. I checked the other writes a joined session can start that bear on the ways:
- A concurrent remove of GitHub ends as `last` or `held`.
- Dismiss is refused to the joined way.
- Turning matching on is locked by the removal, and would not help anyway.

So the add is the only one I found.

Suggested fix (the worker's call): in `addIdentity`, make statement 1 (and the absorb mark, statement 2, for symmetry) require the session that started the add, for example `AND EXISTS (SELECT 1 FROM sessions s WHERE s.fingerprint = ?N AND s.account_id = <the session's account> AND s.expires_at > ?4)`, with the fingerprint passed from `addWay`. D1 runs the two batches one after the other, so the remove and the add can no longer interleave. Add R8 (or a deterministic version like R7) as a regression test. A durable `email_joined_at` would also close it, but it is not needed.

## What else I checked in the fix (all held)

**B1 as reported, and its variants** (my tests R1 to R6, all passed):
- **R1, the four steps.** Removing GitHub gives `held`. Removing Google gives `/?signin=way-removed` with `__Host-session` cleared. Adding Google with the kept cookie fails, and so does a remove posted with the kept cookie and form token (403). The account keeps `["github"]`, and no session is left.
- **R2, two browsers signed in by the joined way.** One removes Google. The other's remove of GitHub, with its own form token, gets 403.
- **R3, sign out and in again by Google.** Still `held`. Removing Google signs it out.
- **R4, racing remove GitHub with remove Google** from the same joined session. GitHub is never removed: the core's hold check refuses it, or the store's "another remains" check answers `last`.
- **R5, the joined way removes itself, then signs in by Google again.** No question; a separate account (matching is locked). Account → Add GitHub of the owner's identity from there, with the owner's account holding a key, answers `absorbed`, not `refused`. The intruder's empty account is absorbed into the owner's (A6). Only someone who can prove the owner's GitHub can get there, so this is A6 as designed, not a finding. The brief expected `refused`, which is the answer only when both accounts hold something.
- **R6, a session with `via_provider` NULL.** Removing GitHub gives `held`. Removing Google gives `removed`, and the session stays (its `via` is not Google). Removing GitHub after that gives `last`. Only the code before 0013 made such sessions; both `INSERT INTO sessions` now write `via_provider`, so an intruder cannot get one.

**T-0091 in ordinary use (brief point 2).** `ownWay` is `session.via === provider`. When the owner, signed in by GitHub, removes Google, they land on `/account?done=removed&p=google` and stay signed in (the existing tests and my R6). The last way still answers `last`. Every T-0091 test passes unchanged. The rule also applies with the flag off, as intended. Removing your own way is a sign-out, and the page says why: "You removed the way you signed in by, so this browser was signed out too." The account's other sessions end, as they did before.

**S1 and S2 (second half).**
- The hold filter is `j.provider !== way.provider && way.createdAt <= j.createdAt`. Equal times hold, and the joined way never holds itself. The worker's S1 test passes.
- The "This question is closed" page now sends `noJoin()`; the worker's "cannot be answered twice" test asserts it.

**The executive's addition (brief point 4).**
- `props: clientName === "" ? {} : { clientName }`, where `clientName = details.clientName.trim().slice(0, 60)`. That is the same value already stored in `metadata`, so it is a string of at most 60 UTF-16 units and can carry nothing else.
- Nothing reads `props`. `tokenLookup.findGrant` returns only `userId` and `clientId`, there is no `tokenExchangeCallback`, and props are not part of any response body. Every existing answer is unchanged, and `allow.test.ts` passes.
- The name is shown in two places, and both escape it: the Allow page uses `esc(cut(details.clientName, …))`, and Keys → "Agents you allowed" uses `esc(agent.name)`, from metadata.
- A minor point: `.slice` can cut a surrogate pair in half. That is harmless.

**Flag off (brief point 5).** The diff does not touch the flag gate or the sign-in path. Its only effects with the flag off are:
- the sign-out when you remove your own way (intended);
- `noJoin()` on the closed page;
- the `<=` comparison, which needs a way added by address and so does nothing with the flag off.

Round 1's flag-off comparison with main otherwise stands.

## Checks (worktree at c2d6bad, my tests deleted, only `verification.md` untracked)

`node_modules/@spectral/{api,core,view}` resolve into this worktree (`readlink -f`).

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | exit 0 |
| `npx vitest run --project workers` | 31 files, 1146 passed |
| `npx vitest run --project smoke` | 1 file, 135 passed |
| `npx vitest run --project view` | 13 files, 414 passed |
| `npx vitest run --config vitest.browser.config.ts` | 19 files, 171 passed. The first run had 1 failure that I did not capture. Two reruns passed 171/171, so it looks flaky; I did not pin it to this diff. |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `scripts/work-check lint` | `91 task(s) ok` |

## Suggestions (do not block)

- **S5.** A joined-way session can create publish keys and allow agents (OAuth grants) while it is signed in, and those outlive its session and its way. Consider, in a later task, revoking what a joined way's sessions created when that way is removed inside the window, or holding key and agent creation for the joined way during the window.
- **S6.** R5 shows that an empty account the intruder holds is absorbed into the owner's account when someone proves the owner's GitHub from it. That is correct, but it is worth a line in the README next to the hold.
- S3 and S4 from round 1 still stand.

Scratch: `$TMPDIR/spectral-plane/T-0094/review2/` holds my test file and a copy of the round-1 report. Remove it with `scripts/clean-scratch T-0094` at close-out.

# Round 1 (at 36228ee, fail)

The front matter of round 1 was `reviewed_head: 36228ee76cec059124bf0ccaf8e27d9e7d699849`, `verdict: fail`. Its text follows unchanged.

### Verdict

**fail**, on one finding (B1). The question, the pending answer, the flag-off path, N2, N3, N5, the migration and the checks are sound, and I could not break the pending answer from another browser, another origin, a replay or an expiry. But N1, the mitigation the task exists to close before `sign-in-email-join` goes on, can be bypassed in three ordinary clicks inside the 7-day window. The session that came in by the joined way can then remove the owner's way and keep the account, with its pages and publish keys. Acceptance criterion 4 and the threat-model line "cannot remove older ways in the window" fail under use by an intruder, which is the use they exist for. It is an account-takeover path, so it blocks. Nothing is exposed in production today: the flag is off, and with it off no join can happen.

The fix looks small (see B1). One re-review round should be enough.

### Worktree and resolution

`node_modules/@spectral/{core,api,view}` are relative links (`../../packages/core`, `../../workers/api`, `../../workers/view`) and resolve to this worktree (`readlink -f` gives `/home/user/spectral-plane/.worktrees/T-0094/packages/core`). The vitest and wrangler configs use paths relative to the config. Third-party packages link to the main checkout's `node_modules`, and `@modelcontextprotocol/ext-apps` links to the worker's scratch install, as `result.md` says. Nothing needed fixing.

### What I ran (at 36228ee, worktree clean apart from this file)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | exit 0, no output |
| `npx vitest run --project workers` | 31 files, 1143 tests passed |
| `npx vitest run --project smoke` | 1 file, 135 passed |
| `npx vitest run --project view` | 13 files, 414 passed |
| `npx vitest run --config vitest.browser.config.ts` | 19 files, 171 passed (no playwright install) |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `scripts/work-check lint` | `91 task(s) ok` |

My own tests ran against the real handlers and the D1 store in workerd, through the same stand-in Google and GitHub as `ask-before-joining.test.ts`. They were in `workers/api/test/zz-review.test.ts` and `zz-cmp.test.ts`, and I deleted both before the runs above. A copy is in `$TMPDIR/spectral-plane/T-0094-review/`.

### Blocking finding

**B1. The joined way escapes the 7-day hold: it removes itself, adds itself back by hand, then removes the owner's way. It also keeps a live session after removing its own way.**

`waysOf` (capabilities.ts) finds the hold from the ways the account has now. The session's `via` is matched to a way by provider only. `removeIdentity` ends every session but the remover's. So:

1. The intruder signs in with Google (an address that matches the owner's GitHub) and says Yes. Their session has `via = google`. `POST /account/remove provider=github` gives `done=held`, as designed.
2. `POST /account/remove provider=google` (its own way) gives `done=removed`. All the owner's sessions end. The intruder's session stays and is now of "unknown origin". The only way added by address is gone, so nothing in the window binds it.
3. Account → Add Google with the same Google identity gives `done=added`. The identity no longer exists, so it is a plain `link` way dated now. `via = google` now points at a way not added by address, so there is no hold.
4. `POST /account/remove provider=github` gives `done=removed`.

End state, asserted in my test R1b: the account (same id, the owner's key "owner key" listed on `/keys`) has only the intruder's Google. The owner's browser is sent to `/`. The owner's next GitHub sign-in makes a new, empty account. The notice is gone because its way was removed. All of this happened minutes after the join, well inside the 7 days.

Step 2 alone already matters. The intruder can erase the way and its notice, sign the owner out everywhere, and keep a 30-day session on the owner's account that the Account page does not show. The owner's only trace is that the switch is now locked off.

Reproduction (workerd, `sign-in-email-join` on, helpers from `ask-before-joining.test.ts` plus an `addGoogle(jar, who)` that posts `/account/add/google` and completes the callback):

```ts
const ownerJar = await owner();                       // GitHub 5001, Some.One@Gmail.com
const googleJar = await joinedBrowser();              // Google g-1, same address, answered Yes
/* GitHub made one day earlier */
expect(where(await removeFrom(googleJar, "github"))).toBe("/account?done=held&p=github");
expect(where(await removeFrom(googleJar, "google"))).toBe("/account?done=removed&p=google");
expect(where(await addGoogle(googleJar, WHO))).toBe("/account?done=added&p=google");
expect(where(await removeFrom(googleJar, "github"))).toBe("/account?done=removed&p=github");   // should be held
```

Suggested fix (the worker's call; any one change that closes both halves is enough):
- **End the session that removes the way it came in by** (do not keep `keepFingerprint` when `via` is the removed provider), and say so on the page. The intruder then has no session. A fresh Google sign-in makes its own account, because matching is now locked. Account → Add GitHub from there is refused, because the owner's account is not empty. Add a test of steps 1 to 4 and of the "session survives its own way's removal" half.
- Or record the join on the account (for example `accounts.email_joined_at`, kept after the way is removed), and hold any session whose way is not strictly older than the last join.

### Tried and held

**The pending answer**
- Answers from another browser fail: no cookie gives 403; another pending's cookie with this form token gives 400; this cookie with another question's token gives 400; made-up and short secrets give 400. I confirmed the existing tests and re-ran these. A replay of Yes or No gives 400 and nothing changes. Two Yes answers at once are served once, through `DELETE … RETURNING`. Expired answers give 400 and the row goes. Cross-origin, `null`, sibling `speck.page` and missing-Origin posts give 403, and the question stays open. A wrong content type gives 403.
- Yes is refused when something changed after the question was asked: a second matching account appears, the account gains Google, is suspended, becomes the house account, turns matching off, its address no longer matches, the identity now exists elsewhere, or the flag is off. In each case nothing is joined or made. The store's join statement re-checks the same facts, including `suspended_at`.
- Login CSRF and session fixation: the secret is a `__Host-`, `HttpOnly`, `SameSite=Strict` cookie that another site cannot set. The form token is `SHA-256("join-csrf:"+secret)`. An attacker who reaches the question with their own identity cannot make a victim's browser answer it: the victim has no secret, and the attacker's token is useless without it. The victim cannot inherit the result either: the session is set only on the browser that holds the secret.
- The pending record is not a session: its secret is refused as a session cookie, a form token and a bearer key. Only `SHA-256("join:"+secret)` is stored, along with the keyed address hash that `identities` already holds, never an address. Nothing (identity, account, session) is created before the answer; the snapshot of counts is unchanged.
- Two pendings in one browser: the second sign-in overwrites the cookie, and the earlier record is orphaned until it expires or is cleaned. Two pendings for one identity: the earlier one is deleted when the next is made.
- A No answered after the identity was meanwhile created in another account signs the holder in to that account. That is what a fresh sign-in by the holder would do, so it is not a finding.

**What the question page reveals**
It names only providers from the fixed label map. No address, name, login, id or hash appears (asserted). It appears only after the provider vouched for the address, and only when `sole()` holds, including "the provider runs the mailbox" (`match.hosted || only.hosted`). So it says nothing beyond what A5's rule-4 offer already says to the same person. One small extra oracle: with the flag on, a proven address that matches a *suspended* account is refused as "suspended" (reading 1), which tells the address holder that such an account exists. That is acceptable at this stage.

**No**
No gives the identity its own account and a `join_declined` row. It is not asked again, even after its way is removed and it signs in as a new identity (existing test). An attacker cannot force No on a victim: No needs the victim's own pending secret, which only the victim's browser holds after the victim proved the identity. Even if it could, Account → Add still links by hand, so a forced No would cost nothing.

**N1 (apart from B1)**
- A joined-way session gets no notice and no Dismiss button on `/pages`, `/keys` or `/account`. A raw `POST /account/dismiss` gives 403.
- Inside the window it cannot remove GitHub (`held`), including after signing out and in again by Google (R4), and 1 minute before the 7 days end (R3).
- An older-way session sees and dismisses the notice and removes the joined way.
- Old-code sessions (`via_provider` NULL) are held and see no notice.
- At exactly 7 days the hold ends (`<`). That is fine.
- Equal timestamps (R2): if the older way's `created_at` equals the joined way's, there is no hold, because the comparison is strict. Only a same-millisecond write could produce that, so it is a suggestion, not a block.

**N2**
After the email way is removed, a raw `POST /account/matching on=1` gives `done=matching-locked`, and the core reports `locked`. `artifactStore(env).setEmailJoinOff(id, false)` alone returns `"locked"`, and the row stays `{off: 1, locked: 1}` (R5).

**Flag off compared with main**
I extracted `origin/main` with `git archive` into scratch and ran one identical test in both trees: GitHub with the address, then Google with the same address, then `/pages` and `/account` for both browsers. The two sign-in responses (status, every header, every cookie, body with secrets masked), both `/pages`, the identities and the account count are **identical**. The only differences are:
- The Account page's switch sentence is new wording (it now describes asking). That is expected.
- `POST /auth/join` exists with the flag off: it answers 403 with no cookie, where main has no route. That is harmless, but strictly speaking not byte-for-byte (suggestion S2).

No pending row is written and no `__Host-join` cookie is set (the worker's test and mine).

**Migration 0013 and rollback**
The migration is add-only: two nullable columns and two new tables. The old code's `INSERT INTO sessions` names no `via_provider` and still works (the worker's test inserts such a session and it opens `/pages`). The old code reads neither new table. `email_join_off` is set together with the lock, so the old code also sees matching off. As stated, after a rollback the old code could switch matching on again, and with the flag on it would join silently (the old rule). Keep the flag off during any rollback.

**Routes and pages**
- `POST /auth/join` uses `formOf`: exact Origin, form type, 2 KB.
- Every response in the worker's file and mine carried the fixed CSP and `no-store`. `SECURITY_HEADERS` is unchanged.
- The question page has no `<script>` or `style=`, and all its values are escaped. No address, code, token or hash appears in a page or a cookie.
- No new `logEvent` was added.
- The merge with T-0092 touched only the import block. `mcp.ts` and tool visibility are unchanged, and the view and browser suites are green.

### Judging result.md's readings and the stated limit

- Readings 1, 2, 3, 6, 7, 8 and 9 are reasonable.
- Reading 5 ("older" by `identities.created_at`, strictly) is right in intent, but it is computed from the ways the account has *now*. That is what B1 exploits.
- Reading 4, the residual risk, is stated honestly: the question goes to whoever signs in, so a mailbox intruder says Yes. The notice, the hold and the lock are described as the limits on that case. As built, they are **not real mitigations against the intruder they are meant for**, because of B1. The intruder can delete the noticed way, keep an invisible session, and get around the hold. Once B1 is fixed, they become real but modest:
  - The notice only helps if the owner opens the app within 7 days.
  - The hold only delays.
  - The lock only stops a second join.

### Suggestions (do not block)

- **S1.** Compare the hold with `<=` against the joined way's time, excluding the joined way itself, or break ties by insertion order. That way, equal timestamps never release the hold.
- **S2.** Answer `POST /auth/join` only when the flag is on, or when a `__Host-join` cookie is present, so that flag-off behaviour matches main exactly. Also clear the `__Host-join` cookie on the "This question is closed" page.
- **S3.** In a later task, consider ending all of the joined way's sessions when an older-way session dismisses the notice with "Not me".
- **S4.** Rule 4's `joinCandidates` and the offer still read absorbed accounts. This is harmless, because they have no identities, as the worker noted.

### Should `sign-in-email-join` go on for a one-user service after this merges?

**Not as reviewed.** After B1 is fixed and re-reviewed, it would be acceptable to turn on, but I would still not bother for one user. The founder can link Google to GitHub with Account → Add, which needs no matching at all and has no takeover surface. Matching by address only pays off when people who don't know about Add arrive with a second provider. Before turning it on I would want:
1. The B1 fix, with the four-step test as a regression.
2. Confirmation that the founder's own GitHub primary address is one only they control.
3. Ideally, an email or other out-of-band signal to the owner's older way when a join happens, so the notice does not depend on the owner opening the app within 7 days.

### Not verified

- The real Google and GitHub (stand-ins only).
- Real D1 concurrency.
- The post-merge deploy smoke.
- Whether every browser sends the `Strict` `__Host-join` cookie on the form post after a cross-site redirect chain (the browser tests show Chromium does).

I did not look at the screenshots beyond confirming that they exist.

Scratch: `$TMPDIR/spectral-plane/T-0094-review/` holds the main extraction and my test files. Remove it with `scripts/clean-scratch T-0094-review` at close-out.
