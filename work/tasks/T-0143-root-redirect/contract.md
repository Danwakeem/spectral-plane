---
id: T-0143
title: speck.page itself sends a visitor to the app
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-16: "Could we have speck.page redirect to app.speck.page? Right now it just goes to a not found page."

Read first: `AGENTS.md`; `workers/view/src/index.ts`; `workers/view/README.md`; `workers/view/test/`; `scripts/smoke` and `workers/api/smoke-test/smoke.test.mjs`; `scripts/deploy-guard` (how the viewer's variables are checked).

## Scope
- `GET` and `HEAD` of exactly `/` on the viewer (`speck.page`) answer with a redirect (302) to the app's origin (`https://app.speck.page/`). The query string is not carried over.
- The app's address comes from configuration the viewer already has, or from one new plain variable in the viewer's `wrangler.jsonc` (not a secret); if you add one, extend `scripts/deploy-guard` the way `ARTIFACT_ORIGIN` / `VIEW_BASE` are checked so it cannot drift from the API's own app origin, and say so in `result.md`. Never build the target from the request's host or any request input.
- Every other path behaves exactly as today: an unknown path, an unknown or taken-down link, `/a/`, `/i/`, `/_sdk/…`, `robots.txt`, other methods on `/`. In particular a taken-down page must stay indistinguishable from an unknown link.
- The redirect answer carries the viewer's fixed security headers where they apply, no cookie, and a short or no cache lifetime.
- **Tests:** in `workers/view/test/`: `/` redirects to the app origin for GET and HEAD; `/?x=1` redirects without the query; `//evil.example`, `/a`, `/index.html` and POST `/` do not redirect. Add a step to `scripts/smoke` (with one passing and one failing case in `smoke.test.mjs`) that the production root redirects to the app.
- Update `workers/view/README.md`.

## Threat model
The viewer serves untrusted pages on `speck.page`; the app on `app.speck.page` holds sessions. Risks: an open redirect (target influenced by the request), and any change to what the viewer serves for unknown or taken-down links. Hold: the target is a fixed configured origin; only the exact path `/` redirects; nothing else changes.

## Acceptance criteria
1. Opening `https://speck.page/` lands on `https://app.speck.page/`.
2. No other viewer answer changes.
3. `npm run check`, `npx vitest run --project view`, `npx vitest run --project smoke`, `scripts/deploy-guard` (as CI runs it), `shellcheck scripts/*`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 40 tool steps.
Review rounds: 1
