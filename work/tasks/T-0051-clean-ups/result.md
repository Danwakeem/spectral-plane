# T-0051 result

All commands were run. Nothing was left unrun. Run from `.worktrees/T-0051`.

## Items

1. **smoke, guest change** (`scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`, `workers/api/README.md`): removed the "guest writes OFF, not checked" branch; the guest steps always run. A guest flag that reads off now fails with `smoke: FAIL: state: guest change: status 404, want 200 (attempt 5)` (the existing 5-attempt retry still applies). The whole-state skip is unchanged. The "guest writes off" smoke test now expects that failure (exit 1, no `PASS`); the full-run test is the passing case. README paragraph updated.
   - `npx vitest run --project smoke` -> `Tests  38 passed (38)`
2. **`state ID wait` and a failing sleep** (`scripts/agent-artifact`): `wait "$!" || die "cannot wait: sleep failed"`, so it exits 1 with one line. Test: the `sleep` stub fails when `sleep-fails` exists; the wait makes 1 ask and prints exactly `agent-artifact: cannot wait: sleep failed`. Existing wait tests unchanged.
3. **`--help` with `SPECTRAL_AGENT_PROXY=yes`**: `agent-artifact` called `setup_curl_env` before reading the command; moved it after the argument `case`, so `--help` no longer sees the proxy value (a bad value with valid arguments still stops with the same line; with a usage error, the usage error comes first). `agent-publish` already handled `--help` before `setup_curl_env`, so it needed no code change; I added a test to each suite.
4. **Exact `5.0` message** (`scripts/agent-artifact.test.sh`): split out of the bad-answer loop; `says` checks the whole output (the plain-integer line plus the two unknown-outcome lines), exit 3, no stdout.
5. **deploy-guard suite**: two cases. `header-constants.ts` naming `Access-Control-Allow-Origin` passes; `workers/view/src/state.ts` naming it is rejected with `names an SDK-only header or value`. `EXPECTED_CHECKS` 535 -> 537.
6. **Documents**:
   - `workers/view/README.md`: unchanged. Line 49 already says `/s/` never redirects because a redirect would let a page reach any path on the origin; nothing to add.
   - `docs/research/R-0008-push-delivery.md` line 112: "off unless the configuration sets `automations` to true" corrected to on by default (default true; set false to disable), as far as T-0045's `verification.md` (Suggestion 1: `config.ts` lines 59-61, `automation.ts` line 391) shows. I did not read OpenCode's source myself.
   - `docs/research/R-0007-shared-state-design.md` (two places, the T-0043 description in section 4 and the plan): now says a request with `Origin` or `Sec-Fetch-Site` is treated as having no key on `/v1` and MCP (401 `unauthorized`), and that the content type is not checked. Based on T-0043's `result.md` and `workers/api/src/context.ts` line 16.

## Commands and results

- `PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null` -> `agent-artifact.test: 1025 passed, 0 failed`
- `PATH=/usr/bin:/bin bash scripts/agent-publish.test.sh </dev/null` -> `agent-publish.test: 488 passed, 0 failed`
- `bash scripts/deploy-guard.test.sh </dev/null` (normal PATH) -> `deploy-guard.test: 537 passed, 0 failed`
- `PATH=/usr/bin:/bin bash scripts/deploy-guard.test.sh </dev/null` -> `536 passed, 1 failed`; the one failure is `parsed deploy.yml: step ids and conditions` (`ruby: command not found`), the known ruby case, which passes with the normal PATH.
- `npx vitest run --project smoke` -> `38 passed (38)`
- `shellcheck scripts/smoke scripts/agent-artifact scripts/agent-publish scripts/*.test.sh` -> clean (one `SC2016` disable comment on the line that has backticks as text)
- `scripts/work-check lint` -> run after this file was written (see the report)

## Notes

Contract `status:` is `in-review`. No out-of-scope files were touched.
