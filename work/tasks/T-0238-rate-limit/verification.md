---
task: T-0238
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: e19033fae10e23a3eb944e506986271d0a382907
verdict: pass
---

# T-0238 verification

## Blocking findings

None. The acceptance criteria hold, nothing that worked before was found broken, and the three boundaries are closed.

## What was checked

- **The hand-resolved merge in `workers/view/src/index.ts` is right.** The host rule still runs first: 150 unknown links on a host that is not ours each got the plain 404 and none was counted, and that host still gets 404 for an address that is past the limit. SDK files are served before the limiter. A live connected domain goes to `siteRoute` and the viewer's own hosts to `route`, both through the limiter. Apart from the limiter, the diff against `main` changes nothing T-0236 served, and its tests pass.
- **Only 404s on link addresses count.** 100 reads of a page that exists and 150 unknown other paths were not counted. On a connected domain, unknown links were refused after 60, with the domain's own security headers. While refused, the home page, `robots.txt`, the icon and the SDK files still answered on both hosts.
- **Fail-open.** With every API binding missing, rejecting, or throwing at once, 250 calls with a key, 80 with a wrong key and 40 sign-ins were answered as before. The viewer uses the same core function; it was run without a binding (its normal test setup), not with a throwing one.
- **Normal use fits.** The whole of `scripts/smoke` passes at 60% of every limit from one address. The app loads card pictures lazily and goes to the home page on the first 401, so an expired session does not keep counting as guesses. A 3 MB MCP request still reaches its handler after the batch check.
- **Identity and secrecy.** Counters use the key id, grant id, label or a hash of the cookie, never the secret. The new code logs nothing, and the viewer's log output in the probe held no address or link. The refusal is the same for a right and a wrong key.
- **`delta`** (used for batches) is in Cloudflare's current documentation, with the "allowed while below the limit" rule the stand-in copies.

## Suggestions (none needs another round)

1. **No test guards the limiter on a connected domain.** Taking `guarded()` off `siteRoute` leaves the `rate-limit` and `sites` view tests passing. The behaviour is right today (probed). This is the line the merge touched, so one short case is worth adding.
2. **No test guards fail-open.** Making a throwing binding refuse requests leaves `rate-limit.test.ts` passing. Also untested: that a block ends after 60 seconds.
3. The viewer's 429 on `/s/…` lacks the `Access-Control-Allow-Origin: *` that every other `/s/` answer has, so a page's script sees a network error, not a 429. Only an address already past the guess limit meets it.
4. Unknown short names on a connected domain (`/some-name`) are not counted. They name public pages listed on its home page, so this is no hole; the README could say so.
5. `scripts/deploy-guard` has no rule about `ratelimits`: it neither refuses nor checks them. A test holds the numbers equal to the core's.
6. `result.md` gives test counts from before the rebase; the current ones are below.

## Not verified

- That Cloudflare accepts the binding on Workers Free and with the deploy token, and how it counts in production. The first deploy shows it. If the upload is refused, the deploy fails; fail-open code does not help with that. The founder approved using the binding (FDN-117, as told to the reviewer; the record was not read).

## Commands and results

On the reviewed commit:

- `npm run check`: passed. `npm run lint:react`: passed.
- `scripts/deploy-guard`: `ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 70 files, 1794 passed.
- `npx vitest run --project view`: 18 files, 472 passed.
- `npx vitest run --project smoke` (alone): 55 passed, 166 s.
- `npx vitest run --config vitest.browser.config.ts app-react`: 12 passed. The other browser tests were not run.

In a scratch copy: 3 probe tests passed. 15 mutations, each run against `rate-limit.test.ts` or the view's `rate-limit` and `sites` tests: 12 caught, 3 survived (suggestions 1 and 2).

## Re-check after the rebase onto #295

Everything above was run on `6c28eef`, before the rebase. The work commit is now `e19033f`, on `main` at `1aaf16a`. `git range-diff` shows one difference in the work commit, the lines around the change in `packages/core/src/index.ts`: `main` added the `page-templates` export where this task adds the `rate-limit` export, and both lines are kept. The contracts commit is identical.

#295 adds templates to the core, their tests, a README section and its task records. It changes no route, adapter, viewer file, config or smoke step, so it does not meet the limiter. For that reason smoke, `lint:react`, the browser tests, the probes and the mutations were not run again.

Run on the rebased branch: `npm run check` passed; `scripts/deploy-guard`: `ok (2 wrangler config(s))`; `npx vitest run --project workers --project view`: 89 files, 2275 passed.

The verdict is still **pass**, with the same suggestions and the same points not verified.
