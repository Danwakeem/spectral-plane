---
task: T-0124
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 0ae163d23c373c875448178f18cb5235d9ff2eac
verdict: pass-with-notes
---

# T-0124 verification

Round 1. Risk `boundary`: what the public viewer serves.

**What I reviewed.** First, commit 7e02704 on `origin/main` 87d8d1c. Then the rebuilt commit 809a2f5 on `origin/main` 748c84d, which already contains T-0125.

**The rebuilt commit is the same patch.** `git range-diff 87d8d1c..7e02704 748c84d..809a2f5` shows only differences of context, plus the two conflicts that were resolved by keeping both sides:
- `workers/api/src/app-react.ts`: the import line has both `authorizeCookie` and T-0125's skeleton imports. The signed-out branch keeps T-0124's redirect with `authorizeCookie("page=…")`. The shell call keeps T-0125's `shell(env, pathname)`.
- `workers/api/test/allow.test.ts`: T-0124's new resume test is kept. The test after it keeps T-0125's title and its skeleton assertion.

All checks below were run on 809a2f5.

**How I tested.** My probes ran as temporary test files: in workerd, through both real Workers (`workers/view/test`), and in Chromium against the browser-test stack. I deleted every probe and reverted every mutation with `git checkout --`. The only change left in the worktree is this file.

## Criteria

1. **Restricted by default: an app address that opens for its owner, and the unknown-link answer on speck.page: met.**
   - A person's key publishes with `visibility:"restricted"` and gets `viewUrl` = `<APP_ORIGIN>/pages/<id>`. The answer holds no `/a/` link on either adapter.
   - **In Chromium**, the address opens for the owner in each case:
     - signed in;
     - clicked on another site (the T-0123 hop);
     - signed out: the person signs in and lands on the page.
   - **The hop and the return cookie together (with T-0125).** My workerd probe sent a cross-site navigation to `/pages/<uuid>` with no cookie. The answer is the hop page with T-0125's neutral skeleton (`sk-plain`, nothing taken from the page), a refresh to the same path, and no cookie. The same-origin follow-up answers `303 /` with exactly one `__Host-authorize` cookie holding `page=<uuid>`. Sign-in then hands back to `/pages/<uuid>`, which is browser-tested. For the owner, the shell's skeleton for `/pages/<uuid>` is the same fixed `plain` shape.
   - **Every speck.page answer for a restricted page.** My probe went through both real Workers. The page had a screenshot, a state slot, a picture and `preview_slot=1`. I compared these routes with a link that never existed, on status, every header and the body bytes:
     - `/a/` with GET and HEAD;
     - `preview.jpg`;
     - `/s/` with GET, POST and OPTIONS.
     All were identical, and a guest write stored nothing.
2. **Made public, served as a page that was never restricted; made restricted again, unknown at once; existing (NULL) pages unchanged: met.**
   - I tested this in workerd at the store and capability level, and in my probe through both Workers.
   - **Through both Workers:**
     - When public, the page and its preview are served, every answer is `no-store, no-transform`, and the preview tags are present.
     - Switched back to restricted, the answers are identical to the never-existing link immediately.
     - Taken down and then switched to public, the page still gives the unknown-link answer.
     - Put back (200), it keeps `restricted` and stays unknown.
   - Once the page is restricted, the screenshot it had while public cannot be reached on speck.page.
   - The viewer has no cache rule to keep a page past a switch. Every answer is `no-store`, and `infra/` has no Cloudflare cache rules.
3. **No key, tool or `/v1` call can make a page public or change the default; another account's restricted page is `not_found` everywhere: met.**
   - **Refused requests.** `visibility:"public"` is refused on both adapters with the same words, and nothing is stored. No route or tool exists to make a page public. A `revise` with `visibility:"public"` saves a new version and leaves the page restricted.
   - **Another account's key gets exactly what an unknown id gets** from each of these:
     - `get`, `read`, `preview`, `revise`, `take_down`, the state routes and `show_page`, which the worker's test covers;
     - `add_comment`, `list_comments`, `preview_page` and `list_artifacts` with a search query, from my probe;
     - `get_artifact` by link, because `findByLink` passes through `mayReach`.
   - **Another signed-in account in the app.** `/_api/pages/<id>` answers 404 with the same body as an unknown id. `/_frame/pages/<id>` answers the same 404 as no session.
   - **The two session writes.** They obey every existing `/_api/` rule. Each of these violations got 403:
     - `text/plain` and form content types;
     - `Sec-Fetch-Site` `same-site` and `none`;
     - Origin `speck.page`;
     - an oversized body;
     - a duplicate JSON key;
     - `Authorization`.
     The worker's test covers no token, a wrong form token, a wrong Origin and another account.
4. **A restricted page gets no screenshot call, and public pages still do; both queries tested: met.**
   - `screenshotCandidates` and `screenshotTargetOf`'s `live` both exclude restricted pages.
   - The stand-in saw no call for a restricted page, and a public page still got one.
   - The 10-minute job (`limit: 1`, newest first) cannot get stuck on a restricted page, because such a page is never a candidate.
5. **Agent-facing words: met.**
   - `publish_artifact` and the server instruction line match R-0020 §7.3, without the organization sentence, which is for B3.
   - "A restricted page has no state…" is in `publish_artifact`, `set_state`, `read_state` and `wait_for_state`.
6. **Existing tests: met, with one acceptable deviation.**
   - Every change to an existing test is setup, or adds to an expected answer:
     - `publicNewPages`, `publicAccount()`, or one `UPDATE accounts SET new_pages='public'` line;
     - the keys `visibility`, `appUrl` and `newPages` added to exact-equality expectations, which makes them stricter;
     - the new migration in `rollback.test.ts`.
   - No assertion is weaker.
   - **The deviation.** `workers/view/test/preview.test.mjs` and `suspension.test.mjs` changed their setup. The contract said these tests would pass with "no change at all". I accept the change, and it does not block:
     - it is setup only, and no assertion changed;
     - the `workers/view` source is untouched;
     - those tests publish with a person's key in order to look at the public link, which the new restricted default would otherwise prevent.
   - `result.md` lists every test file touched.
7. **Commands, on 809a2f5: met.**
   - `npm run check`: clean.
   - `npm run lint:react`: clean.
   - `npx vitest run --project workers`: 45 files, 1264 passed.
   - `--project view`: 15 files, 432 passed.
   - `--project smoke`: 199 passed.
   - `npm run test:browser`: 31 files, 338 passed, 3 skipped. It passed on the first run.
   - `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
   - `scripts/work-check lint`: ok (run after writing this file).
8. **`result.md`: met.** It covers what was built, what was not verified (including why the smoke cannot read a restricted link back), the founder's steps, and the plain note that new pages are restricted from this deploy.

### Every read behind speck.page

**What the viewer calls.** `workers/view/src/index.ts` makes only these RPC calls: `resolvePage`, `resolvePreview`, `resolveImage`, `readState` and `writeState`.

**The store reads behind them carry `visibility IS NULL`:**
- `readLinked`;
- `readLinkedPage`, which also gives the link-preview tags;
- `readLinkedScreenshot`;
- `readLinkedSlots`;
- `isLinkLive`;
- all three places in `changeSlotAsGuest`.

**Queries without the condition, and why that is safe:**
- The extra slot and count queries in `readLinkedSlots` and `changeSlotAsGuest`. They run behind a live check in the same batch, or behind `isLinkLive`, and their results are discarded when that check fails.
- `readImage` (`/i/`). Its pictures keep being served by address, which is the founder's chosen fallback until B2.

### Resume after sign-in

**Only an exact uuid gets through.**
- The cookie is set only after `COMMENT_VIEW` has matched the address.
- `resumeTarget` accepts exactly `page=<lowercase uuid>`.
- Uppercase, `../`, `//evil…`, a trailing `&x=1` and a trailing newline all fall back to today's same-host `/authorize?…` or `/pages`.

**No open redirect, and the cookie is cleared.** There is no open redirect in any form, and sign-in clears the cookie.

### Migration 0021

- Add-only: two nullable `ADD COLUMN` statements.
- The code that runs before this deploy never names these columns. It keeps working, and the pages it writes are public.
- On rollback, see S1.

### Do the tests bite? (23 mutations, workerd)

**Caught by a test (20):**
- The visibility condition removed from each of: `readLinked`, `readLinkedPage`, `readLinkedScreenshot`, `isLinkLive`, `readLinkedSlots`, `screenshotCandidates`, and `screenshotTargetOf`'s `live`.
- A key allowed to ask for public.
- The account default ignored.
- No form token required on either session switch.
- The owner check dropped from `setVisibility`.
- The owner check dropped from `readMyPage`.
- Any value accepted for new pages.
- A restricted page given a speck.page `viewUrl`.
- The resume pattern widened to `.+`, or made case-insensitive and unanchored.
- The signed-out return cookie not set.
- The `Sec-Fetch-Site` rule, or the `Origin` rule, removed from `jsonBody`.

**Not caught (3):** the three conditions inside `changeSlotAsGuest`. They sit behind `isLinkLive`, which is tested. They matter only if a switch lands in the milliseconds between the two statements.

### Used in Chromium

I took screenshots at 1280 px and at 390 px (phone), in light, and Pages also in dark, of:
- the Pages cards, which show the Private and Public badges;
- the page view, with its badge and "Make public…";
- the switch dialog;
- Account → New pages.

They follow the card and badge patterns of `workers/api/DESIGN.md`. See S2.

## Round 2: the shellcheck fix (0ae163d)

CI's shellcheck step failed with SC2015 (`A && B || C`) on the smoke's return-cookie line. Commit 0ae163d is on top of 809a2f5 and the commit that recorded the review. It changes only that line of `scripts/smoke`.

**It checks the same two things as before**, now as two lines that each end in `|| die` with the same message:
- exactly one `Set-Cookie` line;
- that line is `__Host-authorize=<base64url>`.

The old line could also reach `die` when only the first test passed. The new pair fails in exactly the same cases.

**Checks:**
- `shellcheck scripts/smoke`: clean.
- The smoke tests for this step pass on 0ae163d. In "fails on an API with a restricted page whose address leaves no return cookie", the cookie is removed, so the count is 0 and the first line dies with the expected message. The passing run, "passes against both Workers…", and "a restricted page given a public link" also pass.

`git diff 809a2f5 0ae163d` touches nothing else besides this task's `contract.md` status line and this file. The verdict stands.

## Blocking issues

None.

## Suggestions

- **S1 (docs, rollback floor).** `workers/api/README.md` has no rollback floor for this task.
  - **The risk.** Suppose someone rolls the API back by hand past T-0124. The old store queries ignore `visibility`, so every restricted page is served at its link again. That matters for pages switched from public to restricted, because their links are already known.
  - **Why automatic rollback is safe.** Only T-0124's own deploy could roll back past it automatically, and no page can have been switched by then.
  - **The fix.** Add a line like the T-0061 accounts floor.
- **S2 (design).** Account → New pages shows the current choice as a disabled button, which reads as "unavailable" rather than "selected". `aria-pressed` is set. A radio group or a toggle group would read better.
- **S3 (words).** The make-public warning says "Anyone you let edit it changes what they see." These are R-0020 §8.4's words, but in B1 no one else can edit a page yet.
- **S4 (minor).** Opening a page address while signed out replaces the single `__Host-authorize` cookie. If an agent's `/authorize` was waiting for the same sign-in, the person lands on the page instead of Allow. This is harmless: they connect again.
- **S5 (smoke).** The smoke cannot check what a restricted page's link answers on speck.page, because the API never returns that link. `result.md` says so. workerd and Chromium cover it.
- **S6 (agent words).** `revise` answers `live: true` for a restricted page, because `live` means "not taken down". An agent could read it as "public".
- **S7 (docs).** `workers/api/README.md` says a page made public "is taken in the nightly catch-up". The 10-minute job also takes it.

## Not verified

- Real Cloudflare: D1, the speck.page viewer and Browser Run. Everything ran locally with the stand-in.
- A real phone, Safari and Firefox.
- Real GitHub or Google sign-in. I used the stand-in.
