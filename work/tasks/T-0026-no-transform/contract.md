---
id: T-0026
title: Stop Cloudflare from altering artifact pages on speck.page
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-007, AP-017]
---

## Objective
A browser that opens an artifact on `https://speck.page` receives exactly the published bytes, and every deploy checks this the way a browser asks for the page.

## Rationale
On 2026-12-07 the executive opened the first dogfood artifact in a browser. Cloudflare had added its Web Analytics script (`static.cloudflareinsights.com/beacon.min.js`) to the HTML. The viewer's CSP blocked it, but the bytes differed from what was published, and R-0003 says "the platform injects nothing". The smoke missed it because the script is added only to browser-like requests: a plain `curl` got identical bytes, and the same page on `workers.dev` had no script. The Cloudflare API reports the zone's `rum` setting as `off` and lists no Web Analytics site, so a dashboard setting can't be relied on.

## Relevant decisions
- R-0003 §1.5: the security header set is fail-closed and applies to every Worker-generated viewer response. Artifacts are served as published.
- Cloudflare's Web Analytics docs: with `Cache-Control: public, no-transform`, the "proxy will not be able to modify the original payload", so the script is not injected. **Unverified:** that `no-store, no-transform` has the same effect. The post-merge check settles it.
- AP-003: one header definition, in the existing place. AP-017: the deterministic check must fail on the defect.

## Scope
1. The viewer sends `Cache-Control: no-store, no-transform` wherever it now sends `no-store`. Keep `no-store`, and change no other header.
2. `scripts/smoke`: expect the new value, and add a view of a published artifact with the request headers a browser sends on navigation (`User-Agent`, `Accept`, `Sec-Fetch-*`). It must get exactly the published bytes. If the bytes differ, the failure message says that the page was altered on the way, without printing the body.
3. **First deploy:** the previous viewer version sends the old `Cache-Control`. Make sure the smoke's existing stale handling doesn't cause a needless rollback while the new version spreads, without masking real failures. The stale wait for the old `workers.dev` origin (T-0022) was for a one-time switch that is complete: remove it or reuse it, whichever leaves the script simpler.
4. Docs: R-0003 (the finding and the header), `workers/view/README.md`, and `infra/MANUAL.md` if it covers zone settings.

## Non-goals
No change to the CSP, the SDK files' caching or any Cloudflare setting. No analytics.

## Acceptance criteria
1. Local tests show the header on every viewer response that had `no-store`, and that the SDK files' headers are unchanged.
2. Smoke tests fail when only the browser-like request gets an altered body, and when the header lacks `no-transform`.
3. `scripts/ci-local` passes, and CI is green.
4. **After merge:** the deploy's smoke passes at `speck.page`, including the browser-like view. If the script is still added, the smoke fails and both Workers roll back: report that, and don't try other fixes.

## Dependencies
None.

## Reviewer definition of done
Plant the criterion 2 defects. Check that the smoke's stale handling can't hide an altered page or a missing header. Blocking: any weaker header, a masked failure, or a test that doesn't fail on the defect.

## Budget / stopping condition
One small PR, at most three review rounds (LES-007). Merge only after the executive relays a passing verdict.

## Changes
none
