---
task: T-0066
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: d320e2cf4ae898c55bb1ec0102a2af409676e441
verdict: pass-with-notes
---

## Round 1, re-check at d320e2cf4ae898c55bb1ec0102a2af409676e441 (2026-12-13)

`git diff a22a699..d320e2c` changes one line: `shownKey` in `workers/api/src/app.ts` (line 298) now passes `SAME_ORIGIN_POSTS` instead of `""`. This applies Suggestion 1 below, which is now **resolved**. I found nothing else to re-check.

Probe B2 ran in Chromium on the local stack, from a temporary browser test that I removed afterwards. It signed in, made a key and checked the page that shows it:
- **The answer:** `200` with `Cache-Control: no-store`, and the page carries `<meta name="referrer" content="same-origin">`.
- **Links and forms:** every link and every form action on that page points to the app's own origin. There are none to another site.
- **Referrers:** the only `Referer` the browser sent was `<app>/keys`. No referrer contained the key, because the key is in the page body and never in an address.
- **Sign out on that page:** the `POST /auth/sign-out` carried the app's exact `Origin` and got `303` to `/`. Opening `/keys` afterwards led home, so the person was signed out.

Commands at d320e2c:

| Command | Result |
| --- | --- |
| `scripts/deploy-guard` | ok |
| `npx tsc --noEmit -p .` | exit 0 |
| `npx vitest run --project workers` | 20 files, 668/668 |
| `npm run test:browser` | 10 files, 83/83 |
| `scripts/work-check lint` | ok |

The verdict stays **pass-with-notes**, for Suggestions 2 to 5. None of them blocks.

## Round 1 (2026-12-13), at a22a69935600995c53ff92eb5462a7fc34b7bb83

Scope: `git diff origin/main..HEAD` (base f7f6eb4, 15 files), risk class `boundary`. I read the contract before `result.md`, then probed the change in workerd and in Chromium on the local stack, and re-ran every suite.

**No blocking issues.** The three boundaries hold:
- **Publish keys:** only the signed-in person makes a key, and only for their own account. The key leaves the server once, in the body of the make answer. Only its SHA-256 is stored. A minted key has the reach `user:<account>` and nothing more, even when the house account mints it.
- **Take-down:** the founder's take-down now always takes force while a link is live. The owner cannot undo it in any order. Concurrent founder take-downs write one row.
- **What the public viewer serves:** not touched by this change (`workers/view/src` is unchanged).

One contract point is missed and is a visible bug, but no acceptance criterion depends on it (Suggestions, item 1): **Sign out on the page that shows a new key is refused.**

## Acceptance criteria

1. **Pass.** `workers/view/browser-test/keys.test.mjs` passes in Chromium. It signs in, opens Keys from the header, makes "laptop", and checks that the answer is 200, `no-store`, with no cookie and no `Location`. An MCP client given only the address and key parsed from the shown command publishes, and `/pages` lists the page. After a revoke, the same client is refused. A reload does not show the key again. In workerd I also published at exactly `https://app.speck.page/mcp` with only `Authorization: Bearer <key>`: `whoami` answers `{"label":"user:<account>","via":"account-key"}`.
2. **Pass.** `my-keys.test.ts` "allows 5 keys in use…" and the browser test both pass. Probe P1 ran 3 rounds: 4 keys in use, then 8 make requests at once. Each round answered `200` once and `303 /keys?done=full` seven times, and ended with exactly 5 keys in use. The single-statement insert in `store.addAccountKey` holds.
3. **Pass.** Revoking another account's key id, a made-up id, a malformed id, an empty id, a SQL-looking id or my own id in upper case all give the same `303 /keys?done=refused`, and nothing changes (author's test plus my P5). Every forged form was refused with `403` and changed nothing:
   - a missing, `null`, `https://speck.page`, `http://` or look-alike `Origin`;
   - a missing, empty or another session's `csrf`, or the right `csrf` sent after a wrong one;
   - a JSON, text/plain or multipart body, or an oversized body;
   - no cookie, two session cookies, an expired session or a signed-out session;
   - a `Bearer` key instead of a session.
   `GET /keys?name=…&csrf=…` only lists the keys, and `GET /keys/revoke` is `404`.
4. **Pass.** The new `takedown.test.ts` case passes and fails without the store change: I removed the `OR EXISTS (live link)` clause and exactly that test failed. My probe P6 is described below.
5. **Pass.** I checked every place the key could leak:
   - **Log lines:** the console spies and the browser test's Worker log hold no key. The diff adds no `console.*` or `logEvent` call (grep).
   - **Database:** the `account_keys` row holds only a 64-hex fingerprint (P2 dumped the row).
   - **Pages and redirects:** the key is not on `/keys`, `/pages` or any `?done=` page. The answer has no `Set-Cookie` and no `Location`. The key is 52 characters of `[a-z0-9]`, made by `newAccountKey()`, the same function as the founder-made personal keys.
   - **Listing:** `listAccountKeys` selects `id, name, created_at, revoked_at` only, with no fingerprint.
   - **PostHog:** no PostHog property is added.
   - **Tests:** existing tests pass, and none is weakened (next section). The guards and the smoke's own tests pass.
6. **Not checked, founder's** (after deploy).

## Changed existing tests

- **`my-pages.test.ts`:**
  - The empty-list sentence changed as the contract asks.
  - In "escapes a title everywhere it is shown", the allowed tag set gains only `nav`. The page links are still checked one by one, and their count still equals the number of pages. The new check pins the first two hrefs to exactly `/pages` and `/keys`. A title cannot write a `nav` tag, because `<` is escaped and the test already asserts that no `<script`, `<img`, `<b>` or evil `<a` appears. Nothing a title can write is checked less.
- **`workers/view/browser-test/my-pages.test.mjs`:** the same sentence, in two places.
- **`smoke.test.mjs`:** one added expected line and three added failing cases. No existing case changed.

## Threat model, as probed

My probes ran in workerd, from a temporary `workers/api/test/zz-probe.test.ts`, and in Chromium, from a temporary `workers/view/browser-test/zz-probe.test.mjs`. I removed both afterwards.

- **P2, who can mint a key and what it reaches.**
  - **Smuggled account fields:** `accountId`, `account` and `account_id` fields naming account B, sent in A's make form, are ignored. The key lands on A, and B still has no keys.
  - **Founder-only routes:** the minted key gets `404 no such route` from `POST /v1/accounts`, `POST /v1/accounts/<B>/keys`, `POST /v1/accounts/<B>/suspend` and `GET /v1/artifacts?all=true`. The MCP tools `create_account`, `create_account_key` and `suspend_account` refuse it the same way.
  - **Account filter:** with `?account=<B>`, `GET /v1/artifacts` answers `200` with an empty list. That is the existing behaviour for a personal key, and this change does not touch it.
- **P3, the house account.** The house person's session lists an unowned house page. A key minted by that session does not list the page, and its `take_down_artifact` on the page answers `not_found`. `house` is set only for a session (`personOf`), never on a key.
- **P4, browser headers at `/mcp`.** A valid key sent with an `Origin` header to `/mcp` is treated as absent (`unauthorized`). This is the existing `principalOf` rule. The author lists the same open question about Anthropic's custom connector (R-0010 §4.2), and the founder checks it in criterion 6.
- **Suspended account.** The author's test passes: a suspended account makes no key (`403`), its key is refused on `/mcp`, and `/keys` redirects with `303`. `findSession` filters `suspended_at IS NULL`, and suspension deletes the account's sessions.
- **Injection (in Chromium).**
  - I used the name ``x" --header "X: y</pre><b>z</b>`$(id)` ``. It shows as plain text in `<strong>`, and the page still has exactly 2 `<pre>`. The `claude mcp add` command does not contain the name. It holds only the address from `APP_ORIGIN` and the generated key, both escaped.
  - `?done=` only selects from a fixed table (`Object.hasOwn`). `<script>`, `__proto__`, `constructor` and `toString` all render the plain page.
  - The header links are fixed strings.
- **P6, the take-down change.** I started from an open founder row and a live link on a person's page.
  - **8 concurrent founder take-downs:** one `201` and seven `409`. Two founder rows remain (the old one and the new one), and the page is down. No rows pile up.
  - **Owner undo attempts:** the owner's put-back with each row number gives `409` over `/v1`. The app's put-back gives `?done=founder`. The owner's take-down gives `409`. The page stays down.
  - **After the founder's put-back:** it sweeps both founder rows and the page is live. Then a mixed race of 2 owner and 3 founder take-downs at once gave `409, 201, 409, 409, 409`. Exactly one founder row stayed open, the page was down, and no owner put-back succeeded.
- **Smoke under the new rule.** `scripts/smoke`'s take-downs at lines 710 and 944 each meet a live page and expect `201`, and the new rule only adds writes when a link is live. No step expects a take-down `409`. The new step (lines 1085-1097) expects `/keys` with no session to redirect to `/` with `303`, and `POST /keys` with no session or `Origin` to be refused with `403` and a "Refused" body. These are the same router paths that the existing take-down step uses in production (`GET /keys` uses `sessionOf`, then `redirect("/")`; `POST /keys` uses `formOf`, then `refusedPage`), so I expect the step to pass against production.

## Mutation checks (each switched off, then restored from a copy in `$TMPDIR/spectral-plane/T-0066/`; `git status` clean afterwards)

| Mutation | Result |
| --- | --- |
| (a) The `Origin` check in `formOf` removed (`workers/api/src/app.ts:308`) | 2 tests fail: my-keys "a forged form makes nothing…" and my-pages "refuses take-down and put-back without the exact Origin…" |
| (b) The form-token (`csrf`) check in `personOf` removed (`packages/core/src/capabilities.ts:1099`) | 2 tests fail: my-keys "a forged form…" and my-pages "refuses them without the session's form token…" |
| (c) The own-account restriction removed from `store.revokeAccountKey` (`account_id = ?` → always true, `workers/api/src/store.ts:311,315`) | 2 tests fail: my-keys "answers another account's key id… identically" and accounts "refuses a revoked key with 401… leaves the account's other key working" |
| (d) The new `OR EXISTS (live link)` in `store.takeDown` removed | 1 test fails: takedown "the founder's take-down is written when a link is live…" |

## Rules

- **Timers and script:** no `setTimeout` or `setInterval` is added. The app pages hold no `<script>` (the browser test asserts `document.scripts.length === 0`).
- **Escapes:** no `\u` or `\x` escapes in Worker sources.
- **Authorization (AP-009):** it stays in `packages/core`. `listMyKeys`, `makeMyKey` and `revokeMyKey` take the account from the session alone and check the form token there. `app.ts` only parses and renders.
- **Migrations:** none.
- **Founder-only capabilities:** they are unchanged except for the extracted `issueKey`, which keeps the same checks and order.

## Commands (at a22a699)

- `scripts/deploy-guard && scripts/infra-guard`: ok (2 configs), ok
- `shellcheck scripts/*`: exit 0
- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run --project workers`: 20 files, 668/668
- `npx vitest run --project smoke`: 63/63
- `npx vitest run --project view`: 11 files, 397/397
- `npm run test:browser`: 10 files, 83/83
- Probes P1 to P6 (workerd) and B1 (Chromium), and mutations (a) to (d)
- `scripts/work-check lint`: 63 tasks ok (run again after writing this file)

## Suggestions (non-blocking)

1. **(Resolved at d320e2c.)** **Sign out on the page that shows a new key is refused (contract: the referrer meta "on every page with a form").** `shownKey` (`workers/api/src/app.ts:277-300`) passes `""` as `head` (line 298), so the page has no `<meta name="referrer" content="same-origin">`. Its header still holds the Sign out form, and under `Referrer-Policy: no-referrer` Chromium posts it with `Origin: null`.
   - **Reproduction (B1, Chromium):** sign in, make a key, and click **Sign out** on the answer page. The `POST /auth/sign-out` request carries `origin: null` and gets `403` "Refused", and the person stays signed in.
   - **Fix:** pass `SAME_ORIGIN_POSTS` as `html()`'s fifth argument in `shownKey`. The page links to no other site, so no referrer can leave it.
   - This does not block: no acceptance criterion uses Sign out from that page, and Sign out works on `/keys` and `/pages`. Fix it before the founder's check in criterion 6, because a person on a shared computer would expect Sign out to work there.
2. **The list is capped at 100 keys, revoked ones included.** `listAccountKeys` returns the 100 newest keys, and `inUse` is counted from that list. After more than 95 revocations, an older key still in use would drop off the page and could not be revoked there. The store still enforces the limit of 5. Count the keys in use in SQL, or list in-use keys first.
3. **Reloading the key answer makes another key** (after the browser's resubmit warning). The author documents this and the page says not to reload. Accepted for this stage.
4. **The custom connector and `Origin`.** If Anthropic's connector sends `Origin` or `Sec-Fetch-Site`, `principalOf` treats the key as absent (P4). This is already listed in `result.md` and is what the founder checks after deploy (criterion 6).
5. **Before merge:** the T-0065 reviewer's production query still applies. With this fix, such a page can be taken down in any case.
