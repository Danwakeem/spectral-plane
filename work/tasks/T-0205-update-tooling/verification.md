---
task: T-0205
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: ca5fe070b2619f71510e354c90943c33af9d3ede
verdict: pass
---

## Summary
The change does what the contract asks: `wrangler` 4.170.0 → 4.176.0, `@cloudflare/vitest-plugin` 1.10.2 → 1.13.0 (the successor of `@cloudflare/vitest-pool-workers`, already in use) and the root `miniflare` pin 5.20261129.0-beta → 5.20261216.0, plus the lockfile. Every check in the contract passes with the same counts the worker reported. Nothing the deploy or rollback parses changed format between the two wrangler versions (compared in the bundled source of both). No blocking finding.

## What I ran (Node v22.23.5, npm 10.9.9; the repository pins Node 26.15.1)
All from the worktree at `ca5fe07`, without Cloudflare credentials in the environment.

| Check | Result |
| --- | --- |
| Lockfile diff read in full | only the three pins and what they pull in (see AC 1) |
| `npm ci --ignore-scripts` from an empty `node_modules` (a copy of `package.json`, the lockfile and the four workspace `package.json` files under scratch) | ok, "found 0 vulnerabilities"; `npm ls` shows one `miniflare` (5.20261216.0) and one `workerd` (1.20261216.1), deduped under wrangler and the plugin |
| Worktree `node_modules` versions | wrangler 4.176.0, miniflare 5.20261216.0, plugin 1.13.0, workerd 1.20261216.1, ws 8.23.1, workers-utils 0.67.0: match the lock |
| `npm run check` | pass |
| `npm run lint:react` | pass |
| `npm run build:app` | pass |
| `npx vitest run --project workers` | 58 files, 1532 tests passed |
| `npx vitest run --project view` | 16 files, 445 tests passed (`sdk.test.mjs` included; `@ui-sdk/web` is present here, so the known worktree-only failure did not occur) |
| `npx vitest run --project smoke` | 1 file, 55 tests passed |
| `npx vitest run --config vitest.browser.config.ts` (what `npm run test:browser` runs after its `playwright install` step, which was not run) | 35 files, 355 passed, 3 skipped; no timeouts |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 587 passed, 0 failed |
| `bash scripts/deploy-rollback.test.sh` (extra) | 32 passed, 0 failed |
| `wrangler deploy --dry-run --outdir <scratch>` for both configs, with `WRANGLER_OUTPUT_FILE_PATH` set | both exit 0, same bindings as the configs; the output file has `{"type":"deploy","worker_name":"spectral-api",…}` / `spectral-view` entries in the shape `scripts/smoke` reads |
| `wrangler deployments status --help`, `rollback --help`, `d1 migrations apply --help`, `deploy --help` | `--json`, `--config`, `--name`, positional `version-id`, `--message`, `--yes`, `--remote`, `--dry-run`, `--outdir` all present |
| Old wrangler 4.170.0 fetched with `npm pack` into scratch and its `wrangler-dist/cli.js` compared with 4.176.0 | see AC 4 |

## Acceptance criteria
1. **`npm ci` succeeds from a clean `node_modules` with the updated lockfile: pass.** Clean install above. Lockfile diff: `@cloudflare/vitest-plugin`, `miniflare`, `wrangler`, `workerd` and its five platform packages, `@cloudflare/workers-utils`, `ws`; new entries `@types/ws` (a miniflare dependency), nested `undici` 8.13.1 under wrangler, miniflare and workers-utils, and nested `@cloudflare/workers-types` 5.20261216.1 under wrangler and miniflare (wrangler turned its optional peer into a dependency). Nothing unrelated was bumped; the root `@cloudflare/workers-types`, `undici`, `vitest`, `esbuild`, `typescript`, `playwright` pins are unchanged. All 17 added `resolved` URLs are `https://registry.npmjs.org/`, each with a `sha512` integrity. The only `hasInstallScript` in the diff is `workerd`'s, which was already there (CI installs with `--ignore-scripts`). Engines rose to `node >=22.19.0`, below the repository's 26.15.1.
2. **Checks pass: pass.** Counts above, identical to the worker's before/after table. `sdk.test.mjs` passed (no worktree-only failure in this worktree).
3. **`scripts/deploy-guard` and its test pass: pass.** Above; the guard and its test are unchanged.
4. **Result lists versions, release notes, configuration changes and deploy differences: pass.** The result has all four. I checked the deploy items against the code of both wrangler versions:
   - `WRANGLER_OUTPUT_FILE_PATH` "deploy" entry (`type`, `worker_name`, `version_id`, `targets`): the `writeOutput({type: "deploy", …})` call in `deploy-helpers/src/deploy/deploy.ts` is byte-identical in 4.170.0 and 4.176.0, and the dry runs write it in that shape. The trigger/subdomain code that builds `targets` differs only in a routes fetch endpoint and a workflows subdomain helper (below).
   - `deployments status --json` (read by `scripts/deploy-rollback` with `jq '.versions … .version_id, .percentage'`): the command definition is identical in both versions; with `--json` it prints the API's latest-deployment object as is (`logRaw(JSON.stringify(latestDeployment))`), and `printBanner` is off for `--json`, so nothing else reaches stdout. `fetchLatestDeployment` is unchanged.
   - `wrangler rollback <id> --config --yes --message`: `rollbackCommand` and `rollbackDeployment` are identical in both versions.
   - 4.176.0 "legacy Service Environments API calls": in the deploy path, the routes-conflict check now reads `/workers/scripts/<name>/routes` instead of `/workers/services/<name>/environments/production/routes`, and the dashboard-config download (only run when the Worker was last deployed from the dashboard) reads `/workers/scripts/<name>/{bindings,subdomain}`. These are standard Workers API endpoints; whether they answer the same for this account cannot be checked without it. A failure would stop `wrangler deploy` before or during upload; the deploy job's rollback step then runs.
   - New in 4.176.0, `failIfWorkerNameTaken`: only set when no config file path is given; `deploy.yml` always passes `--config`, so it does not apply.
   - Source maps for the viewer: confirmed. 4.170.0 loaded source maps unless `upload_source_maps === false`; 4.176.0 uses `shouldUploadSourceMaps(uploadSourceMaps, observability)` = explicit setting, else observability enabled. `spectral-api` has `observability.enabled: true` (unchanged behaviour); `spectral-view` has it `false` and no `upload_source_maps`, so its next deploy uploads no source map. Nothing the viewer serves changes.
   - The `cf` banner: correction to result item 4 — it is printed only when wrangler detects an AI agent (`detectAgent().isAgent`), as part of the normal banner, on stderr (`logger.warn`), and never with `--json`. A CI deploy is not affected either way.

## Scope check
`git diff --name-only origin/main..HEAD`: `package.json`, `package-lock.json`, and the task's `contract.md` and `result.md`. No config, product code, test, workflow, script or governance file changed; both `wrangler.jsonc` files keep `compatibility_date: "2026-11-01"`.

## Blocking findings
None.

## Suggestions (non-blocking)
1. Decide whether the viewer should keep source maps. If stack traces from `spectral-view` (for example in `wrangler tail`) should stay source-mapped, add `"upload_source_maps": true` to `workers/view/wrangler.jsonc` in a later task; otherwise nothing to do.
2. Watch the first production deploy after the merge (deploy, smoke, and no rollback): it is the first real use of the 4.176.0 endpoint changes, which cannot be tested offline.
3. Result item 4 overstates the `cf` banner ("every wrangler command"); see AC 4. No action needed.

## Not verified
- No real deploy, migration, `deployments status` or rollback against the Cloudflare account (AP-025), so the server side of the 4.176.0 endpoint changes is unobserved.
- Release notes were not read from the upstream changelogs (none ship in `node_modules/wrangler`); I compared the bundled code of 4.170.0 and 4.176.0 instead, only for the code paths `deploy.yml` and its scripts use.
- Everything ran on Node 22.23.5, not the pinned 26.15.1.
- `npm run test:browser` itself was not run, to avoid its `playwright install` step; its test command was.
