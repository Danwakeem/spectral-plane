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

### Stale handling (scope 3)

The T-0022 old-origin waits are removed, including both publish loops. One function, `view_current`, replaces them for every viewer-generated response (the three views, `HEAD`, unknown link, two missing SDK paths), within the same 60 s shared budget. It waits only when the status is the expected one **and** the whole header set is exact except that `Cache-Control` is plain `no-store`. For the two plain artifact views the bytes must also be the published ones.

For the browser view the bytes are not compared while waiting, because the previous version's page is expected to arrive altered. This cannot pass an altered page or a missing header: a waited-for response is never accepted, the response finally judged needs the new header and the exact bytes, and a version that stays old fails at the budget.

## Acceptance criteria

1. **Header on every response that had `no-store`; SDK headers unchanged:** `view.test.mjs` compares the complete header set on every route and failure; `sdk.test.mjs` and `security-headers.test.mjs` updated. The SDK files' expected headers are untouched and pass.
2. **Smoke tests fail on the defects:**
   - "fails when only the browser-like request gets an altered page": a proxy injects before `</body>` only when `Accept` names `text/html`, as Cloudflare did. Asserts the message, one attempt, no body in the log, and the browser headers.
   - The header lacking `no-transform`: seven stale cases fail past the budget, one per viewer response; `no-store` dropped, a weaker value and a missing header fail at once.
3. **`scripts/ci-local` passes:** see below. CI: see the PR checks.
4. **After merge:** pending. If the script is still added, the deploy's smoke fails with `view as a browser: body differs from the published bytes: the page was altered on the way` and both Workers roll back. Report it; try no other fix.

## How to verify

```sh
scripts/agent-git fetch origin && TMPDIR=/tmp scripts/ci-local
npx vitest run --project smoke
```

`ci-local` on `ef60306` (code and docs; this file and the status line came after):

```text
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)     Tests 733 passed (733); browser: 45 passed (45)
PASS  8 workflow YAML
PASS  9 infra guard
PASS  10 OpenTofu (fmt, init -backend=false, validate)
ci-local: PASS
```

Planted defects (each reverted):

| Defect | Failing tests |
| --- | --- |
| viewer sends plain `no-store` | 150 of 733 |
| smoke expects plain `no-store` | 100 of 236 (smoke project) |
| no browser view in smoke | 47 |
| browser view without the `text/html` `Accept` | 6 |
| smoke artifact back to a fragment | 2 |
| browser stale wait requires the published bytes | 3 |
| stale wait ignores bytes on plain views | 1 |

## Limitations and follow-ups

- Local tests use a stand-in for Cloudflare's injection. Only the deploy shows whether the real proxy honours `no-store, no-transform`.
- **`no-transform` turns off Cloudflare's edge compression** (their cache-control docs), so artifacts are expected to travel uncompressed. Not measured.
- The smoke's browser view sends a Chrome `User-Agent` from a CI runner. A bot or integrity check could treat that differently from the smoke's own agent; it would fail the deploy visibly, with a status.
- Only the injection seen is covered by observation. Other rewrites that depend on other request properties (for example visitor region) would not be seen from the runner.
- The previous-version wait is needed for this one deploy. It can be removed or reused by the next header change.
- Observed, not changed: Cloudflare also adds `report-to` and `nel` response headers on `speck.page` (network error logging, `success_fraction` 0). They don't alter the bytes, but they ask browsers to report failed requests to Cloudflare.

## Proposals

- If uncompressed transfer matters later, the viewer could compress responses itself. Not proposed now.
