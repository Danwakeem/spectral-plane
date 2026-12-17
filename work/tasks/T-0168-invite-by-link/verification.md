---
task: T-0168
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: b783c864aee6644ee26d68456230433b0ad51ee5
verdict: pass-with-notes
---

# T-0168 verification

One round. The risk is `boundary` (secrets and access). I reviewed `git diff 3ce0a12...b783c86` on branch `t-0168-page-invites`; `3ce0a12176c3de9bed1210aaaddfc69abd23692d` is the merge base with `origin/main`. I read the contract and its threat model before `result.md`. I also read R-0024 §2 "I2" and R-0020 §5.1 (`invites`), §10, S1, S9 and S12. Then I read the whole diff: core, store, migration, `app.ts`, `app-react.ts`, the React files, the smoke and the tests. The only tracked file I changed is this one.

My own probes are a scratch vitest file in the workers project, `zz-review-t0168.test.ts`, with 13 cases. I ran it and then moved it out of the worktree to `$TMPDIR/spectral-plane/T-0168/review/`. It acts as:
- the owner's session;
- a view grantee and an edit grantee, each with a session and a key;
- a stranger's session;
- a person with no display name;
- a signed-out visitor;
- personal keys, the founder key and the house key `test`, over HTTP and MCP.

It compares refusals **as whole answers**: status, every header except `date`, `Set-Cookie`, and the body. The worker's own tests compare status and text only.

## Acceptance criteria

1. **Make, hop, sign in, resume, Accept, comment; no revise or resolve for a viewer; the edit grantee's agent revises: pass.**
   - **Covered by the worker's tests:** `page-invites.test.ts` ("Accept makes the one grant…", "an edit link…") and `allow.test.ts` (resume).
   - **My probes:** a cross-site navigation with no cookie gets the hop page, whose refresh points at the same `/invite/<hex>`. Accept answers 303 to `/pages/<id>`. The grantee then reads `/_api/pages/<id>` with 200. A forged `role=manage` field on Accept is ignored: the grant is the role stored when the link was made.
   - **Browser test:** written, but CI is its check (this session's Chromium is older than CI's).
2. **Used, expired, revoked, unknown, or a maker who no longer manages the page gives the one page: pass.**
   - **Signed in:** my probe compares each case with an unknown link, as whole answers including headers. Each of GET, Accept POST and No thanks POST is identical for:
     - used;
     - expired;
     - taken down by the **founder key** (a case the worker's test lacks);
     - an owner suspended through `/v1/accounts/<id>/suspend`.

     The worker's test covers revoked, archived by the owner, and an owner change.
   - **Signed out:** GET gives the same status, headers and body for a live, used, expired and unknown link and for `0…0`. The only difference is the value of the `__Host-authorize` cookie, which holds that address for the resume. POST gives identical 403s.
   - **Wrong shapes** are all 404 and never an invite page: uppercase hex, 63 or 65 characters, a trailing `/x`, `%2F`, and a percent-encoded first character.
3. **Two accepts at once make one grant: pass.**
   - **Eight accounts at once:** exactly one 303, one grant (`edit`), and `used_by` is that grantee.
   - **Cap of 50 grants:** with 49 grants, two different accounts accept two different live invites at once. Exactly one is accepted, the grant count is 50 and one invite is spent.
4. **Remove ends access on the next request: pass.** After Remove, the grantee's next session read (`/_api/pages/<id>`) is 404. Its key read (`GET /v1/artifacts/<id>`) is 404. MCP `get_artifact` answers `not_found` "no such artifact".
5. **Only the SHA-256 is stored: pass.** I dumped every D1 table after the whole flow (make, open, hop, name, decline, refusals, accept, list, MCP): the secret appears in none. Opening `/invite/<sha256(secret)>` gives the one page, so the stored hash cannot be used as the secret.
6. **The maker's own link spends nothing and says so: pass.** "This is your own invite link", and `used_at` is still NULL. A person who already holds a view grant gets "You already have access" on an edit link. The grant stays view and nothing is spent.
7. **Commands: pass** (below).

## Threat model

1. **The secret leaks: holds.**
   - **Bodies:** the secret appears in exactly these bodies:
     - the make answer;
     - the signed-in offer page;
     - the name-prompt page;
     - the hop page (its own address in a `no-referrer` page).
   - **Referrer policy:** every page that holds the secret in its body or address sends `<meta name="referrer" content="strict-origin">` under the `no-referrer` header, or carries `no-referrer` alone (the signed-out page and the hop).
   - **Headers and cookies:** no `Location`, header or `Set-Cookie` carries it, apart from the signed-out page's `__Host-authorize`. That cookie is HttpOnly, Secure, SameSite=Lax and lasts 600 s, the existing resume pattern. The callback reads it into a same-origin refresh and clears it. It never enters the provider's `state`, which is our own random value (`app.ts:412`).
   - **Everything else:** no `/_api/` or MCP answer and no console call (log, info, warn, error, debug) contains it.
   - **Other properties:**
     - Every page is `no-store`.
     - The secret is `crypto.getRandomValues` over 32 bytes, written as 64 hex characters.
     - It is looked up by its SHA-256 fingerprint, which has a unique index.
     - 45 links made in a row were all distinct.
2. **Someone uses a link they should not: holds.** See criteria 2 and 3. There is no oracle by status, cookie or redirect, signed in or signed out. Only the maker ("own") and an existing grantee ("already") learn more than the one page, and each already has the page.
3. **An invite gives more than was meant: holds.** The role is `view` or `edit` only, chosen when the link is made. A `role` sent with Accept is ignored. The `UPDATE` requires `role IN ('view','edit')`, and `grantRole` accepts nothing else.
4. **A non-manager invites, lists, revokes or removes: holds.**
   - **People:** a view grantee, an edit grantee and a stranger each get the same whole answer for page A as for an unknown id, for all four routes: the form post, `GET …/access`, `revoke-invite` and `remove`.
   - **Page A's ids through page B:** the owner, revoking page A's invite id through page B, and removing page A's viewer handle through page B, gets 404. Nothing changed.
   - **Keys:** a Bearer personal key, the founder key and the house key `test` each get 403 on `GET /_api/pages/<id>/access`, `POST /_api/pages/access/remove` and the form post.
   - **MCP:** `tools/list` has no invite, access or sharing tool.
5. **Cross-site requests: holds.**
   - **Refused writes:** remove, revoke and Accept each answer 403 to each of these, and nothing changed:
     - `Origin: https://evil.example`;
     - `Origin: https://speck.page`;
     - no `Origin`;
     - no form token;
     - a wrong form token.

     A `text/plain` body to `remove` is 403 as well.
   - **A GET never writes:** `GET /invite/<hex>?decision=accept&csrf=…` changes nothing.
   - **The hop** only refreshes to the request's own `/invite/<hex>` path. A query such as `?x=//evil.example` stays a relative path on our own origin. `//evil.example/invite/…`, a trailing `/` and uppercase hex are 404 with no hop. A backslash is the same path, because the URL parser turns it into `/`.
   - **Resume:** `resumeTarget` accepts exactly `^invite=[0-9a-f]{64}$`. `allow.test.ts` covers trailing characters, uppercase, short, `//evil`, a prefix and a newline. Each of those becomes an `/authorize?` query, which is checked again as before.
6. **Removal does not remove: holds.** See criterion 4. The grant is read in the same statement on every request (build 1), so there is no cache.
7. **The lists leak: holds.**
   - The answer's keys are exactly `people`, `invites` and `max`. Each person is exactly `handle`, `name`, `role` and `since`.
   - No account id (the owner's or the grantee's) and no secret or fingerprint appears.
   - `handle` is `authorKeyOf(page, account)`, opaque and different for each page.
   - Grantees and strangers get the unknown answer.
8. **Bounds are dodged: holds.**
   - **Per day:** 66 make requests at once over three pages give exactly 50 made (200), the rest 409, and no page above 20 live.
   - **Expired links:** after a page's 20 live invites are expired, a new one is made.
   - **Grants:** the cap of 50 holds at once (criterion 3).
   - **One statement each:** each bound is counted in the single `INSERT … SELECT` or the conditional `UPDATE`.
9. **Existing behaviour: holds.**
   - **Tests:** the full workers project passes (56 files, 1450 tests).
   - **`rollback.test.ts`:** the only existing expectation changed adds `0025_invites.sql` to the list of migration files, which is required.
   - **Migration:** it creates one new table and one index, and alters nothing. Code deployed before it never names the table.
   - **Account join:** the two new `UPDATE invites` statements are at the end of the same atomic `env.DB.batch`, guarded by `marked`, so earlier result indexes do not move. A test covers them.

## The React app

- **Controls by role:** a grantee gets no Sharing button and no Sharing dialog, which renders only when `manages`. It also gets no visibility switch and no "Open page". A viewer gets no Resolve or Reopen. The loader calls `getAccess` only when `role === "manage"`. The server refuses all of these anyway.
- **No secret or account id in client state:** the link is made by a plain form post to the server page, so the secret never enters React state. `AccessData` holds names, roles, the opaque handle and invite ids.
- **FDN-027:** no `useEffect` and no timers in the diff. `npm run lint:react` passes.

## The worker's choices (result.md)

- **No Copy button:** acceptable. It is the key screen's pattern under `default-src 'none'`.
- **No thanks changes nothing:** acceptable, and safer. A stranger holding the link cannot burn it.
- **A used link reopened by its own user is the one page:** acceptable. It is a strict reading of threat 2, and nothing leaks.
- **Any existing grant says "already have access":** acceptable. Nothing is spent and the role is not raised.
- **Referrer `strict-origin`:** acceptable, and it sends no path. See suggestion 3 for the comment.

## Blocking findings

None.

## Suggestions (not blocking)

1. **The display name is asked for only by the page, not enforced by Accept.** A signed-in person with no display name who posts `decision=accept` directly (bypassing the name prompt) gets 303 and the grant. The owner's list then shows "A person with no name". R-0020 §10 says the screen asks first, and it does, so this is not a boundary.
2. **A link can be made for a public page.** The card's "Sharing…" shows for any published page, and `makePageInvite` does not require `restricted`. Accepting gives a grant, which can be edit, on a public page. That is the owner's own choice and nothing leaks. The contract's story is about private pages, though, so consider limiting Sharing to restricted pages or saying so in the dialog.
3. **The comment on `INVITE_POSTS` is inaccurate** (`app.ts:269`). It says "nothing to others", but `strict-origin` sends the origin, without a path, to other HTTPS sites too. The CSP and the same-origin links mean there is no third-party request today, and the secret is never sent. The wording should say "the origin only".
4. **Opening an invite signed out replaces a pending `__Host-authorize` cookie,** for example an agent's sign-in in progress in the same browser. This is rare and harmless: the agent starts again.
5. **Double-clicking Accept** shows the one page on the second request even though the first succeeded. The worker already noted this.

## Commands

- `npx tsc --noEmit -p .`: exit 0, no output.
- `npx vitest run --project workers` (full): `Test Files 56 passed (56)`, `Tests 1450 passed (1450)`.
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`.
- `npm run lint:react`: exit 0, no output.
- `scripts/work-check lint`: `work-check: 164 task(s) ok`.
- My probe file (not committed): 12 probe cases passed. The 13th is a deliberate failing assertion that only prints the probe notes.
- Browser tests: not run here as proof. CI runs them.
