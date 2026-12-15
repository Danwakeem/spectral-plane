---
task: T-0110
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 05164923e1a8eb3d80c1d88d3a4335fd5dc4b4f0
verdict: pass-with-notes
---

# T-0110 verification

Round 1. HEAD 0516492 is one commit on origin/main (951131c). Risk `standard`. I reviewed `git diff origin/main HEAD` against the contract, including its "Amended" bullet: the 10-second spacing and the second cron time. I read the core (`capabilities.ts`, `own-image.ts`, `store.ts` interface), the Worker side (`screenshot.ts`, `store.ts`, `http.ts`, `mcp.ts`, `index.ts`, `app-react.ts`, `cleanup.ts`), the migration, `wrangler.jsonc`, `scripts/deploy-guard` and its test, the smoke step and its harness cases, the test-config copy (`api-test-config.mjs`, `vitest.config.ts`, `stack.mjs`), the card, and the workerd tests. I skimmed the browser test. Nothing blocks. The notes below are suggestions.

## 1. Checks on this head (run by me)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | exit 0 |
| `npm run lint:react` | exit 0, clean |
| `npm run build:app` | built (only Vite's usual chunk-size warning) |
| `npx vitest run --project workers` | 39 files, 1151 passed |
| `npx vitest run --project view` | 14 files, 407 passed |
| `npx vitest run --project smoke` | 1 file, 161 passed |
| `npx vitest run --config vitest.browser.config.ts` | 28 files, 294 passed, 3 skipped (the opt-in screenshot tests, not this task's) |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/work-check lint` | 107 tasks ok |

`git diff origin/main HEAD -- workers/view/src` is empty. After every experiment, `git status --short` showed only this file.

### The tests ran this worktree's code
`node_modules` is a real directory in this worktree. In `workers/api/src/store.ts` `reserveScreenshot`, I replaced the spacing condition `NOT EXISTS (SELECT 1 FROM screenshot_calls WHERE created_at > ?10)` with `?10 IS NOT NULL`. `screenshots.test.ts` then failed 5 tests (the burst, the 10-second rule, two nightly tests, the frequent job). I restored the file with `git checkout --`.

## 2. Charge safety: pass

- **Counted before the call, atomically.** `reserveScreenshot` is one `INSERT … SELECT … WHERE`. It checks the day's stop, 40 calls, 10 calls for the owner, the day's milliseconds below 360,000, and no call in the last 10 seconds, all in the statement that writes the row. D1 runs writes one after another on the primary, so two concurrent publishes cannot both pass. The spacing is the tightest condition: at most one call is reserved in any 10 seconds, however many requests arrive. The test "makes one call when many pages ask at the same moment" runs 25 calls with `Promise.all`: 1 call, 24 `too_soon`. A call is made only when `reserveScreenshot` returned a row id.
- **Overshoot is bounded.** The millisecond check is "sum < 360,000 before the call". One call can go past it, by at most what that call reports. That is far inside Free's 600,000 ms, and Free refuses past its allowance anyway.
- **The day stop holds.** A 429, a `limited` answer, or a thrown error whose words say "limit" or "429" writes `screenshot_stops`, unless the words are only about the request rate (`isRateLimitWords`). The reservation then refuses every call for that UTC day. Tested: the HTTP 429, thrown errors, a 503 that says "limit", a bare 429, and the roll-over at the next day.
- **Every path uses the same gate.** `quickAction` is called only in `browserShooter` (`screenshot.ts`). Only `takeScreenshot` calls the shooter, and it always reserves first. The callers of `takeScreenshot` are HTTP publish/revise (`http.ts` 125/168), MCP `publish_artifact`/`revise_artifact` (`mcp.ts`), the nightly `catchUpScreenshots` and the frequent `catchUpOneScreenshot`. `grep` finds no other publish or revise call site. The app host's `/mcp` goes through the same `handleMcp(request, env, ctx)`. Without the binding, nothing is asked.
- **No other new cost.** I found no other new charge:
  - **The second cron.** It runs 144 times a day. Each run is one candidate query, plus at most one reserved call. That is within Workers Free and D1 Free, which refuse past their limits rather than bill.
  - **R2 storage.** The old file really is deleted. `putScreenshot` deletes every other version's `screenshot_key` file and clears the names. A picture of a version the page has already moved past is deleted right after it is written. The revise test checks this.
  - **Orphans the cap bounds.** One leak remains: when a newer version is never shot, the previous version's file stays. A file can also be left if the R2 put succeeds and the D1 update then throws. Both are bounded by the cap: at most 40 writes a day, each about 100 KB. No other code deletes artifacts besides the e2e clean-up, and e2e pages are never shot.
- **Local runs.** `deploy-guard` allows `browser` only as exactly `{"binding":"BROWSER"}`, and never on the viewer. So `remote: true` cannot slip in. Local `npm run dev` therefore uses a local Chrome, never Browser Run.

## 3. What is rendered: pass

- **Options.** `browserShooter` passes only `url`, `viewport` (1200×630, dsf 1), `gotoOptions` (`networkidle2`, 10,000 ms) and `screenshotOptions` (jpeg, 80, not full page). It sends no html, cookie, header or credential.
- **The address.** The URL is `new URL('/a/<linkId>', VIEW_BASE)`. The `linkId` comes from our own `links` row and is checked against `LINK_ID`.
- **Take-down.** A taken-down or suspended page (`live` false) is `skipped`. The candidate query also excludes it. An existing screenshot stays in R2 and is served only to the owner, through the app. Nothing new is served on `speck.page`: `workers/view/src` has no diff, and the `screenshots/` keys are named by no row the viewer reads.
- **Race.** A take-down can land between the reservation and the call. The browser then gets the viewer's not-found page. That picture is shown only to the owner.

## 4. The picture route: pass

- **Refusals.** `pictureRoute` returns `null` for no cookie, no valid session, any `Authorization` header, another account (`mayActOn`), an unknown id, or no picture yet. `handleReact` turns `null` into the unknown route's answer.
- **Byte for byte.** The workerd test compares status, every header (sorted) and body with the unknown `/_api/pages/<id>/pictures` answer, for 8 kinds of caller. Those include a key together with the owner's session, and the founder key.
- **Other requests.** A non-matching method, uppercase id or HEAD falls to `KNOWN`, which answers unknown.
- **Headers.** The answer has `default-src 'none'`, `nosniff`, `no-referrer`, `CORP same-origin` and a private cache. It sets no cookie and no CORS header. The body is only image bytes: our JPEG, or one of the page's own PNG/JPEG images, checked by `artifact_id` as well as `id_hash`.

## 5. Publish and revise are unaffected: pass

- **After the answer.** The screenshot runs in `ctx.waitUntil`, after the response is built. Every failure is swallowed in `screenshotAfterWrite`, and an error thrown by `context()` is caught as well. Tested: the publish answers without waiting for the browser, and a failing browser changes nothing.
- **`rollback.test.ts`.** The change adds `0018` to the migrations list and the two nullable, no-default columns to the expected `versions` columns. That is the needed update. The test's meaning ("every later column is nullable, no default"; "old code can publish, find, serve, clean up") is kept, and it passes.
- **`view.test.mjs:241`.** The positional INSERT now names its columns, with the same values and the same assertion. Product code already names columns, in `store.ts` 252 and 1033. `grep` found no positional `INSERT INTO versions VALUES` and no `SELECT *` from `versions` in product code.
- **Migration 0018.** It is add-only: two nullable columns and two new tables. It is safe before the deploy and after a rollback, because old code never names them.

## 6. Deploy: will hold

- **`wrangler.jsonc`.** It now has `browser` and the crons `["17 3 * * *", "*/10 * * * *"]`. `deploy-guard` knows the binding (8 new cases).
- **The test-config copy.** `writeApiTestConfig` regenerates `wrangler.test.jsonc` from the real config on every vitest start and every `startStack`. It deletes only the top-level `browser` key, and the copy sits in the same directory, so relative paths hold. It cannot drift silently: it is rewritten each run, and a JSONC comment in the real file would fail `JSON.parse` loudly, as several existing tests already require. The one thing tests cannot catch is a wrong binding name, and `deploy-guard` pins that. CI needs nothing git-ignored: the copy is created by the test run itself, in `work-check.yml` and `test:browser`.
- **The smoke will hold.** Its new step sends no session and only compares with the unknown route. The smoke's own publishes are `e2e`, so `takeScreenshot` returns `skipped` after one D1 read: no screenshot, no allowance spent, no dependence on one. The harness has one passing case and two failing mutations.

## 7. FDN-027: pass

`grep` finds no `setTimeout`, `setInterval`, `useEffect`, `useLayoutEffect` or `useInsertionEffect` in the changed product files. The card uses `useState` and `onError`. The new browser test has no `waitForTimeout` or sleep. `npm run lint:react` is clean.

## Blocking findings

None.

## Suggestions (none needs another round)

1. **The `*/10` cron outlives a rollback.** Cron triggers are script settings, not part of a Worker version. After a failed smoke rolls the code back, the `*/10` trigger stays, and the old `scheduled` runs the whole nightly clean-up every 10 minutes. That clean-up is idempotent and harmless, and it calls no browser. The trigger also stays after a revert, until the next deploy. Worth a line in `infra/MANUAL.md`.
2. **Record why a call failed.** `screenshot_calls` keeps the outcome but not the HTTP status. If Browser Run rejects the options, for example a `gotoOptions.timeout` above a 4,500 ms ceiling, every call shows only `failed`. A nullable `status` column, or the status folded into `outcome`, would make the first production look decisive.
3. **The frequent job can stick on one page.** If the newest unshot page belongs to an owner at their 10-a-day limit, every frequent run that day picks it, gets `capped`, and starves other owners' pages until the nightly run. This does not matter at one user.
4. **Result text.** `result.md` says the frequent run "does not record the page's own picture". `takeScreenshot` does record it when `own_image` is NULL. This is harmless.
5. **Orphan files.** The files listed in §2 could be swept in a later task: list `screenshots/<id>/` and keep only the current `screenshot_key`.

## What to watch on the first production deploy

- The deploy itself: the token and account accept the `browser` binding and the second cron. If not, the rollback runs, and the founder acts as `infra/MANUAL.md` says.
- After the first real publish, `SELECT outcome, ms FROM screenshot_calls ORDER BY id DESC`. Look for `stored`, with `ms` different from 15,000; that means `X-Browser-Ms-Used` is present. A run of `failed` probably means the options were refused, so check the 10,000 ms timeout against the documented ceiling.
- That the `*/10` runs take the shot when a publish's call was `too_soon`. That proves `controller.cron` matches `FREQUENT_CRON`. If it does not match, every 10-minute run does the nightly path, which is still inside the cap.
- Any `screenshot_stops` row on a day with few calls. That would mean a rate-limit 429 was read as the daily one. It is safe, but cards would wait until the next day.
- The founder sees a picture on a new page's card, and the smoke stays green.
