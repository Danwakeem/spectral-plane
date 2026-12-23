---
task: T-0251
author: worker
---

## Summary

`spectral-api` now declares one empty, SQLite-backed Durable Object class, `AgentChat` (binding `AGENT_CHAT`, migration `v1` `new_sqlite_classes`). Nothing calls it. `scripts/deploy-guard` allows exactly this declaration on the API Worker and none elsewhere.

Scope 7 did not hit the stopping condition: a failed smoke leaves a **half rollback that fails loudly** (viewer rolled back, API not), and production behaves as before **provided the deploy carries nothing but this change**. That proviso is a merge precondition (below) the executive must hold.

**Config form: `migrations`, not `exports`.** Cloudflare's pages, read 2026-12-23, recommend `exports` "for new Workers" and say `migrations` "remains fully supported for existing Workers". `spectral-api` is an existing Worker, so the contract's default stands. The move is one-way: `migrations` can later become `exports` with no data migration, but not the reverse. The wrangler 4.176.0 schema and source do know `exports`; it was not tried.

## Acceptance criteria

Run on 2026-12-23 with the lockfile's versions (wrangler 4.176.0, `@cloudflare/vitest-plugin` 1.13.0), installed by `npm ci` in a scratch copy of the worktree, because the shared `node_modules` held older ones (wrangler 4.170.0). **Node was 22.23.5, not the 26 that `.nvmrc` asks for**; CI is the full check.

1. **Dry run:** `wrangler deploy --dry-run` accepts the config, lists `env.AGENT_CHAT (AgentChat)  Durable Object`, and the bundle has `var AgentChat = class extends DurableObject` in its exports. No flag was needed.
2. **Guard:** `scripts/deploy-guard` ok (2 configs). `bash scripts/deploy-guard.test.sh` 604 passed, 0 failed (14 new: 11 API refusals, 3 viewer). `shadowing.test.sh` 50 passed; `shellcheck` clean.
3. **Projects:** workers 74 files, 1871 tests; view 18 files, 475; smoke 1 file, 55; `npm run check` and `npm run lint:react` clean. Browser suite, all of it: 40 files, 368 passed, 3 skipped (`log-guard` among the passed). No assertion changed.
4. **Nothing reaches it:** `workers/api/test/agent-chat.test.ts` checks that the binding exists in workerd, and reads every source of both Workers and `packages/`: only the class file, the env type and the export line name the binding, the class or `ctx.exports`. It failed when a line naming `env.AGENT_CHAT` was added to `host.ts`, and passed once removed. It does **not** prove that no name is built at run time, and says nothing about libraries. (`ctx.exports` is in the search because it reaches an exported class without a binding.)
5. **Diff:** the contract's list, with these differences:
   - **Added:** one export line in four test-only entries (`workers/view/test/fixtures/{api,oauth-api,react-access-api,screenshots-api}-entry.mjs`). The browser tests run `wrangler dev` on the real config with these as entry, and it refuses to start when a bound class is not exported (`log-guard` failed so before the line).
   - **Not needed:** no change to `vitest.config.ts`: the workers project reads the real config, so it has the binding already.
   - In `deploy-guard.test.sh`, the existing fixture "a selected config that satisfies the rules" now drops the Durable Object keys from its copy of the API config, as it already dropped `assets`; `EXPECTED_CHECKS` 590 to 604.
6. Below.

## Scope 7: the deploy of this change

"Verified" means read today in the file or page named; nothing was tried against Cloudflare.

### Step by step (`.github/workflows/deploy.yml`, verified)

1. `checkout`, `fresh`: if `main` has moved past this commit, everything after is skipped.
2. `setup-node`, `install` (`npm ci`), `build`, `checks` (`deploy-guard`, `deploy-preflight`).
3. `record`: reads the deployed version id of each Worker.
4. `migrate`: D1 migrations only; this change has none. Durable Object migrations are not part of it.
5. `deploy_start`, then `deploy`: `wrangler deploy` of the API, then of the viewer. **The API's `wrangler deploy` creates the namespace**: wrangler reads the script's migration tag, finds none, and sends `v1` with the upload (verified: wrangler 4.176.0 `getMigrationsToUpload`). Migrations are atomic and cannot be gradual (verified: [legacy migrations page](https://developers.cloudflare.com/durable-objects/reference/durable-object-class-migrations-legacy/)). The viewer's deploy makes a new version of unchanged code.
6. `smoke`, and `rollback` on failure.

### May the deploy token create the namespace? Not verified

- **Known:** the token is Workers Editor on `spectral-api` and `spectral-view`, plus D1 Write (`infra/MANUAL.md`). Cloudflare says Durable Objects have no roles of their own and follow the Worker's ([page](https://developers.cloudflare.com/workers/authorization/durable-objects/)); Editor may deploy an existing Worker, including its settings, and needs no permission on bound resources ([page](https://developers.cloudflare.com/workers/authorization/)). Verified as read.
- **Not known:** neither page says that creating a namespace by migration is covered by Editor. I expect it is; that is an inference.
- **What failure would look like** (not verified): `deploy` fails on the API's `wrangler deploy` with an authorization error; the viewer's command does not run; `rollback` prints `unchanged on …, not rolled back` for both and the run is red. Production is untouched. The founder would add the permission the error names to the token.

### If the smoke fails after the class is live

- Cloudflare does not allow a rollback across a class lifecycle change, `exports` or `migrations` (verified: [rollbacks, Limits](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)).
- `deploy-rollback` tries the viewer first: **it is rolled back** (no class there). Then the API: `wrangler rollback` gets an API error, which wrangler rethrows unless it is the changed-secrets code 10220 (verified: 4.176.0 `handleRollback`), so it exits non-zero. The script prints `FAIL: api: wrangler rollback failed` and exits 1 (verified: `scripts/deploy-rollback`). The exact refusal text is not verified.
- **State left:** the new API (old behaviour plus the empty class) with the previous viewer. This commit changes neither Worker's request behaviour, so what is served is what was served before. The run is red: not silent.
- **Fix forward.** A flaky smoke: re-run while the commit is still the head of `main`; wrangler finds tag `v1` applied and sends no migration (verified: same function). A real failure: a new commit. The next run records the new API version, so later rollbacks work back to it and no further (follows from the rollbacks page).
- A failure of `deploy` **after** the API upload (the viewer's deploy, or the API's triggers) ends in the same state.
- **Do not revert this commit.** Without the class, the Worker no longer exports what the namespace needs, and removing it takes a `deleted_classes` migration (verified that deletion is by migration: legacy page; what a plain revert's deploy answers is not verified).

### Merge preconditions (for the executive)

1. The last `deploy` run of `main` succeeded, so production is the commit just before this one. Otherwise this deploy carries earlier changes that cannot then be rolled back.
2. Merge nothing else until this run has finished. If `main` moves first, `fresh` skips this deploy, and the next one ships the class **together with** other changes, which defeats "alone".

`deploy.yml` needs no change.

## How to verify

```sh
npm ci && npm run build:app && npm run check
scripts/deploy-guard && bash scripts/deploy-guard.test.sh
npx vitest run --project workers && npx vitest run --project view && npx vitest run --project smoke
npx vitest run --config vitest.browser.config.ts
npx wrangler deploy --dry-run --config workers/api/wrangler.jsonc --outdir "$TMPDIR/spectral-plane/T-0251/dry"
```

## Limitations and follow-ups

- Token permission, the refusal text and the first real creation of the namespace can only be seen on the real deploy.
- The guard holds the config, not the code: a class the code exports but the config does not declare is reachable by no binding and gets no namespace.
- Limits and prices read 2026-12-23: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## Proposals

- `AGENTS.md` calls Browser Run "the one product in the code that could charge". On Workers Paid, Durable Objects would bill past their allowances too. Propose naming them there (governance file, not edited).
