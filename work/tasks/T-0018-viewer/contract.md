---
id: T-0018
title: Build the spectral-view Worker with fail-closed security headers and isolation tests (R-0003 Task B)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-008, AP-009, AP-017, AP-024, AP-025]
---

## Objective
Implement R-0003 §7 Task B. A guest opens the `viewUrl` returned by publish and sees the artifact, served by `spectral-view` on its own origin. Every Worker-generated response carries the exact security header set; artifact script cannot authenticate to the API, read other data, or use the blocked channels; and the pipeline deploys, smoke-tests and rolls back both Workers.

## Rationale
INIT-003's outcome is "publish, view, revise across agents". Task A (publish) and Task E (flags) are live. The viewer is the untrusted-content boundary (AP-008), so it is the most security-critical increment. Order: A → E → **B** → C → D (R-0003 §7.1).

## Relevant decisions
- **R-0003 is the oracle** (`docs/research/R-0003-init003-increment1-design.md`):
  - §1.1 (Workers and origins), §1.4 (link scheme), §1.5 (the exact viewer security header set, guarantees G1–G4, accepted residuals N1–N4);
  - §3.4 (pipeline, step gating, `deploy-rollback` for every changed Worker, static guard);
  - §3.5 (flags never gate security controls);
  - §7 Task B (scope and criteria 1–4) and the Task D rollback criterion 5, for the two-Worker rollback fixtures.

  Where this contract and R-0003 differ, this contract wins; report the difference.
- R-0003 decision 7: N1–N4 accepted for increment 1, and the platform injects nothing into artifacts. Rule: never set a cookie on any `workers.dev` or `speck.page` host.
- The account workers.dev subdomain is `spectral-plane`. Origins: `spectral-api.spectral-plane.workers.dev` and `spectral-view.spectral-plane.workers.dev` (placeholder Worker, workers.dev on, preview URLs off). `speck.page` comes in Task D. The API derives the view base by swapping `spectral-api.` for `spectral-view.` in its hostname, unless `VIEW_BASE` is set (`workers/api/src/context.ts`).
- AP-009: viewing goes through the core capability via RPC (service binding). `spectral-view` has **no** D1 or R2 binding.
- FDN-013 and R-0003 §3.5: production only; new behaviour may ship behind a flag, but security headers, CSP, link authorization and publish-key checks are **never** flagged.
- Carried forward from T-0012 and T-0014 reviews (binding):
  - (a) **Fixed paths.** The header module is exactly `workers/view/src/security-headers.ts`, exporting `withSecurityHeaders`, and may import only `./header-constants` (`workers/view/src/header-constants.ts`). That file has no imports, no dynamic `import()`, no template literals and no backslashes (the `scripts/deploy-guard` allowlist). The artifact origin is passed in as an argument.
  - (b) **Usage proof.** Tests prove the viewer applies `withSecurityHeaders` on **every** response path (200, 404 unknown, 404 revoked, 404 malformed, `/`, `/anything`, 405, a forced 500, an RPC failure, HEAD). Header values never depend on a flag value, whether imported, passed as an argument or read from a global.
  - (c) **The viewer half of the Task E security matrix.** Across four flag states (on, off, PostHog unavailable, quota-limited), the full header set, the absence of forbidden headers (`Access-Control-Allow-*` and `Set-Cookie`), and identical 404s for unknown and revoked links are byte-for-byte identical.
- LES-008: allowlist designs for guards. LES-009: check `run list --branch` as well as `pr checks`. LES-010: tests and mutation sweeps run with a stub-only PATH, helpers never shadow system commands, and whole process groups are killed afterwards.
- AP-025: no deploy, `wrangler` remote command, Cloudflare or PostHog change. The harness allows `npm run dev` and `npm test`. Playwright is part of the approved toolchain (R-0003 §5, decision 10).

## Scope
- R-0003 §7 Task B scope:
  - `workers/view` serving `/a/<linkId>` via RPC to the core;
  - the `withSecurityHeaders()` invariant;
  - `robots.txt`;
  - `preview_urls: false`.
- **Pipeline:** extend `deploy.yml`, `scripts/deploy-guard` (exact text and allowlists), `scripts/deploy-rollback` (record and roll back both Workers, per Task D criterion 5 (a)–(c) fixtures) and `scripts/smoke` (view path, per Task B criterion 4).
- **Playwright browser tests** against local `npm run dev`, with a local sink server and a local STUN/TURN sink, for criteria 3(a)–(e). Run them in `ci-local` and on CI (installing Chromium is fine), or document exactly why one runs only locally and get the executive's agreement before opening the PR.
- **Docs:** `workers/view/README.md`, and update `infra/MANUAL.md` if anything manual changes.

## Non-goals
- `/_sdk/` and the SDK (Task C), `speck.page` (Task D), revising artifacts or history, removing `spectral-example` (T-0016).
- Any change that weakens a guarded property of the existing pipeline.

## Acceptance criteria
1. R-0003 §7 Task B criteria 1–3, each met by a test that fails when the property is broken. List each in `result.md` with the test name and command.
2. Carried-forward requirements (a), (b) and (c) above, each met by a test or guard fixture, mutation-checked.
3. **Pipeline:**
   - `deploy-rollback.test.sh` covers R-0003 Task D criterion 5 (a)–(c) for two Workers;
   - the guard's fixtures fail on every new step or condition violation;
   - the smoke step covers Task B criterion 4 (both published links: 200 with the exact bytes and header set; HEAD and an unknown `/a/…` carry the header set; forbidden headers absent).

   Criterion 4's live run is the first post-merge deploy, which the executive checks. `result.md` states the exact smoke lines expected.
4. No log line contains `/a/` followed by a link id, in either Worker (test).
5. `scripts/ci-local` passes, and both `pr checks` and `scripts/agent-gh run list --branch t-0018-viewer` are green.

## Dependencies
- T-0012, T-0013, T-0014 and T-0017 are merged. The `spectral-view` placeholder exists. The prod token already has Editor on `spectral-view`.

## Threat model (optional; required for verification-heavy work)
In scope:
- any Worker-generated response without the exact header set;
- artifact bytes in a non-200 body;
- a header or CSP value that varies with flag state or input;
- the viewer holding a D1 or R2 binding;
- a link id in logs or in any response other than publish;
- a blocked channel in G3 reaching the sink;
- a G1 probe arriving with credentials;
- a rollback that misses a changed Worker;
- tests that mock the property under test;
- test runs that reach real system commands (LES-010).

Out of scope: N1–N4 (accepted; pinned, not prevented), platform error pages, and browser engines other than Chromium.

## Reviewer definition of done (optional)
Run the unit and browser suites. Mutate:
- each header value, and remove the wrapper on each response path;
- the RPC failure path;
- the rollback selection;
- each new guard rule;
- one CSP directive per G3 channel.

Each mutation must fail a test. Use a stub-only PATH for shell mutations. Blocking: any criterion unmet, or any surviving mutation on a security property. Everything else is a suggestion. The executive will declare round 3 final if it gets there (LES-007).

## Budget / stopping condition
About 180 tool steps. Stop and report if:
- Playwright cannot run in CI or locally under the harness;
- RPC between the Workers needs a binding or permission the prod token lacks;
- the design is wrong in a way that changes a founder decision.

## Changes
none
