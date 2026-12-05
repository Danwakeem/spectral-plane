---
task: T-0020
reviewer: independent reviewer
verdict: pass-with-notes
---

Reviewed PR #35 at `862143e` against `origin/main` (`82a3041`). `git diff --check origin/main...HEAD` was clean and `git status --short` was empty before review. Tests, mutations, and local browser fixtures ran in scratch copies with a clean environment, an allowlisted tools/stubs PATH (no `say`, `open`, or `osascript`), loopback-only `curl`, and process-group cleanup. No deploy, Cloudflare, or PostHog calls.

## Criteria

1. **Exact SDK files — pass.** `node node_modules/vitest/vitest.mjs run workers/view/test/sdk.test.mjs -t 'publish allows under /_sdk/ only the vendored files'`: **63 passed**. This includes both HTTP and MCP for each of the 151 vendored paths and for unlisted, changed-byte, and dot-segment cases (`workers/view/test/sdk.test.mjs:606–706`). Both code paths import the same generated list (`packages/core/src/sdk.ts:12,114`, `workers/view/src/index.ts:7,19`); `scripts/vendor-sdk:70–77` derives it from the assets being installed. The tests also compare the list with files on disk (`sdk.test.mjs:106–108`). See the boundary notes below.
2. **Decode-limit message — pass.** The same suite asserts the full message for three cases over HTTP and MCP and distinguishes a reference refusal from a decode-limit refusal (`sdk.test.mjs:745–762`, `packages/core/src/capabilities.ts:68–84`). Changing only the wording failed all three message cases.
3. **Successful metadata reads — pass.** `node node_modules/vitest/vitest.mjs run workers/view/test/view.test.mjs -t 'across both publishes and both successful metadata reads'`: **1 passed**. Each read checks success and metadata, then expects no new log line after the two exact publish records (`view.test.mjs:289–331`). Removing any one of the six read assertions failed with “but got 9.” Changing either expected empty log array to a nonempty array failed. Separately, inserting one fixed `logEvent` record into either successful read implementation failed at the corresponding empty-log assertion.
4. **Smoke latency — pass.** `node node_modules/vitest/vitest.mjs run workers/api/smoke-test/smoke.test.mjs -t 'prints how long healthz|times that request'`: **2 passed**. Dropping the line or substituting the guest timing failed. In a separate loopback smoke run, the e2e flag line was followed by `smoke: healthz as e2e took 303 ms (includes flag evaluation)` and the script ended `smoke: PASS`. The probe did not contact PostHog. `scripts/smoke:119–122,162–167` takes curl's total elapsed time and does not gate success on it. `workers/api/src/flags.ts:20` remains at 300 ms; the recommendation to keep it for now is reasonable given the lack of evaluation-only measurements.
5. **R-0003 facts — pass.** `docs/research/R-0003-init003-increment1-design.md:823,871` records the subdomain and closes Q3, with dates and DIS-009. [DIS-009](https://app.notion.com/p/42c104735d7f813eafd5f9812a4f2fed) confirms the founder-approved delete-then-claim, `spectral-plane`, and that per-Worker Editor plus D1 Write sufficed on run `47194292381`. `scripts/agent-gh run view 47194292381 --repo Danwakeem/spectral-plane --json conclusion,attempt,jobs` confirmed success on attempt 2. The decision date, 2026-12-03, is specified by `contract.md:23`; DIS-009 itself is dated 2026-12-04.
6. **CI — pass.** `bash scripts/ci-local --base 82a30418bd5837d4e59780717f08726ee9bc02fc` in the scratch clone exited 0: `ci-local: PASS`, **670** main tests and **43** Chromium tests passed. `scripts/agent-gh pr checks 35 --repo Danwakeem/spectral-plane` returned both `work-check (ubuntu-latest)` checks passing. `scripts/agent-gh run list --branch t-0020-increment1-followups --repo Danwakeem/spectral-plane` returned `completed success` for PR run `47449278105` and push run `47448521274`. `pr view` confirmed head `862143e`.

## Adversarial checks

- Replaced the exact match at `packages/core/src/sdk.ts:175` one edit at a time, running the targeted SDK suite after each. Assertion failures: listed file as prefix **13**, candidate as prefix **4**, case folding **3**, extra percent-decoding **5**, slash collapsing **3**, and no URL path normalization **4**. All exited 1; the baseline exited 0. The prefix and case mutants failed actual HTTP/MCP expectations, not just direct calls to the scanner.
- Extended the permanent core-level byte sweep to both real adapters in scratch. `node review-byte-sweep.mjs`: **114** one-byte replacements (one at each position after `/_sdk/` in `web.js`, `web.css`, and `LICENSE`) refused by both HTTP and MCP.
- Ran `node review-probe.mjs` in the scratch copy: Chromium parsed inert `<script src>` elements and resolved their paths; I passed those paths to the real local viewer. For a quoted URL with a space in a segment eliminated by `..` before `/_sdk/`, adding a space and suffix to the SDK filename was accepted by HTTP (201) and MCP (`isError: false`). Chromium resolved it to `…/web.js%20example`, and the viewer returned **404**, without a redirect or ACAO. A relative `_sdk/…/web.js` resolved under `/a/` and likewise returned **404**. Canonical `…/web.js` published on both and returned **200**.
- The distinction is enforced at serving, not inferred from the scan. `run_worker_first: true` (`workers/view/wrangler.jsonc:11`) puts the viewer in front of assets; an unlisted `/_sdk/` pathname cannot reach `ASSETS.fetch` (`workers/view/src/index.ts:28–36`), is not an artifact route, and gets the viewer's own 404 (`:44–53`). I found no accepted form that could load an unlisted file on that origin.

## Alignment

The changes stay within the INIT-003 follow-ups: one list for serving and publishing, a specific refusal reason through both adapters, fixed-only logging evidence, latency diagnostics with no policy change, and two documented decisions. AP-017 is supported by real local Worker tests and independent mutation runs; AP-024 by release evidence alongside the existing automated checks; AP-025 by keeping this review local and within the no-deploy boundary.

## Blocking issues

None. I interpreted “accepts every vendored path” as acceptance of all listed pathnames, not every spelling that a browser might normalize to one. Per the review brief, acceptance that leads only to a viewer 404 is non-blocking.

## Suggestions

- Document both failure directions of the URL-boundary heuristic (`packages/core/src/sdk.ts:153–165`, `workers/view/README.md:44–50`). In the Chromium probe, the same quoted URL with the space in a removed segment **but no filename suffix** resolved to the exact listed file and returned viewer **200**, yet publish refused it (HTTP **400**, MCP `isError: true`). The analogous spelling without the space published successfully. Recommend canonical root-relative URLs to publishers.
- In the timeout recommendation (`result.md:27–33`), call ~150 ms an observation rather than “typical” unless there are repeated samples. The timeout is twice that observed total, leaving about 150 ms of margin, not twice that much. `scripts/agent-gh run view 47443025632 --repo Danwakeem/spectral-plane --log` confirmed e2e `off` but does not establish the cause.
