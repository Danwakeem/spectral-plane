---
id: T-0205
title: Update wrangler and the Workers vitest plugin
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017, AP-025]
risk: standard
---

## Objective
A backlog card: `wrangler` and `@cloudflare/vitest-pool-workers` are behind their current releases. Bring both to the newest release that works with this repository, so that local runs, tests and the deploy use a supported toolchain.

## Scope
1. Find where each is declared (root and workspace `package.json` files, the lockfile, any version pinned in `.github/workflows/`, `scripts/` or docs). Update `wrangler` and `@cloudflare/vitest-pool-workers` (and `vitest` itself only if the plugin's peer range requires it) to the newest versions that are compatible with each other. Keep the change to these packages and what they pull in; no other dependency is bumped on purpose.
2. Read the release notes between the old and new versions for breaking changes that touch what this repository uses (config keys in `wrangler.jsonc`, the `browser`/`images`/D1/R2/KV bindings, `vitest` pool options, compatibility dates). Change configuration only where a release note requires it, and list each such change in the result. Do not change `compatibility_date` unless required; if required, say why.
3. `scripts/deploy-guard` and its test must still pass unchanged; if the guard reads something whose format changed, stop and report rather than edit the guard.
- Never run `wrangler deploy`, `wrangler login`, or any command that reaches the Cloudflare account; no cloud resource is created and nothing that could charge is turned on (AP-025). Never run `playwright install`. No governance file changes.

## Acceptance criteria
1. `npm ci` (or the repository's install command) succeeds from a clean `node_modules` with the updated lockfile.
2. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view`, `--project smoke` pass (the known worktree-only failure of `sdk.test.mjs` for lack of `node_modules/@ui-sdk/web` aside: say whether it is the same failure as before the change), and `npm run test:browser` passes.
3. `scripts/deploy-guard` and `bash scripts/deploy-guard.test.sh` pass.
4. The result lists old and new versions, the release-note items checked, every configuration change, and anything the deploy workflow does with wrangler that could behave differently (read `.github/workflows/deploy.yml`; do not run it).

## Budget / stopping condition
About 70 tool steps. If the newest versions break tests in a way that needs product-code changes, step back to the newest version that does not, and say which and why. If nothing newer works, stop and report.
Review rounds: 0
