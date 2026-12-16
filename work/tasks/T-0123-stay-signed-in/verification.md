---
task: T-0123
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 5583b59032bcab0613827ef30979f1659dc1c7bd
verdict: pass-with-notes
---

# T-0123 verification

Round 1. Risk `boundary`. Reviewed commit 5583b59, one commit on origin/main 462c2e8 (`git merge-base --is-ancestor origin/main HEAD` holds). I read the whole diff (16 files). My probes ran as temporary test files against the real Workers (workerd, and the browser-test stack in Chromium). I also ran one probe against a detached checkout of `origin/main` in my scratch directory. Each temporary file was removed after its run. Every product-code mutation was undone with `git checkout --`. The only change left in the worktree is this file.

## Criteria

1. **Signed in, a link from another origin lands signed in, path and query kept; signed out, today's answers: met.** `stay-signed-in.test.mjs` passed in both clean full runs. It covers `/pages?q=Plan`, `/pages/<id>?thread=abc`, `/account?x=1` and `/`. The signed-out case ends on the home page. **I reproduced the cause myself:** with the one `wantsHop` line in `handleApp` removed, tests 1 and 2 of that file fail (`waitForURL` times out, and the person lands on `/`). With the line back, they pass.
2. **The hop's conditions: met.** Read in `wantsHop` (`workers/api/src/app.ts`). It requires all of: `GET`, no session cookie, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`, `Sec-Fetch-Site` of `cross-site` or `same-site`, and an exact address match. It runs before any account or session is read, so the bytes cannot depend on the visitor.
   - **Target.** The target is `url.pathname + url.search` of the request itself. Every address in the list starts with `/` and a letter, or is exactly `/`, so the refresh URL never starts with `//`.
   - **Path and query probes, in Chromium.** I served refresh tags with these targets: `/next/;url=https://evil.example/`, `/next/,url=//evil.example/`, `/next//evil.example/x`, `/?u=https://evil.example&amp;a=%27b`, `/next/%2F%2Fevil.example` and `/next/%5Cevil.example`. Every one stayed on the same origin, at exactly that path. A follow-up to `/next/<anything>` is a fixed redirect to `/pages`.
   - **Escaping.** The WHATWG URL parser percent-encodes `"`, `<`, `>` and `'` in the query and path. `esc` handles `&`. No markup can be injected into the tag or the link.
   - **No loop.** The follow-up is `same-origin`, which never hops.
   - **`no-store`, no cookie.** Both are tested, and my header probe shows them.
3. **Cookie attributes unchanged; `/_api/` rules and tests unchanged: met.**
   - **Cookie attributes.** I ran the same callback probe on this branch and on `origin/main`. The `Set-Cookie` attributes (`Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Strict`) and every response header are identical. Only the body differs.
   - **Changed test files.** The only existing test file changed is `allow.test.ts` (one assertion, see S3). `git diff --stat origin/main HEAD -- workers/view/src infra` is empty.
4. **Renewal: met.** `extendSession` is one conditional `UPDATE`. It applies only when all of these hold: `expires_at > now`, `expires_at < now + 29 days`, the account is not suspended, and the account has an identity. These are the conditions `findSession` uses, plus the window.
   - **Ended sessions stay ended.** Sign-out, way removal and suspension delete rows. A deleted row matches nothing, so renewal cannot revive it.
   - **Race with sign-out.** The statement is atomic. If it runs before the `DELETE`, the delete still wins. If it runs after, it matches nothing. A renewal `Set-Cookie` that arrives after the clearing cookie leaves a dead token in the browser, and the server refuses it on the next request.
   - **Where it runs.** A cross-site request carries no `Strict` cookie, so another site cannot trigger renewal. `/_frame/`, files and the hop are excluded (tested).
   - **Same-site requests.** A same-site request, for example from a page on speck.page, can trigger renewal for someone already holding a valid cookie. This only extends a live session by up to a day, so it is not a boundary.
5. **Commands: met.**
   - `npm run check`: clean.
   - `npm run lint:react`: clean.
   - `--project workers`: 44 files, 1244 passed.
   - `--project view`: 15 files, 432 passed.
   - `--project smoke`: 196 passed.
   - `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
   - `scripts/work-check lint`: 119 tasks ok.
   - `npm run test:browser`, three runs. Run 1 had 19 failures in `sdk.test.mjs` and `log-guard.test.mjs`, caused by `Address already in use (127.0.0.1:43999)` when the view stack started. That is an environment port collision, not this task's code. Runs 2 and 3: 30 files, 326 passed, 3 skipped, 0 failed (run 3 started 02:37 with only this record uncommitted).
6. **The planet: met.**
   - **No script, no timer.** The page is inline SVG plus CSS in `/app.css`. The SVG uses only presentation attributes and a same-document `<use>`, so the unchanged policy `default-src 'none'; style-src 'self'` allows it.
   - **Headers byte-identical.** My main-against-branch probe shows the headers of the page after sign-in and of the `/authorize` hop are unchanged. The new hop has the same header set.
   - **The Continue link.** It is in the HTML and hidden only by `opacity: 0`, so it stays in the tab order and in the accessibility tree.
   - **Reduced motion** sets `animation: none` (browser-tested).
   - **The look** is browser-tested: centred, no `h1`/`h2`/`button`, opacity 0 then 1, and the dark background.
7. **result.md: met.** It has the reproduction, the `GET` list, the 30-day note, what was not verified and the founder's step.

**The tests bite.** Each mutation below failed at least one test:
- `same-origin` added to `HOP_FROM`: 2 tests.
- Cookie check removed: 1.
- `Sec-Fetch-Dest` check removed: 1.
- `Sec-Fetch-Mode` check removed: 1.
- Method check removed: 1.
- `/pages/.*` instead of `COMMENT_VIEW`: 1.
- `_hop` marker added to the screen hop: 2.
- `expires_at > now` dropped: 1.
- Suspended check dropped: 1.
- Window check dropped: 3, plus 5 in `allow.test.ts`.
- `SESSION_RENEW_WITHIN_SECONDS = SESSION_SECONDS`: 3, plus 5.
- `_frame/` dropped from `NO_RENEWAL`: 1.

One mutation survived the whole workers suite (S1).

## Adversarial checks

**Is every hopped `GET` free of side effects? Yes.** I read `handleApp`, `handleReact` and the React loaders.
- `/` answers a redirect or the static home page.
- `/pages`, `/access`, `/account` and `/pages/<uuid>` answer the shell. Their loaders only `GET` `/_api/session`, `/_api/pages`, `/_api/folders`, `/_api/keys`, `/_api/agents`, `/_api/account`, `/_api/landing`, and the comments and preview routes. None of these writes. `listMyWays` and `checkOffer` only read.
- `/keys` and `/next/…` are fixed redirects.
- The `GET`s that do change state are not on the list: `/auth/<provider>` sets the state cookie, the callbacks sign in, and `/authorize` keeps its own hop. Sign-out, join, key, way and Allow are all `POST`s.
- `?joined=1` and `?offer=` are only shown when the server confirms them for this account. `?done=` and `?p=` choose fixed words (S2).

**A cookie that is present but invalid or expired skips the hop.** That is fine. A `Strict` cookie is never sent cross-site, so on a real cross-site arrival the cookie is always absent. A present cookie means a same-site or same-origin request, which gets today's answer (a dead session gives `303 /`).

**OAuth callbacks and `/authorize` are not in `HOP_ADDRESSES`, and keep their own logic.** A callback's `303` to `/?signin=…` arrives as a cross-site redirect chain. It is hopped once to the same address, with the query kept, and then answered as before.

**Smoke in production.** `app_request` uses curl with explicit `-H` headers and no cookie, and the step comes after the gate that waits for the new version. Cloudflare passes `Sec-Fetch-*` request headers through unchanged. I see no way for the step to fail wrongly in production. Its 6 smoke-test cases (1 passing, 5 failing) all pass.

## Blocking issues

None.

## Suggestions

- **S1 (test gap).** No test covers the guard in `renewed` (`workers/api/src/app.ts`, the `getSetCookie().some(... SESSION ...)` clause). If the guard were removed, a request that already sets a new session cookie and carries an old cookie inside the renewal window would get the old cookie appended after the new one. That could happen on a `POST /auth/join` Yes, which is same-origin and so carries the old cookie. The browser would then keep the old session instead of the new one. With the clause removed, all 1244 workers tests still pass. The code is correct today. Add one workerd test: sign in again or answer the join with an old cookie less than 29 days from its end, and expect exactly one session cookie, the new one.
- **S2.** A cross-site link can now show a signed-in person the fixed notices of `/account?done=added&p=github` ("GitHub was added…") or `/access?done=full`. These are fixed words, with no injection and no state change. Before this task, such a link landed signed out. Consider showing `?done=` only on an arrival from our own pages, or accept it as harmless.
- **S3.** The changed assertion in `allow.test.ts` (no authorize cookie → `/pages`) checks the refresh target, the planet, the link and the absence of `<h1>` and `<script>`. It no longer pins the whole page, so a stray extra link (for example to `/authorize`) would not be caught. That is weaker than before, but the next test in the file covers the target logic. Stronger: compare with `await waitingPage("Signing you in", "/pages", …).text()`, or add `expect(html).not.toContain("/authorize")`.
- **S4.** Renewal adds one D1 statement to every app request that carries a cookie, including each parallel `/_api/` load. It is read-only when nothing matches, so it is fine at this stage and within budget. It could later be skipped for `/_api/` `GET`s other than `/_api/session`.

## Not verified

- Safari, Firefox and in-app browsers (their `Sec-Fetch-*` support, and whether a meta refresh counts as same-site for `Strict` cookies).
- HTTPS on the real hosts, and production D1.
- The planet on a real phone.
- A real screen reader. The link's presence and focusability were judged from the markup and CSS.
