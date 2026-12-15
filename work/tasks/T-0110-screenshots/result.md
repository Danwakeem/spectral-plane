# T-0110 result

A card on `/next/pages` now shows a picture of the page: our screenshot of the current version, else the page's own `og:image` picture (if it is one of its own `/i/` pictures), else the placeholder. Nothing was called on Cloudflare: no test calls Browser Run, and nothing was deployed, pushed or created.

## What Cloudflare's pages said today (2026-12-15, read before any code)

| Address | What it says | Page date |
| --- | --- | --- |
| `developers.cloudflare.com/browser-rendering/pricing/` (and `/browser-run/pricing/`) | Workers Free: **10 minutes of browser time a day**, 3 concurrent browsers (sessions only). Workers Paid: 10 hours a month, then $0.09 an hour. "Available on Free and Paid plans". No Free overage rate. Nothing about a payment method, enabling the product, or a token permission for a Workers binding. A Quick Action that fails with `waitForTimeout` is not charged. `X-Browser-Ms-Used` is "returned in all Quick Actions" responses. | modified 2026-11-20 |
| `.../browser-rendering/limits/` | Free: 10 minutes a day, 1 REST request every 10 seconds, 1 new session browser every 20 seconds. Over a limit: HTTP `429`; "Browser time limit exceeded for today", access resumes the next UTC day; an optional `Retry-After`. No header reports the remaining time. | modified 2026-12-10 |
| `.../browser-rendering/workers-bindings/` | `"browser": {"binding": "BROWSER"}`; `env.BROWSER.quickAction("screenshot", {url})` returns the image in a `Response`; compatibility date 2026-03-24 or later (ours is 2026-11-01). The page names no token. | read today |
| `.../browser-run/quick-actions/screenshot-endpoint/` | Options: `viewport` (default 1920x1080), `screenshotOptions` (`type` must be jpeg to set `quality`), `gotoOptions` (`waitUntil`, `timeout`). Its text says the timeout maximum is `4500ms` while its example uses 45000. "No API token is needed" through the binding. | read today |
| `@cloudflare/workers-types` 5.20261201.1 (installed) | `quickAction("screenshot", BrowserRunScreenshotOptions): Promise<Response>`; errors are JSON with status 400, 422, 429, 500 or 503; header `X-Browser-Ms-Used` "set when status < 500". | in the repository |

**No stop condition was met:** no way for a Free account to be billed, no step that needs the founder, and the binding shape matches R-0018 §7.5. The pages still do not say in words that a Free account is never billed (it rests on the `429` and the missing Free rate).

## What was built

- **Binding:** `"browser": {"binding": "BROWSER"}` on `spectral-api`. `scripts/deploy-guard` allows a `browser` setting only in exactly that shape, at any depth, and never in the viewer's config; its test has 8 new cases (`EXPECTED_CHECKS` 552 to 560).
- **Migration `0018_screenshots.sql` (add-only):** `versions.screenshot_key`, `versions.own_image` (the id hash of the page's own preview picture; NULL not looked at, '' none), `screenshot_calls`, `screenshot_stops`. **`preview_slot` is left to B3**, as the contract allowed: this task does not need it.
- **Core (`packages/core/src/capabilities.ts`, `own-image.ts`, `store.ts`):** `takeScreenshot`, `catchUpScreenshots`, `readPagePicture`, `SCREENSHOT_CAP` and the `Screenshotter` interface (no platform type). Skipped without a call: a page that is taken down, was made by `e2e`, or has no link kept. The call is counted in D1 **before** it is made, by one `INSERT ... WHERE` that checks the day's stop, 40 calls, 10 per owner and 360,000 ms; 15,000 ms are counted until the reported time (`X-Browser-Ms-Used`) replaces it, and stay if the header is absent. A `429`, or any answer or thrown error that says "limit", writes a stop for that UTC day. A version that ended three calls without a stored picture is not retried by the nightly job.
- **Worker (`workers/api/src/screenshot.ts`, `http.ts`, `mcp.ts`, `index.ts`, `store.ts`, `cleanup.ts`):** after a publish or revise succeeds over HTTP or MCP, `ctx.waitUntil` asks for the screenshot; every failure is swallowed and counted. Options are exactly: the public address `https://speck.page/a/<linkId>`, viewport 1200x630 `deviceScaleFactor` 1, `screenshotOptions` jpeg quality 80 not full page, `gotoOptions` `networkidle2` and 10,000 ms. No html, cookie, header or credential. The nightly cron runs the e2e clean-up, then the catch-up (newest first, inside what is left of the cap), and drops call rows older than 30 days. A stored file is `screenshots/<artifactId>/<version>.jpg`; storing it deletes the file of every other version, and a picture for a version the page has moved past is discarded.
- **Route:** `GET /_api/pages/<artifactId>/picture?v=<version>`. Owner's session only; no session, a made-up session, another account, any request carrying `Authorization`, an unknown id, and a page with no picture yet all return `null` from the adapter, so they get the unknown-route answer byte for byte (tested, status, every header and body). Screenshot: `private, max-age=86400`; the page's own picture: `private, no-cache` (its address does not change when the screenshot arrives). Headers as built files: `default-src 'none'`, `nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: no-referrer`, no CORS, no cookie.
- **Card:** an `<img alt="" loading="lazy">` over the placeholder, `object-fit: cover; object-position: top`, in the 1200/630 box; `onError` hides it for that version. The list's JSON is unchanged (an existing test pins its keys), so the card asks for the picture and the route's "unknown" answer is the fallback.
- **Archived page:** the owner's card keeps its stored picture. Nothing new is served on `speck.page`; `workers/view` product code is untouched.
- **Stand-in:** `workers/api/test/browser-standin.ts` (fixed JPEG, reports `X-Browser-Ms-Used`, can answer 429 or throw). **Tests and local runs never get the real binding:** with the `browser` block, Miniflare downloads and starts a local Chrome (seen once, in the first run: "Downloading browser"; that cache was removed). So `vitest.config.ts` and the browser tests' `startStack` run the API on a git-ignored copy of its config without the binding (`workers/view/test/api-test-config.mjs` writes `workers/api/wrangler.test.jsonc`). Local `wrangler dev` on the real config would start a local Chrome if a page were published: use the stand-in or that copy.
- **Smoke:** one step, `app react: a page's picture with no session, or for an id nobody has`: the unknown answer, byte for byte, for the e2e page's id and for an id nobody has. **The smoke takes no screenshot and does not depend on one** (e2e pages are never shot, so a deploy spends nothing of the day's allowance). It does not send the e2e key to the app (an existing test pins that the key goes to the API only); the key case is in the workerd tests. Passing case and two failing harness mutations (answers without a session; not the unknown route's bytes) in `smoke.test.mjs`.
- **Docs:** `workers/api/README.md` (new section and the config table row), `infra/MANUAL.md` ("Browser Run": the founder's plan check of 2026-12-15 "the Cloudflare account is on Workers Free", what the pages said, and the condition that on any plan change the cap is judged again).

## Rebased on main after T-0109 (flags removed), and the spacing fix

Rebuilt on `t-0110-clean` (main 3513d1f): the three conflicts (`scripts/smoke`, `workers/api/README.md`, `mcp.ts`) are resolved on main's side with my additions kept; my tests and the browser fixture no longer touch flags (no `resetFlags`, no PostHog stub, no `posthogToken`).

**Spacing (design fix).** Workers Free allows one Quick Action every 10 seconds, so a burst of publishes must not end the day:
- Before a call, the same `INSERT ... WHERE` that counts the cap also requires that **no call was recorded in the last 10 seconds, whoever it was for** (exactly 10 seconds is allowed). If one was, nothing is written, no call is made, nothing sleeps, and the page keeps no screenshot (outcome `too_soon`; it is not counted as a try). The nightly job takes it later.
- Only a 429 or limit answer about the daily browser time ends the UTC day. A 429 (or thrown error) whose words are about the request rate (error 2001 / "Rate limit exceeded", and not "browser time", "today" or "daily") makes outcome `rate_limited`, counts the call, and does not stop the day. **The two 429s cannot be told apart for certain from what the pages say** (the binding's error body is typed but not seen): a 429 whose words say neither keeps "any 429 ends the day".
- **The nightly catch-up keeps the same spacing and uses one clock for the run, so it realistically shoots about one page a night** (the newest without a picture); the rest wait for later nights, newest first. With the daily cron that is about 30 pages a month, which is slow for a backlog but enough for a person publishing a few pages a day: a publish makes its own call when the last one is over 10 seconds old, and the night takes one of those the burst skipped. Raised by a second cron time, below.
- Tests (workerd): many pages at the same instant make one call and 24 are `too_soon` with no stop; 5 s and 9.999 s after a call is too soon, 10 s is allowed; a burst of three HTTP publishes makes one call, no stop, and the next night shoots the next; the rate-limit 429 (HTTP answer and thrown) does not stop the day; a bare 429 and the daily 429 do. Removing the spacing condition fails 4 tests.

## Second cron time, every 10 minutes (coordinator's follow-up)

- `workers/api/wrangler.jsonc`: `triggers.crons` is now `["17 3 * * *", "*/10 * * * *"]`. `scheduled` tells them apart by `controller.cron` (`FREQUENT_CRON` in `screenshot.ts`; a non-handler export from `index.ts` stops workerd from starting): the frequent time only calls `catchUpOneScreenshot`; every other time does what it did (clean-up, then the nightly catch-up).
- A frequent run takes at most one version with no screenshot (newest first), inside the same cap, per-owner limit, 3-try limit and 10-second spacing; at most 40 a day by our cap, which is what the day's Browser Run time allows. The candidate query itself includes the day stop and the day's call count, so a run with nothing to shoot, a stopped day or a full day is that one query and returns. It does not record the page's own picture (the nightly run and publishes do).
- **Docs check (2026-12-15):** Cloudflare's limits page: "Number of Cron Triggers per account | 5 | 1,000" (Free | Paid), so 2 is within Free (no other cron is in this repo; other Workers on the account were not looked at). The pricing page lists no separate price for Cron Triggers: a run counts as a Worker invocation, and Free has no overage billing. The cron page itself says nothing on Free cost. Judged free; if the founder knows of other crons on the account, 5 is the bound.
- `infra/` and `scripts/deploy-guard`/`deploy-preflight` do not mention crons, so nothing there changes; `infra/MANUAL.md` lists none.
- Tests (`screenshots.test.ts`): one call a run, newest first, no clean-up on the frequent time while the nightly time still cleans; no call with the day stopped or full; the 10-second spacing holds.

## Commands (in the worktree, final commit of the code)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npm run lint:react` | clean |
| `npm run build:app` | pass |
| `npx vitest run --project workers` | 39 files, 1151 tests pass, on main 951131c (T-0111) |
| `npx vitest run --project view` | 14 files, 407 pass |
| `npx vitest run --project smoke` | 161 pass |
| `npm run test:browser` (whole suite) | 28 files, 294 pass, 3 skipped (not mine), includes T-0111's `access-account-react.test.mjs` and my 3 in `screenshots.test.mjs` |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 560 pass, 0 fail |
| `scripts/work-check lint` | ok (107 tasks) |

Mutations tried (each failed the tests, then restored): dropping the per-owner limit, the ms limit, the 429 stop, the `Authorization` refusal, and the owner check of the route.

## Existing tests changed (no assertion's meaning changed)

- `workers/api/test/rollback.test.ts`: the list of migrations gets `0018_screenshots.sql`, and the expected columns of `versions` after all migrations get the two new nullable columns (the contract adds them to `versions`).
- `workers/view/test/view.test.mjs` line 241: `INSERT INTO versions VALUES (8 values)` now names its columns (a positional insert breaks with any new column).

## Not verified

- **Nothing was run against real Browser Run.** That the options are accepted as written, that `X-Browser-Ms-Used` is on the binding's answer, how long one screenshot takes, and the JPEG size are unknown until the first real publish. A failure is swallowed, so it shows only as `screenshot_calls.outcome = 'failed'` and a placeholder on the card.
- That the deploy token and the account need nothing for the binding (the pages name nothing). If the first deploy fails on it, the smoke's rollback restores the previous version and the founder acts (see `infra/MANUAL.md`).
- The `gotoOptions.timeout` ceiling (the page's text says 4,500 ms, its example 45,000): 10,000 is R-0018's choice and is untested.
- Free's REST rate limit is one request every 10 seconds: several publishes within seconds can draw a `429`, which by the contract stops the day, and the nightly job picks the rest up the next day. A person publishing in bursts would see placeholders until then.
- A page screenshotted while its public view is sandboxed by the viewer's policy renders as a visitor sees it; whether Browser Run's browser runs its scripts the same way is not checked.
- If the next version's screenshot never succeeds, the previous version's file stays in R2 unserved (the cap bounds how many).
- The browser tests ran on this machine's Chromium, not CI.

## Proposed `AGENTS.md` text (not edited)

Under "Code map" or "Binding rules":

> **Browser Run (screenshots) is the one chargeable product in the code.** The `browser` binding is allowed only as `{"binding": "BROWSER"}` on `spectral-api` (`scripts/deploy-guard`). Every call is counted in D1 before it is made (`SCREENSHOT_CAP`), and the first `429` stops calls for the UTC day. No test, local run or smoke calls it: tests use `workers/api/test/browser-standin.ts` and run the API on a config without the binding (`workers/view/test/api-test-config.mjs`). On any change of the Workers plan, judge the cap again first (`infra/MANUAL.md`, "Browser Run").
