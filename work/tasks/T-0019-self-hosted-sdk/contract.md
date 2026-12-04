---
id: T-0019
title: Self-host the UI SDK on the artifact origin under /_sdk/ (R-0003 Task C)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-013, AP-008, AP-017, AP-024, AP-025]
---

## Objective
Implement R-0003 §7 Task C. Artifacts can load one allow-listed, exactly pinned version of `@ui-sdk/web` from `https://spectral-view.spectral-plane.workers.dev/_sdk/…` under the viewer's sandbox CSP, with no third party involved. `/_sdk/` never redirects and never serves a same-origin document. Publish rejects artifacts that reference SDK versions we don't vendor.

## Rationale
DIS-006 and R-0003 §4: self-hosting gives durability, guest privacy and a tight CSP, at no cost. This is the last increment-1 feature before the domain move (Task D). The viewer (T-0018) is live, and its CSP already allows `https://<artifact-origin>/_sdk/`.

## Relevant decisions
- **R-0003 is the oracle** (`docs/research/R-0003-init003-increment1-design.md`):
  - §4 sets the self-hosting rules: the path and version layout, the file-type allowlist (`.js .mjs .css .woff2 .map` only), `html_handling: "none"`, the asset directory holding only `_sdk/`, and the exact `_headers` block for `/_sdk/*`;
  - §1.5 sets the viewer CSP;
  - §7 Task C lists the scope and criteria 1–5.

  Where this contract and R-0003 differ, this contract wins; report the difference.
- **AP-013:** the UI SDK is `@ui-sdk/web` (Apache-2.0). Choose the latest published exact version at implementation time, never a range or `latest`. Record the version, its npm integrity hash and the date in `result.md`. Vendor it from the npm tarball with integrity verification, not from a CDN.
- **ACAO (`Access-Control-Allow-Origin: *`) appears only on `/_sdk/*`,** never on `/a/*` or the API. `scripts/smoke`'s shared forbidden-header check already exempts only `/_sdk/`: keep that exemption exactly path-scoped, and test it.
- **T-0018 controls stay intact:**
  - the fixed-path header module and allowlist;
  - `withSecurityHeaders` on every Worker-generated response;
  - the runtime log guard as the first import, with the `node:console` alias;
  - the deploy-guard rules.

  Static asset responses are not Worker-generated: their headers come from `_headers`, and G4 excludes `/_sdk/*` (§1.5).
- LES-008 and LES-011: use allowlists, and enforce at the layer where the behaviour happens. LES-009: check `run list --branch`. LES-010: stub-only PATH for tests and mutations; never shadow system commands; kill process groups.
- AP-025: no deploy, `wrangler` remote command, Cloudflare or PostHog change.

## Scope
- **Vendoring:** add the pinned SDK under the viewer's asset directory at `_sdk/@ui-sdk/web@<version>/…`, containing only the allowlisted file types, plus LICENSE and NOTICE. Add a vendoring script, or document the steps, that verifies npm integrity and enforces the file-type allowlist.
- **Viewer config:** assets binding, `html_handling: "none"`, `_headers` exactly as in §4, and the asset directory holding only `_sdk/`.
- **Publish-time rejection:** the core rejects artifacts that reference `@ui-sdk/web` at any version other than the vendored one, in either a `/_sdk/` path or a CDN URL. The error says which version is supported. This is a core validation rule shared by HTTP and MCP (AP-009).
- **Guards:** extend the deploy-guard or `ci-local` checks:
  - the asset directory contains no `.html` or `.svg` file and nothing outside the allowlist;
  - `html_handling` is `"none"`;
  - `_headers` matches the exact block.
- **Smoke:** fetch one SDK file and check status 200, the `_headers` set, no redirect, and that ACAO is present only there.
- **Browser test:** a sample artifact using an SDK component renders under the sandbox CSP with no CSP violations (Chromium, local `npm run dev`).
- **Docs:** `workers/view/README.md` (the SDK section, and how to add a new version), and `infra/MANUAL.md` if needed.

## Non-goals
- `speck.page` (Task D), multiple SDK versions, revising artifacts, removing `spectral-example` (T-0016).

## Acceptance criteria
1. R-0003 §7 Task C criteria 1–5, each met by a test or guard fixture that fails when the property is broken.
   - Criterion 2 ("removing ACAO in a test makes it fail") must use a real browser load of the module script from the sandboxed artifact.
   - Criterion 3 covers `/_sdk/`, `/_sdk`, a trailing slash, `index.html`, unknown files and a version directory: none ever returns 3xx, unknown paths return 404, and direct navigation to an SDK file carries `CSP: sandbox`.
2. Publish-time rejection is tested over both HTTP and MCP, for an unvendored version via a `/_sdk/` path and via a jsDelivr URL. Publishing with the vendored version succeeds.
3. The guard fixtures fail on:
   - an `.html` file, an `.svg` file or a disallowed extension in the asset directory;
   - `html_handling` other than `"none"`;
   - a changed `_headers` block;
   - ACAO on `/a/*`.
4. The `scripts/smoke` changes are tested with fixtures. `result.md` lists the exact smoke lines the first post-merge deploy should print.
5. `scripts/ci-local` passes, and both `pr checks` and `scripts/agent-gh run list --branch t-0019-self-hosted-sdk` are green.

## Dependencies
- T-0018 (merged, live). Merging this PR deploys both Workers. Merge only after the executive relays a passing verdict.

## Threat model (optional; required for verification-heavy work)
In scope:
- any same-origin document served from the artifact origin (`.html`/`.svg` under `/_sdk/`, or a redirect into one);
- ACAO or CORP leaking beyond `/_sdk/*`;
- a redirect anywhere under `/_sdk/`;
- tampered vendored files (integrity);
- the publish check bypassed by URL encoding, case or alternative CDN hosts;
- weakening of any T-0018 control;
- tests that reach real system commands.

Out of scope: vulnerabilities inside the SDK's own code, and N1–N4.

## Reviewer definition of done (optional)
Run the unit and browser suites. Mutate:
- `html_handling`, the `_headers` block, the file-type guard, the ACAO scoping and the publish check (encoding, case, other CDN hosts);
- the smoke `/_sdk/` exemption, widening it.

Each mutation must fail a test. Check the vendored files against the npm integrity hash. Blocking: any criterion unmet, or a surviving mutation on a security property. The executive declares round 3 final if it gets there (LES-007).

## Budget / stopping condition
About 120 tool steps. Stop and report if:
- the SDK cannot load under the sandbox CSP even with ACAO;
- the SDK needs file types outside the allowlist;
- vendoring needs a network source other than the npm registry.

## Changes
none
