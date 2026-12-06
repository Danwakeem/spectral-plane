---
task: T-0022
author: worker
---

## Summary

Newly published artifacts now get `https://speck.page/a/<linkId>`, the viewer's CSP names `https://speck.page/_sdk/`, and `scripts/smoke` tests the viewer at `https://speck.page`. No Cloudflare API or dashboard was used, nothing was deployed from this machine, and no DNS record, `.tf`, inventory or `infra-gate` file changed.

## Files changed

| File | Change |
| --- | --- |
| `workers/view/wrangler.jsonc` | `ARTIFACT_ORIGIN` = `https://speck.page`. `workers_dev: true` kept; still no `routes`. |
| `workers/api/wrangler.jsonc` | new var `VIEW_BASE` = `https://speck.page`. |
| `workers/api/src/context.ts`, `env.ts` | `VIEW_BASE` is required. The fallback that derived `spectral-view.<sub>.workers.dev` from the request host is removed, so a link can only be built on the configured origin. An unset `VIEW_BASE` fails the request instead of issuing a wrong link. |
| `scripts/deploy-guard` | new `check_artifact_origin`: the viewer's `ARTIFACT_ORIGIN` must be a bare `https` origin and the API's `VIEW_BASE` must equal it. It runs in `deploy.yml`'s `checks` step and in `ci-local`, so a mismatch stops a deploy before anything is deployed. |
| `scripts/smoke` | The origin is written out in the script (`https://speck.page`), not read from a config. The viewer is reached at it. Links must match `^https://speck\.page/a/<26 chars>$` and the CSP must name `https://speck.page/_sdk/`. Only the API is still found from the wrangler output; its viewer entry is no longer read. The key is still sent only to the API: the viewer goes through `view_request` and `fetch`, which never pass `-H @auth`. Loopback test mode is kept (the transport is loopback; links and CSP must still name `speck.page`). |
| `workers/view/test/workers.mjs` | `startWorkers({ production: true })` starts both Workers with the origins the real configs name. |
| `workers/view/test/origin.test.mjs` (new) | config equality; HTTP and MCP publish links; the CSP on a served link. |
| `workers/api/smoke-test/smoke.test.mjs` | smoke runs against the production origins; old-origin and look-alike cases; a deployed-mode run with a stand-in curl. |
| `workers/api/test/api.test.ts`, `workers/view/test/view.test.mjs` | expect `https://speck.page` (the API tests run under the real `wrangler.jsonc` vars). |
| `scripts/deploy-guard.test.sh` | fixture cases for the origin check (rewritten in round 2). |
| `workers/view/browser-test/old-address.test.mjs` (new) | what an SDK artifact does at the old address (see below). |
| `workers/api/README.md`, `workers/view/README.md`, `infra/MANUAL.md`, `docs/research/R-0003-…md` | updated (below). |

Other places that named the old viewer origin: the tool descriptions are origin-independent. The publish validation of SDK URLs checks the path on any host; since round 2 it also refuses an SDK URL on the old viewer host (below). `scripts/deploy-rollback`, `deploy.yml` and the guard's canonical workflow shape did not name the viewer's URL and are unchanged. The test-only `VIEW_ORIGIN` (`spectral-view.local.workers.dev`) in the other viewer tests is a local stand-in that nothing depends on, and I left it.

## What still works at the old address (scope item 4)

`https://spectral-view.spectral-plane.workers.dev` still answers (`workers_dev: true`), with the same code and the same security headers, but the CSP names only `https://speck.page/_sdk/`.

- **An artifact that loads the SDK by a relative path does not render its components there.** The path resolves to the old host, which the CSP does not allow, so the browser blocks the stylesheet and the script. `browser-test/old-address.test.mjs` shows it: it starts the viewer reached at a local address with `ARTIFACT_ORIGIN=https://speck.page` (the same mismatch), asserts the CSP, and the `ui-switch` custom element is never defined. The control, the same sample defining and operating its components when the CSP names the serving origin, is `browser-test/sdk.test.mjs`.
- A page that loads nothing from `/_sdk/` renders normally there (same test file).
- A link id is the same on both hosts, so the artifact renders in full at `https://speck.page/a/<linkId>`.
- Links issued before this change name the old host. Opening them there gives the degraded SDK behaviour above; their id works at `speck.page`. I have not checked how many such links exist (the dogfood artifact, if one exists, is the executive's).
- **An absolute `https://speck.page/_sdk/…` URL renders on both hosts.** Evidence from review round 1 (`verification.md`, "Absolute SDK URLs"), not from my runs: in a scratch Chromium test the reviewer published artifacts with absolute CSS and module URLs and routed both origins to the local viewer; the `speck.page` URL loaded both and defined `ui-switch` on documents reached at either origin, and the `workers.dev` URL was blocked by the CSP on both. Since round 2, publishing refuses the latter.

## Acceptance criteria

| # | Evidence |
| --- | --- |
| 1 | `workers/view/test/origin.test.mjs`: "publishes over HTTP with a link on https://speck.page", "publishes over MCP …", and "serves a published link, whose CSP names https://speck.page/_sdk/ and no workers.dev origin" (all four CSP origins are exactly `https://speck.page/_sdk/`). Both Workers run on the values read from the real configs. `workers/api/test/api.test.ts` ("publishes over HTTP …", "publishes over MCP …") asserts the same under the real `wrangler.jsonc` vars. |
| 2 | `origin.test.mjs` "is the same in spectral-api (VIEW_BASE) and spectral-view (ARTIFACT_ORIGIN)", and `scripts/deploy-guard` with the origin cases in `deploy-guard.test.sh` (see round 2). **Planted:** `VIEW_BASE` set to the old origin in `workers/api/wrangler.jsonc` failed `origin.test.mjs` (3 tests), `api.test.ts` (2), `smoke.test.mjs` (139) and `deploy-guard` ("vars.VIEW_BASE ('…workers.dev') must equal … ('https://speck.page')"). The file was then restored. |
| 3 | `smoke.test.mjs`, "scripts/smoke": a link on the old origin (all links; HTTP only; MCP only), on another host, on a look-alike (`speck.page.evil.example`) and on a subdomain each fail (`unexpected response body`). A CSP naming the old origin, both origins, or the old origin in `script-src` alone fails (`header content-security-policy is missing or differs`). Existing coverage: `Access-Control-*` outside `/_sdk/` and `Set-Cookie` on every response smoke fetches, one fixture for each of the 15 requests × 6 header names ("scripts/smoke checks every response for forbidden headers"), and the `/_sdk/` exemption table (`judges %s with %s`). |
| 4 | Existing: `scripts/deploy-rollback.test.sh`, cases (a) lines 127–135, (b) 137–148, (c) 150–157. Unchanged by this PR. |
| 5 | `scripts/ci-local` and CI, see below. |
| 6 | After merge, not done (see "Only the merge can confirm"). |
| 7 | The table below. |

### R-0003 Task D criteria 1–7

| # | Status |
| --- | --- |
| 1 | Header and routing tests against `https://speck.page`: through the smoke step (this PR switches it; runs at the first deploy after merge). The one-off Playwright run against `speck.page` is **not done**: I made no request to the real host beyond what the task allowed, and the browser tests run against local dev servers. Remaining: executive, if wanted. |
| 2 | A second deploy leaves the Custom Domain attached (Q2): **remains**, shown by this PR's own merge deploy plus a later one. The first deploy after merge is the first `wrangler deploy` since the attachment, so it is the Q2 test. |
| 3 | The prod secret is never in the local environment or files: unchanged. I used none (the stand-in curl test uses the test key only). |
| 4 | (a) R-0003 is corrected: "No other environment exists" is superseded by FDN-019's `infra` environment. `scripts/infra-drift-github` checks both environments. (b) is the executive's. |
| 5 | Met by the existing `deploy-rollback.test.sh` (cases a–c). |
| 6 | Met (criterion 3 above). |
| 7 | The founder's guest viewing: the executive's. |

## Half-switched first deploy

The first deploy changes the origin of both Workers. `deploy` deploys `spectral-api` then `spectral-view` in one step, and `smoke` runs after both. Smoke fails if either side still names the old origin: links on the old origin fail the link check, and a viewer with the old CSP fails the header check (both tested above, each side alone). A failed smoke runs the `rollback` step, which is unchanged and still rolls both Workers back, viewer first (`deploy-rollback.test.sh` (a)–(c)). Smoke also reaches the viewer only at `speck.page`, so it cannot be satisfied by the `workers.dev` host serving the new code while `speck.page` serves an old version.

One thing I cannot check locally: whether `https://speck.page` serves the new viewer version as soon as `wrangler deploy` finishes. Smoke waits, at most 10 attempts 3 seconds apart each, for `/healthz`, for each publish to return a link on `speck.page`, and for the first view to send the CSP naming it (round 2). Later requests are not retried.

## Review round 1 (fail at `4ad2869`) and fixes

| Finding | Fix | Evidence |
| --- | --- | --- |
| **B1** the guard accepted `ARTIFACT_ORIGIN` with a trailing newline, because `$(…)` strips it before the comparison; the viewer then answers 500 | `check_artifact_origin` is now one `jq` program over the parsed values: both must be strings, match `\Ahttps://…\z` in full, and be equal. Bash only sees jq's messages, with values shown as JSON. | `deploy-guard.test.sh`: 19 malformed values (trailing newline and CRLF, leading newline and space, trailing space and tab, embedded newline, two lines, trailing slash, path, `http`, no scheme, empty, number, boolean, null, array, object, missing), each on the viewer only, the API only and both; plus well-formed but different values and a control. **Against the old guard** (`git archive 4ad2869` with the new test script): 458 passed, 40 failed. 4 are the defect (`guard passed a violation` for the trailing newline: viewer only, API only, both ×2 assertions); the other 36 are the API-side message, which the old guard did not have (it refused those values). |
| Propagation lag could roll back a good deploy (suggestion) | `scripts/smoke`: a publish that **succeeds** with a link elsewhere is retried (bounded, as the other waits are); the first view waits for the CSP to name `speck.page`, not just for any CSP. Errors are not retried, and every response is still checked for forbidden headers. | `smoke.test.mjs`: "waits for %s to move to the new origin" and "gives up after 10 attempts on stale %s" (HTTP links, MCP links, CSP). All 6 fail with the round 1 `scripts/smoke`. |
| Absolute SDK URLs on the old host pass publish but are blocked (suggestion) | `sdk.ts` refuses `spectral-view.spectral-plane.workers.dev/_sdk/` (`old_origin`), with its own error message. It is a help to publishers, like the rest of that check, not a security control. | `sdk.test.mjs`: 5 spellings refused over HTTP and MCP; the `speck.page` URL and a link to an artifact on the old host are accepted. Removing the rule fails the 5. |
| `MANUAL.md` stated attachment survival as fact (suggestion) | now **pending verification** (Q2) | read |

Not taken: `curl --disable` (the smoke runs on a fresh CI runner with no curl config), and a deploy version marker (below).

Trade-off to check: a retried publish creates an extra `[e2e]` artifact for each stale answer, at most 9 per transport, only during a rollout.

## How to verify

```bash
npm ci --ignore-scripts
npm run check
npm test                  # includes origin.test.mjs and smoke.test.mjs
npm run test:browser      # includes old-address.test.mjs
bash scripts/deploy-guard.test.sh
scripts/deploy-guard
scripts/ci-local
```

To plant the criterion 2 defect: set `vars.VIEW_BASE` in `workers/api/wrangler.jsonc` to another origin and rerun `scripts/deploy-guard` and `npx vitest run workers/view/test/origin.test.mjs`; restore the file with `git checkout`.

## Test output

Round 2:

```text
npm run check            tsc: no errors
npm test                 Test Files 11 passed (11), Tests 696 passed (696)
npm run test:browser     Test Files 4 passed (4), Tests 45 passed (45)
bash scripts/deploy-guard.test.sh   deploy-guard.test: 498 passed, 0 failed
scripts/deploy-guard     deploy-guard: ok (2 wrangler config(s))
scripts/ci-local         (head 1bdfbde): PASS 1,2,4,5,6,7,8,9,10; N/A 3 (bash 3.x, macOS opt-in)
```

## Only the merge can confirm (criterion 6)

- The deploy run's smoke passing against `https://speck.page`, and `speck.page` answering after the deploy.
- The `infra` run (this PR edits `infra/MANUAL.md`, so its merge should start one): its mode, gate table and apply summary.

## Limitations

- Smoke checks behaviour (links, headers, bytes), not a version ID: another viewer version that behaves the same would pass (review round 1).
- Only the first publish per transport and the first view wait for the new version. A later request served by an old version would still fail the smoke and roll back.
- `spectral-api` still serves on `workers.dev` (decision 5), and `VIEW_BASE` has no per-environment value because there is one environment.
- The deployed-mode smoke test redirects the two public hosts to local Workers with a stand-in curl. It proves which hosts smoke addresses and where the key goes, not that Cloudflare routes `speck.page` to the viewer.
- `infra/MANUAL.md` records the facts the executive supplied (Custom Domain, `AAAA`, 0 records before, both token dates). I did not verify any of them (no Cloudflare access). I also noted that the R2 token's name differs from the name step 2 suggests; step 2 itself is unchanged.

## Proposals

- None that need a decision. Once `speck.page` is proven, the executive may want to decide whether `workers_dev` on the viewer should go (a non-goal here); until then, SDK artifacts opened there lose their components.
