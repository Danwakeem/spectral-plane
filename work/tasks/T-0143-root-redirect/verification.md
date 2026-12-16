---
task: T-0143
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 4c257c3306fc5c146643a85870c68403837a5bf3
verdict: pass-with-notes
---

# T-0143 verification

Risk `boundary` (what the public viewer serves). Three rounds.

How the review went:
- **Round 1** was the full review on 0e0dad9, one commit on the main of that time (branch `t-0143-main`).
- **Round 2** was on 3115005: one commit on main 7637766 (branch `t-0143-final`).
  - I compared the commit's own diff with round 1's. Every product, test and guard file is identical: `workers/view/**`, `workers/api/smoke-test/smoke.test.mjs`, `scripts/deploy-guard` and `scripts/deploy-guard.test.sh`.
  - `contract.md` and `result.md` are also unchanged.
  - The only change is the executive's edit to the root step in `scripts/smoke`: it now waits for 3 redirects in a row.
- **Round 3** was on 4c257c3, the final head (branch `t-0143-final`). Two commits sit on top of 3115005:
  - cbbdf1b commits the round 2 record and sets the contract to `done`.
  - 4c257c3 changes two files and nothing else (`git diff --stat 3115005 4c257c3`):
    - `vitest.config.ts`: the `smoke` project's `testTimeout` goes from 30 000 to 90 000 ms, with the reason written beside it;
    - `result.md`: a new section, "After the first CI runs (executive)".
  - No smoke step, test case or assertion changed. The timing evidence is in "The smoke project's time limit (round 3)" below.

In this round I changed only this file, which is tracked since cbbdf1b. I did not call production, and no check called a Cloudflare service. Scratch files are under `$TMPDIR/spectral-plane/T-0143-review/`.

## The redirect (`workers/view/src/index.ts:190`)

The route is `if (pathname === "/") return new Response(null, { status: 302, headers: { Location: env.APP_ORIGIN + "/" } })`.
- It comes after the 405 answer for methods other than GET and HEAD, and before every other route.
- The answer goes through the usual `withSecurityHeaders`.
- Nothing from the request goes into the target.

I sent raw HTTP/1.1 requests to the local viewer started with the production config.

These answered `302 Location: https://app.speck.page/` with `Cache-Control: no-store, no-transform` and no cookie:
- `/`, `/?x=1`, `/#x` and HEAD `/`;
- the absolute-form request line `GET https://evil.example/`;
- `Host: evil.example:8080` with `X-Forwarded-Host` and `Forwarded` set to evil.example.

`/.`, `/./` and `/..` also redirect, because URL parsing turns them into `/`. They go to the same fixed target, so this is harmless.

These answered 404 with no Location:
- `//evil.example`, `/\evil.example`, `/%2f` and `/%2fevil.example`;
- the absolute-form `http://evil.example//evil.example`;
- `/index.html`, `/a` and `/a/`.

POST, PUT and OPTIONS on `/` answered 405 with no Location. An empty Host answered 400, from workerd itself.

The redirect is not open.

## APP_ORIGIN missing or malformed

I ran the bundled viewer in Miniflare with bad values:

| APP_ORIGIN | Location | What a browser does |
| --- | --- | --- |
| missing | `undefined/` | Relative address: goes to `speck.page/undefined/`, which is a 404 |
| empty | `/` | Redirects the root to itself in a loop |
| `evil.example` | `evil.example/` | Relative address on speck.page |

None of these sends a visitor to another site.

`scripts/deploy-guard` requires `vars.APP_ORIGIN` to be exactly `https://app.speck.page` in both `workers/api/wrangler.jsonc` and `workers/view/wrangler.jsonc`. The guard's test adds four bad values for each Worker: another origin, a trailing slash, `https://speck.page`, and the variable removed. `deploy.yml` deploys those two configs with no `--var` overrides.

## The smoke step (`scripts/smoke`, "viewer root")

**It cannot hang.**
- Each request is capped at the time left in the 60 s window (`gate_limit`).
- `gate_left` stops the script once the window has passed.
- `gate_pause` never sleeps past the window.

**It cannot pass a broken redirect.**
- A 404 resets the count.
- Any answer other than 404 goes straight to three checks: status 302, the full security header set, and `location: https://app.speck.page/`. The address is written out in the script, not read from the Worker. A failed check fails the smoke at once. This covers a 200, a 500, a curl failure (status `none`), a wrong or extra Location, and a missing header.
- A root that stays at 404 fails when the window ends. So does one that keeps switching between 404 and 302.
- After the third 302, `/?x=1` and HEAD `/` must each answer 302 with the same Location.
- `fetch` does not follow redirects (no `-L`) and rejects Set-Cookie.

**It should not fail a healthy deploy.**
- While the old viewer still answers 404, the step waits. Only 3 correct redirects in a row open it, as in the neighbouring viewer steps (T-0026).
- The follow-up checks run only after those 3.

**The test proxy's `redirect: "manual"` weakens nothing.**
- Every redirect that smoke already expected (the app's 302 and 303 answers) goes through the proxy's `node:http` branch, which never followed redirects.
- No API or viewer step expected a redirect before this change.

## Criteria

1. **Opening `https://speck.page/` lands on `https://app.speck.page/`: pass.** I checked this locally with the production config, including the query string being dropped and hostile Host headers. After deploy, the smoke step checks it on production.
2. **No other viewer answer changes: pass.**
   - The change is a single exact-path branch.
   - The 405 answers to other methods are unchanged.
   - The view suite passes, including "a taken-down link answers as an unknown one".
   - My probes of unknown paths, `/a/`, `/a` and `/robots.txt`, and of a live page, answered as before.
3. **Checks pass: pass.**

   | Command | Round 1 (0e0dad9) | Round 2 (3115005) |
   | --- | --- | --- |
   | `npm run check` | exit 0 | exit 0 |
   | `npx vitest run --project view` | 440/440 | 440/440 |
   | `npx vitest run --project smoke --testTimeout=400000` | 205/205 | 204/204 |
   | `scripts/deploy-guard .` | `ok (2 wrangler config(s))` | `ok (2 wrangler config(s))` |
   | `bash scripts/deploy-guard.test.sh` | 583 passed, 0 failed | 583 passed, 0 failed |
   | `shellcheck scripts/*` | no findings | no findings |
   | `scripts/work-check lint` | 135 tasks ok | 140 tasks ok |

   The smoke project has one test fewer in round 2 because of a change already on main (T-0139's small-photo cases), not because of this task.

   Round 3 (4c257c3):
   - `npm run check`: exit 0.
   - `scripts/work-check lint`: 140 tasks ok.
   - `npx vitest run --project smoke`, at the committed 90 s limit with a JSON reporter: 204/204, 653 s.

   The product, `scripts/` and every test file are the same as in round 2, so I did not run the other checks again.

## The smoke project's time limit (round 3)

**Raising the limit is a legitimate budget change. It hides no hang or race.**

Every case starts `scripts/smoke` from the beginning and runs it to a pass or to a failure. Up to 5 cases run at once (`it.concurrent`).

A hang inside smoke stops the script well before 90 s, with its own message:
- each request is capped at 20 s (`curl --max-time 20`);
- each wait for the new version is capped at its stale budget: 60 s by default, 3 s or 30 s in the cases that set it.

The old 30 s limit was in fact shorter than the default 60 s budget. A wait that ran out could therefore show up as a vitest timeout instead of smoke's own message. At 90 s, smoke's own message always comes first.

In the passing cases, the root step's wait opens on its first 3 answers, because the local viewer redirects at once and the retry pause is 0 there. In the happy path the step adds 5 requests (3 in the wait, plus `/?x=1` and HEAD) and no waiting. No case shares state with another: each starts its own smoke process behind its own proxies.

**Per-case times on this machine** (from the JSON report). Load average was about 8 to 11 for most of the run, on 4 CPUs:

| Case | Time |
| --- | --- |
| Slowest: "fails on an API with an icon that sets a cookie, without leaking secrets" | 35.5 s |
| Full pass ("passes against both Workers, runs every step, …") | 27.1 s |
| "waits out two answers from the previous API and viewer" | 15.2 s |
| The three root cases | 3.8 to 4.6 s each |
| Mean of all cases | 14.2 s |

- 12 of the 204 cases took more than 30 s. All 12 are existing cases about the API's icon and the folder list, not the new root cases.
- So the old limit was already too tight on a busy machine, independent of this task.

**90 s is defensible.** It leaves about 2.5 times the slowest case seen here under heavy load, and it is above the 60 s default stale budget. T-0149 will measure the suite and settle the number, as `result.md` says.

`result.md`'s new section matches what I see, and it takes up suggestion 2 below. Its count of 5 added requests in the happy path is correct.

## Findings

None blocking.

## Suggestions

1. **The new wait has no test of its own.** `smoke.test.mjs` has the same three failing cases as round 1, and none of them exercises the wait itself. Two loopback cases would cover it:
   - the first two answers to `/` are 404, then the step passes;
   - `/` always answers 404, and the step fails within `SMOKE_LOCAL_STALE_SECONDS`.
2. **`result.md` describes round 1's smoke step.** Done in round 3: "After the first CI runs (executive)" corrects both points.
   - It says "waits while the previous viewer still answers 404", not "3 redirects in a row".
   - It says the full header set is checked for `/`, `/?x=1` and HEAD `/`. Smoke checks it on GET `/` only. The view tests cover all three.
3. **Defence in depth for APP_ORIGIN** (`workers/view/src/index.ts:190`). The viewer could answer 404 unless `APP_ORIGIN` starts with `https://`. deploy-guard already prevents the bad values, so this is optional.
