---
id: T-0255
title: "In-app agent B3a: the nodejs_compat flag, alone"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017, AP-025]
risk: boundary
---

# T-0255: in-app agent B3a — the `nodejs_compat` flag, alone

## Objective

The in-app agent will use Cloudflare's Agents SDK (FDN-112). R-0028 §3 says the `agents` package requires the `nodejs_compat` compatibility flag [its source S45], that `workers/api/wrangler.jsonc` has only `global_fetch_strictly_public`, and that the flag applies to the **whole API Worker** and makes more built-in modules available, "which matters for our log guard (`log-guard.ts` and the `node:console` alias exist because built-ins can go around it). Whether it opens a new way to log is not verified." So the flag gets its own build, before any code needs it.

Turn the flag on for `spectral-api` only, prove nothing that worked changes, and settle the log-guard question from evidence.

## Scope

1. **Is it still needed, and in what form.** Read Cloudflare's documentation today (the `agents` package's requirements, the `nodejs_compat` flag and what it enables at our `compatibility_date`, any narrower flag): state exactly which flag(s) the current `agents` and `@cloudflare/ai-chat` versions require and what each turns on. If a narrower setting satisfies the package, prefer it and say why. Do not install the packages into the product in this task (a scratch install to read their requirements is fine).
2. `workers/api/wrangler.jsonc`: add the flag. The viewer Worker's config is not changed. `scripts/deploy-guard` (+ its test): the API Worker's `compatibility_flags` are pinned to exactly the approved list; the viewer's stay as they are; any other flag on either is refused.
3. **The log guard.** Read `workers/api/src/log-guard.ts`, the `node:console` alias and `workers/view/browser-test/log-guard.test.mjs` to learn what the guard promises (what must never reach a log). With the flag on, list every built-in that could write to the Worker's logs or stdout/stderr (`node:console`, `node:process` stdout/stderr, `node:util` `debuglog`/`inspect` paths, `node:diagnostics_channel`, `node:async_hooks`, `process.emitWarning`, uncaught-exception printing, anything else the flag adds at our date), and for each show by a test in workerd whether a call through it reaches the log around the guard. Extend the guard and its tests to cover any that do. If one cannot be covered, **stop and report**: that is a finding for the founder, not something to accept quietly.
4. **Nothing else changes.** With the flag on: the bundle size and startup time of the API Worker before and after (dry run; say the numbers), globals that appear (`process`, `Buffer`, `global`) and whether any of our code or a dependency behaves differently when they exist (search for `typeof process`, `typeof Buffer`, `globalThis.process` in `packages/`, `workers/` and the bundled dependencies of the API Worker; say what you found for each hit).
5. The vitest workers project config and the test fixtures match the real config's flags, so tests run under the same flags as production.
6. `workers/api/README.md` and `infra/MANUAL.md` only where they state the Worker's flags.

Out of scope: installing or importing `agents`; the `ai` binding; any behaviour.

## Acceptance criteria

1. `npx wrangler deploy --dry-run` with the lockfile's wrangler accepts the config (never a real deploy); `scripts/deploy-guard` passes and refuses another flag on either Worker; its test passes.
2. The log-guard tests (workers and the `log-guard` browser test, which bundles with the real config) pass, with a test for each built-in path in scope 3.
3. The workers, view and smoke projects, `npm run check`, `npm run lint:react` and the full browser suite pass with no existing assertion changed.
4. `result.md` answers scopes 1, 3 and 4 with evidence, each statement marked verified (source) or not verified.
5. Unlike the Durable Object class, a flag can be rolled back: say so from the documentation, and what the deploy's rollback does if the smoke fails.

## Threat model

- **Logs.** The guard exists so that secrets (keys, tokens, session values) never reach a log. A new built-in path around it is the risk this task exists to close.
- **The three boundaries** depend on the same Worker: no request path may behave differently. The public viewer's Worker is untouched.
- **Charges.** A compatibility flag costs nothing; no new binding or product.

## Budget / stopping condition

Stop and report on the finding in scope 3, if the flag changes any existing behaviour that a test or the smoke shows, or if the current `agents` package no longer needs it (then the right change may be no change).

Review rounds: 2
