---
id: T-0022
title: Serve and link artifacts at https://speck.page (R-0003 Task D code)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-007, AP-017, AP-024, AP-025]
---

## Objective
Newly published artifacts get `https://speck.page/a/<linkId>` links that work, with the viewer's CSP naming the same origin, and every deploy smoke-tests the viewer at `https://speck.page`.

## Rationale
This is the product-facing part of Task D, the last part of increment 1. On 2026-12-06 the Custom Domain `speck.page` was attached to `spectral-view` (production, zone root). `https://speck.page/` answers from the viewer with its 404 and security headers, but the CSP and the links still name `spectral-view.spectral-plane.workers.dev`.

## Relevant decisions
- R-0003 §7 Task D: "The smoke step and the view URLs switch to `https://speck.page`", with acceptance criteria 1–7. `ARTIFACT_ORIGIN` and the API's `VIEW_BASE` change together (`workers/view/README.md`).
- FDN-018 decision 8: the Custom Domain is managed by hand. The Wrangler configs carry no `routes` (R-0003 §3).
- R-0003 decision 5: the API stays on `spectral-api.spectral-plane.workers.dev`.
- FDN-019: `.github/workflows/infra.yml` runs on merges that touch `infra/**`. This PR edits `infra/MANUAL.md`, so its merge starts the second infra run, which should be in change mode with both Workers no-op.
- AP-003: no competing patterns. AP-007, AP-017: deterministic checks with actionable errors, and tests that fail on the defect. AP-024: no human gate on deploys. AP-025: no provisioning by agents.

## Scope
1. Set `ARTIFACT_ORIGIN` (viewer) and `VIEW_BASE` (API) to `https://speck.page` in the deployed configuration, with a check that fails if the two differ.
2. `scripts/smoke`: reach the viewer at `https://speck.page`, and require the links and the CSP to name it. The publish key still goes only to the API Worker. Keep the loopback test mode working, and keep the guards and deploy scripts consistent with the change.
3. Find everything else that assumes the old viewer origin (publish validation of SDK URLs, tool descriptions, tests, READMEs, R-0003) and update it.
4. Keep `workers_dev: true` on the viewer. State in `result.md` what still works at the old address: in particular, whether an artifact that loads the SDK still renders there, given that the CSP will name only `speck.page`.
5. `infra/MANUAL.md`: record these facts, supplied by the executive:
   - the Custom Domain was attached on 2026-12-06, and Cloudflare created a read-only, proxied `AAAA` record for it;
   - before that, `speck.page` had 0 DNS records (executive API read, 2026-12-06);
   - `spectral-iac-apply` was created 2026-12-06 and expires 2027-03-06;
   - the R2 state token is named `spectral-state-token`, is limited to the bucket `spectral-iac-state`, was created 2026-12-06 and expires 2027-12-06, not after 90 days.

## Non-goals
- No DNS records, no `.tf`, inventory or `infra-gate` change (a later IaC PR).
- No `www` redirect, no disabling of `workers.dev`, no change to the CSP beyond the origin.
- No governance files. No Cloudflare API or dashboard use: workers and the reviewer must not call the Cloudflare tools in their sessions.

## Acceptance criteria
1. Local tests show that publishing over HTTP and over MCP returns `https://speck.page/a/<linkId>` under the production configuration, and that the viewer's CSP names `https://speck.page/_sdk/` and no `workers.dev` origin.
2. A test fails if `ARTIFACT_ORIGIN` and `VIEW_BASE` differ in the deployed configuration.
3. The smoke tests prove that the smoke fails when a link or the CSP names the old origin, when `Access-Control-Allow-*` appears outside `/_sdk/*`, and when `Set-Cookie` appears anywhere (R-0003 Task D criterion 6). Existing coverage counts if cited.
4. R-0003 Task D criterion 5 (rollback fixtures a–c) is met, by existing tests if they cover it; cite them.
5. `scripts/ci-local` passes, and CI is green.
6. **After merge:** the deploy run's smoke passes against `https://speck.page`, and the Custom Domain still answers after that deploy (criterion 2, Q2). Report the infra run's mode, gate table and apply summary.
7. `result.md` maps R-0003 Task D criteria 1–7 to evidence or to what remains. Criterion 4(a)'s "No other environment exists" is superseded by FDN-019's `infra` environment: correct R-0003. The executive handles criterion 4(b) and the founder's guest viewing (7).

## Dependencies
- The Custom Domain (attached 2026-12-06). None outstanding.

## Reviewer definition of done
Run the local suites and plant the criterion 2 and 3 defects. Check that a failed smoke at `speck.page` still rolls back both Workers, and that the first deploy, which changes the origin of both Workers, cannot pass its smoke half-switched. Blocking: any path that sends the publish key to the viewer, any CSP loosening, mismatched origins, or tests that don't fail on the defect.

## Budget / stopping condition
One PR, at most three review rounds (round 3 is final, LES-007). Stop and report if the switch needs a Cloudflare change or a token permission. If the post-merge deploy fails, report whether the rollback ran, and don't push a fix without the executive.

## Changes
- 2026-12-06 (executive, after review round 1): scope now includes two non-blocking review points. The smoke may wait, within a bound, for the new origin to appear in links and the CSP. Publishing refuses SDK URLs on the old viewer host, because the viewer's CSP would block them.
