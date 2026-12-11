---
task: T-0048
author: worker
---

**Everything in the contract was run, except criterion 5 (after merge, in a cloud session; it is the executive's).** I did not call production.

## Summary

- `scripts/agent-key.lib`: new `setup_curl_env`, which sets `CURL_ENV`, the whole environment curl gets. Default: `PATH` and `LC_ALL=C` (as before). With `SPECTRAL_AGENT_PROXY=session`: also `HTTPS_PROXY` (from `HTTPS_PROXY`, else `https_proxy`) and `CURL_CA_BUNDLE` if set, nothing else. Any other non-empty value, or `session` with no proxy in the session, dies with one line before anything is sent. No message prints the proxy address.
- `scripts/agent-artifact` and `scripts/agent-publish` call it at start and run `env -i "${CURL_ENV[@]}" curl`. `agent-flags` is untouched. Key loading is untouched.
- `workers/api/README.md`: the cloud-session paragraph next to the key paragraph (placeholder of 64 zeros, mode 600, why it is safe).
- Tests in both suites (`scripts/agent-artifact.test.sh`, `scripts/agent-publish.test.sh`).

## Acceptance criteria

1. Off by default: both suites' existing tests pass unchanged; new test "proxy off by default" sets `HTTPS_PROXY` and `CURL_CA_BUNDLE` and the stub curl's environment names are exactly `LC_ALL PATH`.
2. On: the stub curl's names are exactly `CURL_CA_BUNDLE HTTPS_PROXY LC_ALL PATH` with the session's values (the `https_proxy` fallback is the one tested; `ALL_PROXY` set in the caller is not passed); the key is on stdin only (`header_ok`); the suites' per-run leak check (argv, env, child records, output) passes; the proxy credentials never appear in output.
3. `SPECTRAL_AGENT_PROXY=yes`, `=Session` (and `=1` in publish): exit 1, output exactly `agent-artifact: SPECTRAL_AGENT_PROXY must be exactly 'session' (or unset)`, stub curl never called. `session` with no proxy: exit 1, one line, nothing sent.
4. Commands run:
   - `PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null 2>&1 | tail -5`: `agent-artifact.test: 1020 passed, 0 failed`
   - `... scripts/agent-publish.test.sh`: `agent-publish.test: 486 passed, 0 failed`
   - `... scripts/shadowing.test.sh`: `shadowing.test: 50 passed, 0 failed`
   - `shellcheck` on `agent-artifact`, `agent-publish`, `agent-key.lib` and both test files: clean.

## Not done / suggestions

- Criterion 5 not run (needs the merged script in a cloud session).
- The proxy value is passed to curl as `env` arguments, so it is in the short-lived `env` process's argv (readable by same-user processes while it runs). It is not the publish key. Passing it some other way would change the "environment" shape the contract asks for.
- `--help` is also refused when the variable is bad, because the check runs first.
