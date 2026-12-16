---
id: T-0149
title: Tests: two wall-clock budgets that fail on a slow CI runner
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
CI on pull request #194 (2026-12-16) failed on a runner about 1.6 times slower than usual (log: `/tmp/spectral-plane/T-0149/ci194.log`), in two places that measure wall-clock time. Make both hold on a slow runner without losing what they protect.

1. `workers/api/smoke-test/smoke.test.mjs` (the `smoke` project in `vitest.config.ts`, `testTimeout: 30_000`): 54 cases timed out at 30 s. Each case runs `scripts/smoke` from its start against local Workers until the step it tests; the full pass takes about 23 s on a normal runner and grows with every step added to `scripts/smoke` (AGENTS.md asks for a step per capability).
2. `workers/api/test/share-metadata.test.ts`, "the check is quick on a page near the size limit": `expect(Date.now() - from).toBeLessThan(200)` measured 207 ms.

## Scope
- **Smoke project.** Measure how long the full pass and the slowest "fails on…" cases take locally. Then choose and justify in `result.md` one of: (a) a per-test limit for the `smoke` project sized as a budget for a long sequential script (say what multiple of the normal full pass it is, and why a real hang is still caught: `scripts/smoke` has its own limits per request and per gate); (b) making the cases cheaper (for example the script skipping to the step under test is NOT acceptable if it changes what `scripts/smoke` does in production; a test-only shortcut must not exist in the production path). Raising the limit is acceptable here because the limit is a budget for a script of known, growing length, not a wait that hides a race; say so plainly and show the numbers. Do not change `scripts/smoke`'s production behaviour.
- **The 200 ms check.** It protects against a slow (quadratic) reading of a large page. Replace the absolute number with a measure that does not depend on the runner's speed: for example compare against the time of a small page measured in the same test (a ratio bound), or count work instead of time if the code allows it without a product change. Show that the test still fails when the protection is removed (find what makes the check quick in `shareMetadataRefusal` and break it temporarily; do not commit the break).
- Look once through the test suites for other absolute wall-clock assertions of this kind (`Date.now()`, `performance.now()` compared with a constant) and list them in `result.md`; fix only ones as fragile as this one, and say which you left and why.

## Acceptance criteria
1. `npx vitest run --project smoke` passes with every case finishing in at most half of the new per-test limit on this machine when it is not loaded; `result.md` gives the measured times.
2. The share-metadata check passes with the CPU held busy (for example 8 busy loops) ten times in a row, and fails when the protection is removed.
3. No test removed, skipped or weakened in what it protects.
4. `npm run check`, `npx vitest run --project workers share-metadata`, `npx vitest run --project smoke`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 40 tool steps.
Review rounds: 1
