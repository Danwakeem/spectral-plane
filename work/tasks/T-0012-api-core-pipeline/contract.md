---
id: T-0012
title: Build the capability core, the API Worker and the prod deploy pipeline (R-0003 Task A)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-002, AP-008, AP-012, AP-014, AP-017, AP-024, AP-025]
---

## Objective
Implement R-0003 §7 Task A: an agent can publish an HTML artifact through one capability exposed over HTTP and MCP on `spectral-api`, and every push to `main` deploys it to prod on `workers.dev`, smoke-tests it and rolls back on failure. No viewer (Task B), SDK (Task C), domain (Task D) or flags (Task E).

## Rationale
First product code for INIT-003 ("publish, view, revise across agents"). The design (T-0011, `docs/research/R-0003-init003-increment1-design.md`, revision 6.1) is verified and every decision Task A needs is recorded in R-0003 §8 (decisions 1–4, 6, 9, 10). Order is A → E → B → C → D (§7.1).

## Relevant decisions
- R-0003 is the oracle for this task: §1 (architecture, storage, link scheme, API/artifact boundary), §3.4 (local tooling, config refusals, `deploy.yml`, step gating, static guard), §5 (toolchain), §7 Task A (scope and criteria). Where this contract and R-0003 differ, this contract wins; report the difference.
- FDN-009: backend language is TypeScript, targeting Cloudflare Workers. FDN-008: repository tooling stays Bash for Linux bash 5, POSIX utilities plus `git`.
- R-0003 §8 decision 10 (approved): toolchain per §5 — Node 26 pinned, npm 11 with a committed lockfile and `npm ci --ignore-scripts`, one workspace (`packages/core`, `workers/api`), `wrangler` pinned exactly, Vitest with `@cloudflare/vitest-plugin`; `ci-local` gains the Node step and the workflow guard; `deploy.yml` as in §3.4.
- R-0003 §8 decision 3 (approved): push to `main` → deploy that commit → smoke against prod → automatic rollback; no human gate (AP-024). Agents never deploy or hold the token.
- R-0003 §8 decision 1: every resource name starts with `spectral-` (`spectral-api`, D1 `spectral-prod`, R2 `spectral-artifacts-prod`). Decision 6: per-agent publish keys; smoke uses its own `e2e` key.
- AP-009 Capability-first: one canonical capability with typed inputs/outputs, validation and authorization; HTTP and MCP are adapters.
- AP-002 Design ahead, implement incrementally. AP-008 Modular monolith with extractable domains.
- AP-017: tests exercise meaningful behaviour; deterministic scripts for recurring checks.
- AP-025: never incur charges, create cloud resources, or run remote/deploy commands. The harness denies `wrangler *` and `npx wrangler *`; do not work around it. Use Vitest with `@cloudflare/vitest-plugin` (local `workerd`) for Worker tests; if you need `wrangler dev` and it is denied, report it rather than bypassing.

## Scope
- R-0003 §7 Task A scope: `packages/core` (including link minting), `workers/api` with HTTP and MCP adapters, D1 migrations (expand-only), R2 binding, `PUBLISH_KEY_HASHES`, the e2e cleanup cron; `.github/workflows/deploy.yml` (deploy, API-only smoke, rollback) per §3.4; `scripts/deploy-rollback` and the `fresh` script with offline tests; the `ci-local` Node step, config refusals and workflow guard with fixtures; `.nvmrc`, `package.json`, lockfile.
- Docs: a short README section or `workers/api/README.md` on the local loop and the publish API; keep `work/README.md` CI section accurate.

## Non-goals
- `workers/view`, `/_sdk/`, `speck.page`, feature flags, Playwright.
- Any Cloudflare, PostHog or GitHub-environment configuration, deploy, `wrangler login`, `--remote` command or secret. The founder does the bootstrap (R-0003 §8.8).
- Editing `opencode.jsonc` or other governance files (the §3.4 harness rules are the executive's follow-up).

## Acceptance criteria
1. R-0003 §7 Task A criteria 1–7 and 10–14, each met with a test or guard fixture that fails when the property is broken. List each criterion in `result.md` with its test name and the command.
2. Criterion 8 (prefix): the guard enforces `spectral-` on every wrangler `name`, D1 `database_name` and R2 `bucket_name`. The founder's tag listing is recorded later by the executive; it is not required for this PR.
3. Criterion 9 (first prod deploy) is **not** required before merge. `result.md` states exactly what the first post-merge run will do, and the executive records the outcome (and Q3: whether D1 Write was needed) after the founder's bootstrap.
4. `scripts/ci-local` passes locally and on GitHub, including the new Node step; `scripts/work-check lint` passes.
5. `deploy.yml` cannot deploy anything until the founder bootstrap exists: with no `production` secrets, the run fails before `deploy_start` and `rollback` does not run. State this in `result.md` with the reasoning from the step gating.
6. `package.json` has no deploy, migrate, secret, versions, rollback, login or `--remote` script (guard-enforced).

## Dependencies
- T-0011 (done). Merge is gated: **do not merge until the executive confirms the founder's bootstrap (R-0003 §8.8) is complete**, so the first push to `main` runs against real resources. Open the PR, get verification, then report and wait.

## Threat model (optional; required for verification-heavy work)
In scope: a workflow change that lets a non-`main` ref, a stale run, a suppressed failure or a rerun deploy or skip rollback; a guard that passes on a violating fixture; tests that pass without exercising the Worker (mocks of the property under test); secrets or capability URLs in logs; any path where an agent could deploy from this machine. Out of scope: Cloudflare or GitHub platform bugs.

## Reviewer definition of done (optional)
Run `scripts/ci-local` and `npm test` in the worktree. Break each guarded property once (mutate a fixture or the workflow) and confirm the guard or test fails. Check the core is shared by both adapters and that validation and auth are not duplicated in adapters. Blocking: any Task A criterion unmet, any guard that passes a violation, any deploy path outside `deploy.yml`, any network or remote Cloudflare call in tests. Suggestions: everything else.

## Budget / stopping condition
Roughly 150 tool steps. Stop and report if a §5 tool version is unavailable or incompatible (propose the nearest pinned version), if a needed command is denied by the harness, or if the design is wrong in a way that changes a founder decision.

## Changes
none
