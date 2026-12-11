---
task: T-0016
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: f849dce1ec0cf077ccba23043672772bd015dcb4
verdict: pass
---

## Criteria

Reviewed `f849dce` (`git rev-parse HEAD`). `git diff c44ec79 f849dce --stat` shows only `work/tasks/T-0016-remove-spectral-example/contract.md` (2 lines); against `origin/main` the contract differs only in `status: proposed` → `status: in-review`. Test runs below were made on the tree at `c44ec79`; no code or test file differs at `f849dce`.

1. **No source file outside tests refers to `spectral-example`** → pass.
   `grep -rln "spectral-example" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees . | grep -v "^./work/tasks/\|^./docs/research/"` →
   `scripts/agent-flags.test.sh`, `workers/view/test/fixtures/before-images/api.mjs`, `workers/view/test/fixtures/before-images/view.mjs`, `workers/view/test/security-headers.test.mjs`: all tests or frozen test fixtures. Removed from `workers/api/src/http.ts` (the `/healthz` lookup and the `isFlagEnabled`/`principalOf` imports), `packages/core/src/log-guard.ts` (`FlagKey` and the `writeRecord` check), `scripts/smoke` and `workers/api/README.md`.
   `npm run check` → `tsc -p tsconfig.json`, no errors.
   `npx vitest run --project workers` → `Test Files 10 passed (10)`, `Tests 455 passed (455)`.
   `npx vitest run --project view` → `Test Files 9 passed (9)`, `Tests 376 passed (376)`.
   `npx vitest run --project smoke` → `Test Files 1 passed (1)`, `Tests 27 passed (27)`.

2. **The prod smoke passes after the change** → after deploy, not verifiable before merge.
   Pre-merge evidence: `bash -n scripts/smoke` → parses. `grep -n 'e2e_flag\|e2e_ms\|flag_state\|example' scripts/smoke` → no matches, so no remaining step reads the removed variables. `$elapsed` is still set by the request helper (scripts/smoke:127, :140) and still used by the image step (:732). The version gate loop (`api_probe "API version" yes` ×3, then `api_probe healthz no`) is unchanged and needs only `version` from `/healthz`, which is still returned. The smoke suite against both Workers in workerd passes (27/27).

3. **`scripts/agent-flags list` no longer shows `spectral-example`** → after deploy, not verifiable before merge (the executive deletes the flag in PostHog after the deploy). Until then nothing reads the flag, so its state has no effect.

## Adversarial checks
not applicable

## Alignment

- Scope: matches the contract. `/healthz` keeps `status` and `version` (http.ts: `return json({ status: "ok", version: env.CF_VERSION_METADATA?.id })`). Flag client, its tests and `scripts/agent-flags` are kept. Tests that used `/healthz` to observe flag state now use an update (`spectral-revise`), which is a real flagged route.
- Non-goal respected: no change to `workers/api/src/flags.ts` (evaluation behaviour).
- Boundaries: publish keys, take-down and what the viewer serves are untouched by the diff. The authorization matrices (API: "flags cannot change security or authorization"; viewer: "flags cannot change what the viewer answers") still run across on/off/unavailable/quota and still prove the states differ, now via whether an update is accepted.
- README: `workers/api/README.md:22` (`/healthz` needs no key), `:26` (`200 {"status":"ok","version":"<Worker version id>"}`) and the Cache paragraph match the code; the "Example flag" paragraph is gone. `:197` (smoke waits for the deployed version via `/healthz`) is still accurate.
- Author's reported losses, weighed:
  (a) "identifiers sent to PostHog" no longer covers no key / wrong key via a route. Lost coverage only, not a behaviour change: no route now asks a flag for a caller without a valid key (revise and images ask after the key check), "is not asked about a caller without a valid key" (flags.test.ts:477) shows nothing is sent, and the label→`guest` mapping is still tested directly (flags.test.ts:312-323, `flagDistinctId`). Suggestion at most.
  (b) No flag-failure log line from the real API entry. Lost coverage only: the log line is still tested through the provider in a bundled Worker for all reasons (log-guard.test.mjs:150-165) and `writeRecord` still accepts the two live keys. Suggestion.
  (c) Smoke line `healthz as e2e took … ms` removed. It was never judged (printed only) and measured flag evaluation that `/healthz` no longer does; keeping it would be misleading. Not a regression.

## Blocking issues

None.

## Suggestions

- If a route that evaluates a flag for a valid non-`e2e`/non-`agent:` label (e.g. `founder`) matters, an end-to-end row for that `guest` case through an update would restore what (a) lost; the direct `flagDistinctId` test covers the mapping today.
- A workerd test that shows a `{"event":"flag",…}` line from the real API entry (e.g. an update while PostHog answers 500) would restore (b).
