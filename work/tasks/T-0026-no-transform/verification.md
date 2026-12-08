---
task: T-0026
reviewer: independent reviewer
verdict: pass-with-notes
---

## Round 2 — `f625d1b` (PR #44)

Reviewed the changes from `30d11b0` and the round 1 blockers. `git diff --check 30d11b0..HEAD` and `git diff --check origin/main...HEAD` were clean. The merge from `origin/main` (`206d2b7`) includes harness changes; the task delta is the smoke, its tests and documentation. Only this verification file is uncommitted in the review worktree. No production deploy or publish.

### Criteria

- **Round 1 blockers closed.** Independent loopback probes changed only the first matching post-gate result, so a retry would have recovered. An SDK miss with old Cache-Control plus ACAO or `Location`, and an unknown link with old Cache-Control plus artifact bytes, all exited 1 on exactly one matching request, with a Cache-Control failure. A first SDK-file 503 followed by a healthy response also exited 1 on one attempt. `scripts/smoke:315–372` has no viewer retry after readiness. A byte change on the first browser-like view with current headers exited 1 once with `the page was altered on the way`.
- **Gate rejects defects; counts consecutive current responses.** It checks forbidden headers in `fetch` (`scripts/smoke:102–131`), then status, exact bytes, and the old or current security header set (`scripts/smoke:291–311`). Starting from two current replies, I sent a third reply with old Cache-Control and either changed UTF-8 bytes, an SDK-only CORP header, or status 206. Each exited 1 immediately on poll three with its corresponding diagnostic. Duplicate Cache-Control (old and new on separate lines) also failed on poll three. I treat “correct” here as the existing smoke contract: status, exact bytes, and required/forbidden headers, not arbitrary protocol/transport headers. See the inherited media-type note below.
- **Timing and rollback.** `vitest run --disableConsoleIntercept --project smoke -t 'r2 real cadence'` probes used the production 3 s cadence and 60 s budget, 450 ms delay on every API and viewer response, and two transient API health 503s. Permanent old Cache-Control exited 1 on gate poll 18, about 60.3 s after the gate's first reply began and 70.7 s end-to-end. A transition after 16 old replies passed in 78.2 s end-to-end (27 viewer calls: 16 old, 3 current, 8 checks). The last five successful `main` deploys took 4, 6, 6, 5 and 6 seconds in their smoke steps (`scripts/agent-gh run view ID --json jobs`, runs `47953919489`, `47953799065`, `47930652082`, `47927028088`, `47910688756`). The new steady-state gate adds three viewer calls and six seconds of sleeps. A stress estimate with *every* request taking five seconds and all guest health retries used is about 231 seconds plus local script overhead: `16 × 5 + 9 × 3` before the gate, 60 seconds of staleness plus `3 × (3 + 5)` for the final streak, and `8 × 5` after it. This is a scenario, not a hard upper bound. The 5-minute step and rollback wiring are unchanged (`.github/workflows/deploy.yml:86–101`); `bash scripts/deploy-rollback.test.sh` passed 32/32, including attempts on both Workers and a partial rollback failure. No production rollback was invoked.
- **Publish key remains API-only.** The deployed-mode loopback curl recorder in `workers/api/smoke-test/smoke.test.mjs:441–488` passed with an actual old-to-new gate transition and no authenticated viewer calls. `scripts/smoke:134–140,229–234` still only adds authentication in the API wrapper, and all gate and post-gate requests use `view_request`.
- **CI:** `TMPDIR=/tmp scripts/ci-local` in the clean scratch clone at `f625d1b` returned `ci-local: PASS`, including 808 Node tests, 45 browser tests and OpenTofu validation; only the opt-in Bash 3.x step was N/A. `scripts/agent-gh pr view 44 --json headRefOid,baseRefName,statusCheckRollup` reported exact head `f625d1b` and two successful `work-check (ubuntu-latest)` checks.
- **Criterion 4 remains open** for the post-merge deploy at `speck.page`.

### Adversarial checks and alignment

The reviewer loopback tests are in the scratch copy under `$TMPDIR/spectral-plane/T-0026/r2.BEYQhJ/probes`; `vitest run --disableConsoleIntercept --project smoke -t 'r2 response probe|sends the key to the API only'` passed 11/11. Four scratch gate mutations were independently killed by the targeted committed tests (Vitest exit 1, two test failures per mutation):

| Planted defect | Targeted test selector (`--project smoke -t`) |
| --- | --- |
| Bypass byte comparison when header set looks old | `old answer with an altered body` |
| Bypass status check when header set looks old | `old answer with status 503` |
| Stop rejecting forbidden headers only on gate requests | `old answer with an ACAO header` |
| Stop resetting the good-response streak on old replies | `opens the gate only after 3 new\|opens the gate after an old answer` |

The single gate preserves the deterministic, fail-closed checks (AP-007/AP-017) without changing the production header definition (AP-003). The documented single post-gate attempt matches the executive's accepted rollback policy.

### Blocking issues

None in the round 2 scope.

### Suggestions

- Narrow “right except” in `workers/view/README.md:143` to the fields the smoke actually validates, and describe 60 seconds as the stale-response cutoff rather than a hard cap on the gate. An old-header poll with the correct bytes but `Content-Type: text/plain` was retried and the smoke passed. R-0003 specifies `text/html; charset=utf-8` and the Worker sends it (`workers/view/src/index.ts:53`). The same scratch probe (`-t 'review compare inherited wrong media-type acceptance'`) returned exit 0 against both round 1 and round 2. Consider pinning the media type in a follow-up; it is not a round 2 regression.

## Round 1 — `30d11b0` (historical verdict: fail)

Reviewed PR #44 at `30d11b0` against `origin/main` (`3248b28`). `git diff --check origin/main...HEAD` was clean, and `git status --short` was empty before review. I used scratch copies for CI and fault injection. No production publish or config change.

## Criteria

1. **Pass — viewer headers and SDK unchanged.** `git diff origin/main...HEAD -- workers/view/src workers/view/assets` shows only the Cache-Control change and its comment. `workers/view/src/index.ts:56–69` sends every generated response, including caught errors and HEAD, through `withSecurityHeaders`; the SDK file return bypasses it. The full `vitest run --project view` passed 344/344 with `TMPDIR=/tmp`. `workers/view/test/view.test.mjs:96–185` checks exact headers for artifact, miss, unsupported methods, robots and fault paths; `workers/view/test/sdk.test.mjs:121–150` checks the original SDK headers and bytes. A scratch run with a long TMPDIR produced one `write EPIPE` in `sdk-only.test.mjs`; the short-path rerun was green.
2. **The two required defects are caught; the stale-handling gate fails.** Unmodified `vitest run --project smoke` passed 236/236. The tests reject a browser-only rewrite with the new Cache-Control, and a persistent old Cache-Control on each of the seven checked viewer responses. `scripts/smoke:265–271,289–319` judges the same response that ended the wait, requiring status 200, the new header set and `cmp` equality, with no body in the rewrite diagnostic. But the PR extends stale waiting to 404 checks without preserving all their fail-closed predicates (see blockers).
3. **Pass — local and GitHub CI green.** `TMPDIR=/tmp scripts/ci-local` in the clean scratch clone ran the default merge check at `30d11b0` and returned `ci-local: PASS`, with 733 Node tests and 45 browser tests passing, OpenTofu validation passing, and only the opt-in Bash 3.x step N/A. `scripts/agent-gh pr view 44 --json headRefOid,baseRefName,statusCheckRollup` reported `30d11b0`, base `main`, and two `work-check (ubuntu-latest)` successes.
4. **Open — post-merge only.** I did not deploy. I reproduced the old behavior with unauthenticated GETs of the public dogfood artifact from the task, using `curl -q` and `cmp` against `work/tasks/T-0024-agent-publish/dogfood.html`. Default curl matched all 2,796 bytes; `Accept: text/html` alone and the exact navigation headers at `scripts/smoke:306–313` each returned HTTP 200, `Cache-Control: no-store`, 3,163 bytes and the Cloudflare beacon. The smoke has a complete HTML document with a body (`scripts/smoke:175–180`); its stand-in injects only on an HTML-accepting GET and before `</body>` (`workers/api/smoke-test/smoke.test.mjs:182–206`). This exercises the observed request trigger locally; whether Cloudflare honors the new value remains open. `.github/workflows/deploy.yml:86–101` still runs the smoke and invokes rollback for both Workers if it fails.

## Adversarial checks

All response probes used the real local Workers behind loopback proxies in the scratch copy. Unless stated otherwise the proxy mutated only the first matching response, with a 30 s stale budget, so an erroneous retry would recover. Reproduce with `vitest run --disableConsoleIntercept --project smoke -t 'reviewer probes|reviewer old origin|reviewer rejects current'` using `reviewer-test-with-probes.mjs` in the reviewer scratch directory (`$TMPDIR/spectral-plane/T-0026/review.ATJBRp`).

| Probe | Smoke result |
| --- | --- |
| Navigation: no Cache-Control | Exit 1, one attempt, `header cache-control is missing or differs` |
| Navigation: old Cache-Control plus missing Referrer-Policy | Exit 1, one attempt, `header referrer-policy is missing or differs` |
| Navigation: old Cache-Control plus 502 | Exit 1, one attempt, `status 502, want 200` |
| Stale navigation; then current header with `é` changed to `e`; then healthy if asked | Exit 1, two attempts, `body differs from the published bytes: the page was altered on the way` |
| Navigation: old Cache-Control, expected status and security headers, unrelated error page masquerading as 200 | Exit 0, two attempts. The old-header body's content is deliberately not checked. A persistent old header cannot pass; the retry must end on a good current response. |
| Only the first HTTP or MCP publish names the old `workers.dev` origin | Exit 1, one attempt each, `unexpected response body` |
| First navigation CSP names the old `workers.dev` origin, with old Cache-Control | Exit 1, one attempt, `header content-security-policy is missing or differs` |
| SDK miss: old Cache-Control plus forbidden ACAO, or plus `Location` (separate trials) | Exit 0, two attempts, `smoke: PASS` in both trials. With the current Cache-Control those same defects exited 1 on the first attempt. |
| Unknown link: old Cache-Control plus the smoke artifact marker in its 404 body | Exit 0, two attempts, `smoke: PASS` |

I also planted defects in the scratch code and ran the targeted Vitest tests:

- Bypassed **only** navigation's byte comparison: `-t 'only the browser-like request gets an altered page'` exited 1; the expected altered-page failure was absent.
- Reverted the Worker to **plain `no-store`**: `--project smoke -t 'passes against both Workers'` exited 1; `--project view -t 'headers'` also exited 1 (`GET /_headers: expected 'no-store' to be 'no-store, no-transform'`).
- Dropped navigation's `Accept`: the browser-only rewrite test exited 1, confirming the modeled trigger is required.
- Forwarded the authentication header to the viewer: `--project smoke -t 'and sends the key to the API only'` exited 1, reporting unexpected `view yes` calls. On unmodified code this test passed; auth is added only by the API `request` wrapper (`scripts/smoke:134–140,229–234`).

## Alignment

One production header definition (AP-003), no change to CSP, SDK assets, infrastructure or workflow. The navigation check and its sanitized, actionable diagnostic support INIT-003 and [AP-007](https://app.notion.com/p/42a104735d7f81c0b624f3eaeadb2909); the mutation tests back the specific detection claim (AP-017). The retry blockers below weaken the existing deterministic guard.

I spot-checked R-0003 §1.5 against Cloudflare's [FAQ](https://developers.cloudflare.com/web-analytics/faq/) (valid HTML), [setup docs](https://developers.cloudflare.com/web-analytics/get-started/) (explicit `public, no-transform` example) and [cache-control docs](https://developers.cloudflare.com/cache/concepts/cache-control/) (edge compression disabled). R-0003 correctly marks the production effect of the proposed combination as an assumption. `infra/MANUAL.md:291–298` describes the domain and DNS, not Web Analytics configuration; no manual change was needed.

## Blocking issues

- **The new retry can hide forbidden headers on a missing SDK path.** `forbidden_headers` exempts `/_sdk/*` from its CORS/SDK-only check (`scripts/smoke:102–108`). The missing SDK check rejects those headers and `Location` only *after* `view_current` returns (`scripts/smoke:365–374`). A 404 with the old cache value and a forbidden header is retried away; the scratch probes above show both ACAO and `Location` being masked. The same response should fail immediately even with the old Cache-Control.
- **The new retry can hide evidence of artifact bytes on an unknown link.** `view_current` receives `-` for that 404, so it can discard a response before the existing body check (`scripts/smoke:289–299,328–332`). A 404 with plain `no-store` and `<p>smoke mcp</p>` passed after a clean retry. This is not the browser-navigation exception. Preserve the existing negative-response checks in stale classification and add first-bad/second-good regressions.

## Suggestions

- Qualify the “otherwise correct” stale claim in `workers/view/README.md:143`. I treated skipping the old navigation body's byte comparison as the requested exception, not as proof that the old page differed *only* by the beacon. The unrelated 200 error-page probe shows the ambiguity: an old-header navigation can discard any body, though no current-header response with wrong bytes passed. Document that limitation explicitly.
