---
task: T-0205
author: worker
---

## Summary
`wrangler`, the Workers vitest plugin and the `miniflare` pin are on their newest releases. Nothing else needed changing: no configuration, no product code, no test. Every check in the contract passes, with the same counts as before the change.

Note on the name: this repository does not use `@cloudflare/vitest-pool-workers`. It already uses its successor `@cloudflare/vitest-plugin` (T-0012; R-0003 section 5). That is the package updated. The old name's last release is 0.23.0; it is not a candidate.

## Versions (old → new)
| Package | Old | New | Where |
| --- | --- | --- | --- |
| `wrangler` | 4.170.0 | 4.176.0 (`latest`) | root `package.json` devDependency, exact pin |
| `@cloudflare/vitest-plugin` | 1.10.2 | 1.13.0 (`latest`) | root `package.json`, exact pin |
| `miniflare` | 5.20261129.0-beta | 5.20261216.0 (`latest`) | root `package.json`, exact pin |
| `workerd` (pulled in) | 1.20261129.1 | 1.20261216.1 | lockfile |
| `@cloudflare/workers-utils` (pulled in) | 0.60.0 | 0.67.0 | lockfile |
| `ws` (pulled in) | 8.21.0 | 8.23.1 | lockfile |

Why `miniflare` moved: the repository pins it itself (`workers/view/test/workers.mjs` imports it), and `wrangler` 4.176.0 and the plugin 1.13.0 both depend on exactly 5.20261216.0. Leaving the pin would have installed two copies. The old pin was a `-beta` tag; 5.20261216.0 is `latest`.

`vitest` stays 5.1.2: the plugin's peer range is `^4.1.0 || ^5.0.0`. `@cloudflare/workers-types` (root pin 5.20261201.1) is not bumped; wrangler and miniflare carry their own nested copy of 5.20261216.1. `typescript`, `esbuild` (0.28.2, same as the plugin and wrangler need) and `playwright` are unchanged.

Declared in: root `package.json` and `package-lock.json` only. No version appears in `.github/workflows/`, `scripts/` or the workspace `package.json` files; `deploy.yml` uses `npx --no-install wrangler`, which takes the locked one. Docs that name the plugin (`docs/research/R-0003`, old task records) quote 1.10.2 as history and were left alone.

## Release notes checked
Read from the workers-sdk changelogs (`packages/wrangler/CHANGELOG.md`, 4.171.0 to 4.176.0; `packages/vitest-plugin/CHANGELOG.md`, 1.10.3 to 1.13.0) against what this repository uses: `wrangler.jsonc` keys (`compatibility_date`, `compatibility_flags`, `rules`, `keep_names`, `alias`, `workers_dev`, `preview_urls`, `version_metadata`, `vars`, `d1_databases`, `r2_buckets`, `images`, `browser`, `assets`, `kv_namespaces`, `triggers`, `observability`, `services`), vitest pool options (`cloudflareTest`, `miniflare` options in `vitest.config.ts`), and the commands the scripts run. No major or breaking entry touches any of them. The entries:
- Container, Flagship, Basin, `federated_credentials`, `oidc_tokens`, `otlp`, autoconfig, Vite and framework setup items: not used here.
- `DEFAULT_COMPAT_DATE` bumps (to 2026-12-16): only the default for new projects or a missing date. Both configs set `compatibility_date` 2026-11-01 and it is unchanged.
- 4.171.0, "Include Worker source maps by default only when observability is enabled": see "Deploy behaviour" below.
- 4.176.0, "Migrate remaining legacy Workers Service Environments API calls to standard Workers script and service endpoints": internal to deploy and version calls; see below.
- 1.12.0, a `containers` option to run tests without Docker, and the `[onHibernate]` hook forwarding: not used.
- `ws` bump (GHSA-37g9-w4hg-h9qr) and `workers-utils`: dependency updates; `npm audit` now reports 0 vulnerabilities (it reported 4 high before, all `ws` through `miniflare`; T-0012 result had noted them).

## Configuration changes
None. No `wrangler.jsonc`, vitest config, `tsconfig`, script or workflow was edited. `compatibility_date` is untouched.

## Checks run
Baseline (before the change, from a fresh `npm ci --ignore-scripts` in this worktree) and after (from a second fresh `npm ci --ignore-scripts` with `node_modules` removed first). Node here is v22.23.5 (the repository wants 26; npm prints EBADENGINE warnings, same before and after).

| Command | Before | After |
| --- | --- | --- |
| `npm ci --ignore-scripts` | ok | ok (0 vulnerabilities; was 4 high) |
| `npm run check` | pass | pass |
| `npm run lint:react` | pass | pass |
| `npm run build:app` | pass | pass |
| `npx vitest run --project workers` | 58 files, 1532 tests passed | 58 files, 1532 tests passed |
| `npx vitest run --project view` | 16 files, 445 passed | 16 files, 445 passed |
| `npx vitest run --project smoke` | 1 file, 55 passed | 1 file, 55 passed |
| browser tests | 35 files, 355 passed, 3 skipped | 35 files, 355 passed, 3 skipped |
| `scripts/deploy-guard` | ok (2 wrangler configs) | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 587 passed, 0 failed | 587 passed, 0 failed |

- Browser tests were run as `npx vitest run --config vitest.browser.config.ts`, which is what `npm run test:browser` runs after its `playwright install chromium --only-shell` step. That step was skipped on purpose (Chromium is pre-installed; no `playwright install`).
- `sdk.test.mjs` passed both times: `node_modules/@ui-sdk/web` is present in this worktree after the install, so the known worktree-only failure did not occur, before or after.
- Also, locally and without credentials: `wrangler deploy --dry-run --outdir <scratch>` for `workers/api` and `workers/view` (with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` unset). Both bundle and list the same bindings as in the configs (KV, D1, R2, Browser Run, Images, Assets, version metadata, vars; `API` service on the view). Nothing was uploaded. No `deploy`, `login`, remote flag or paid API was used.

## Deploy behaviour that could differ (`.github/workflows/deploy.yml`, not run)
1. **Source maps for `spectral-view`.** From 4.171.0 wrangler uploads source maps by default only when the config enables `observability`. `spectral-api` has it on, so nothing changes there. `workers/view/wrangler.jsonc` has `"observability": {"enabled": false}` and no `upload_source_maps`, so the next deploy no longer uploads source maps for the viewer, and its stack traces are no longer source-mapped. Nothing breaks. If the founder wants them back, set `"upload_source_maps": true` in that config (not done: no release note requires it, and it is a config choice).
2. **`npx --no-install wrangler d1 migrations apply spectral-prod --remote`, `wrangler deploy` (twice), `scripts/deploy-rollback`** (`wrangler deployments status --json`, `wrangler rollback <id> --message ... --yes`): the commands and flags still exist with the same names (checked with `--help`, offline). 4.176.0 moved the remaining legacy Service Environments API calls to the standard script and service endpoints; that is server-side plumbing I could not exercise without the account. The first real deploy after the merge is the first test of it; the smoke step and the rollback guard cover a failure.
3. **`WRANGLER_OUTPUT_FILE_PATH`** (read by `scripts/smoke`): the variable is still honoured by this wrangler. Its file format was not compared line by line against the old one; the deploy-guard and smoke suites stub it. A deploy that writes no workers.dev URL lines would make the smoke step fail with "no wrangler output file" or no URL, and roll back.
4. Every wrangler command now prints a banner recommending the new `cf` CLI. It is on stderr and changes no exit code or JSON; `scripts/deploy-rollback` parses `--json` output with `jq`, which still works in the stubbed test. Setting `WRANGLER_HIDE_BANNER=true` would hide it.
5. `npm ci --ignore-scripts` is unchanged and succeeds from a clean tree.

## Not done / not checked
- No real deploy, `wrangler dev` session or remote call (AP-025), so deploy items 2 and 3 are read from changelogs and help text, not observed.
- Node 26 (the pinned version) was not available; everything ran on Node 22.23.5.
- `@cloudflare/workers-types` and other dependencies were not bumped on purpose.
