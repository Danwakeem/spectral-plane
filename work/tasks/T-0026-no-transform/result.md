---
task: T-0026
author: worker
---

## Summary

The viewer now sends `Cache-Control: no-store, no-transform` on every response it generates, and `scripts/smoke` views a published artifact the way a browser navigates to it. Criteria 1–3 are met. **Criterion 4 is only checkable after merge**, and whether `no-store, no-transform` stops the injection is still unverified.

### The defect, reproduced (2026-12-07, unauthenticated GETs of the public test artifact)

Published file: `work/tasks/T-0024-agent-publish/dogfood.html`, 2796 bytes. Run twice with the same results:

| Request headers | Result |
| --- | --- |
| curl default; smoke User-Agent | same bytes (2796) |
| Chrome `User-Agent` only; `Sec-Fetch-Dest` only; `Sec-Fetch-Mode` only; `User-Agent` + `Sec-Fetch-*` | same bytes |
| `Accept: text/html` only | **altered** (3163, beacon script added) |
| browser `Accept` alone, or with any of the others | **altered** |

**The trigger is an `Accept` naming `text/html`.** The smoke still sends `User-Agent` and `Sec-Fetch-*`, as the contract asks.

### Something the contract did not anticipate

Cloudflare's FAQ says the script is added only to valid HTML with a body. Both smoke artifacts were fragments without one, so a browser-like view of them would probably have passed with the defect present. The HTTP publish's artifact is now a complete document (`<html><head>…</head><body>…</body></html>`). The MCP one is unchanged. That production adds nothing to a fragment was not tested: it would need a publish.

## Changes

- `workers/view/src/header-constants.ts`: the one header definition (AP-003). No other header changed.
- `scripts/smoke`: expects the new value; adds `view as a browser`; complete HTML document; new stale handling (below).
- Tests: `workers/api/smoke-test/smoke.test.mjs`, `workers/view/test/{view,sdk,security-headers}.test.mjs`.
- Docs: R-0003 (revision 6.5, §1.4, §1.5, §3.4), `workers/view/README.md`.
- `infra/MANUAL.md` unchanged: it covers DNS records and the Custom Domain, not zone settings.

### Stale handling (scope 3; redesigned after review round 1)

Round 1 waited on each viewer request, and could discard a bad response before that request's own checks ran. All of it is replaced:

- **One readiness gate** before any viewer check, polling only the plain view of the HTTP-published artifact. It requires status 200, the exact bytes, no forbidden header and the whole header set. It waits only while the one difference is `Cache-Control: no-store`; anything else fails at once. It opens after 3 such correct responses in a row with the new header, within 60 s.
- **After the gate nothing waits or retries.** Each viewer request is judged on its first response.
- The older SDK-file retry loop is removed: it retried any non-200, and `fetch` rejects only cookies on `/_sdk/` paths, so it could discard a forbidden header.
- The T-0022 old-origin waits stay removed. The API `healthz` retry is unchanged (every response it discards has already passed the forbidden-header check).

Accepted by the executive: a later request answered by an old version fails the smoke and rolls back.

## Acceptance criteria

1. **Header on every response that had `no-store`; SDK headers unchanged:** `view.test.mjs` compares the complete header set on every route and failure; `sdk.test.mjs` and `security-headers.test.mjs` updated. The SDK files' expected headers are untouched and pass.
2. **Smoke tests fail on the defects:**
   - "fails when only the browser-like request gets an altered page": a proxy injects before `</body>` only when `Accept` names `text/html`, as Cloudflare did. Asserts the message, one attempt, no body in the log, and the browser headers.
   - The header lacking `no-transform`: the gate fails past the budget; on each of the eight requests after it, once is enough to fail. `no-store` dropped, a weaker value and a missing header fail at once.
   - Round 2 tests: the reviewer's masked cases (bad response with plain `no-store`, then healthy); generated cases for all eight requests after the gate, six defects each; the gate with an altered body, forbidden headers, wrong status and a missing header, each with the old `Cache-Control`.
3. **`scripts/ci-local` passes:** see below. CI: see the PR checks.
4. **After merge:** pending. If the script is still added, the deploy's smoke fails with `view as a browser: body differs from the published bytes: the page was altered on the way` and both Workers roll back. Report it; try no other fix.

## How to verify

```sh
scripts/agent-git fetch origin && TMPDIR=/tmp scripts/ci-local
npx vitest run --project smoke
```

`ci-local` on `a825ea0`, the last commit that changed code or docs. `main` was merged in afterwards (harness and scratch-cleanup files only); the PR's CI checks cover the merged tree:

```text
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)     Tests 808 passed (808); browser: 45 passed (45)
PASS  8 workflow YAML
PASS  9 infra guard
PASS  10 OpenTofu (fmt, init -backend=false, validate)
ci-local: PASS
```

Planted defects, round 1 code (header and navigation request, unchanged since):

| Defect | Failing tests |
| --- | --- |
| viewer sends plain `no-store` | 150 of 733 |
| smoke expects plain `no-store` | 100 of 236 (smoke project) |
| no browser view in smoke | 47 |
| browser view without the `text/html` `Accept` | 6 |
| smoke artifact back to a fragment | 2 |

New tests against the round 1 script (`git show 30d11b0:scripts/smoke`):

- Whole smoke project: 156 of 311 fail. Many of these only because that script has no gate.
- Fair comparison, with the generated cases' request positions shifted to that script's (`3 + i` → `i` in the test): 26 of 52 targeted tests fail, namely the four named masked cases and 22 generated ones (including the SDK-file loop on a 503). The other 26 are defects round 1 already rejected at once.

Planted in the new gate:

| Defect | Failing tests |
| --- | --- |
| an old answer does not reset the count | 2 of 21 (gate tests) |
| one good answer opens the gate | 6 of 21 |

## Limitations and follow-ups

- Local tests use a stand-in for Cloudflare's injection. Only the deploy shows whether the real proxy honours `no-store, no-transform`.
- **`no-transform` turns off Cloudflare's edge compression** (their cache-control docs), so artifacts are expected to travel uncompressed. Not measured.
- The smoke's browser view sends a Chrome `User-Agent` from a CI runner. A bot or integrity check could treat that differently from the smoke's own agent; it would fail the deploy visibly, with a status.
- Only the injection seen is covered by observation. Other rewrites that depend on other request properties (for example visitor region) would not be seen from the runner.
- The gate recognises the previous version only by its `Cache-Control`, so it helps this one deploy. On later deploys it opens after 3 polls and does not wait for a new version. In particular, the first deploy of a new SDK version could be answered by an old version without the file, which now fails and rolls back. The next change that needs a wait should extend the gate, not add retries.
- The gate is not a guarantee that every location serves the new version.
- Observed, not changed: Cloudflare also adds `report-to` and `nel` response headers on `speck.page` (network error logging, `success_fraction` 0). They don't alter the bytes, but they ask browsers to report failed requests to Cloudflare.

## Review suggestions left for a follow-up (verification round 2)

- **60-second wording:** narrow "right except" in `workers/view/README.md` to the fields the smoke validates, and describe 60 seconds as the stale-response cutoff, not a hard cap on the gate.
- **`Content-Type` check:** the smoke does not check the media type (`text/html; charset=utf-8`), so an old-header gate poll with a wrong one is waited for. Consider pinning it. Not a round 2 regression.

## Proposals

- If uncompressed transfer matters later, the viewer could compress responses itself. Not proposed now.
