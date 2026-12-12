---
task: T-0055
author: worker
---

## Summary

`authenticate` now accepts publish keys from `KEY_…` secrets beside the old `PUBLISH_KEY_HASHES` list, and a new `whoami` (HTTP `GET /v1/whoami` and MCP tool `whoami`) returns `{label, via}`. Criteria 1 to 3 are met. Criteria 4 and 5 belong to the executive after the deploy and are not claimed here.

## What changed

- `packages/core/src/auth.ts`: `authenticate(key, env)` now takes the request's `env` (was the list string). Per request it lists `Object.keys(env)` (own names only), keeps names of the three shapes whose value is a string, turns each value into a fingerprint (`sha256:` plus 64 lowercase hex taken as is, or a key of 32 to 128 letters and digits hashed), and compares with the presented key's hash by a comparison that does not stop at the first difference. Exactly one match gives `{label, via: "key-secret"}`; two or more give nobody (also when the old list holds the key); none falls through to the old list (`via: "legacy-list"`). A missing, empty, malformed or non-object list disables only the list. Nothing is kept at module scope. Nothing is logged or returned except the label. `AgentPrincipal` gains an optional `via`.
- `packages/core/src/capabilities.ts`, `index.ts`: capability `whoami(ctx)` (unauthorized unless the principal came from `authenticate`), exported with `KeyPath`.
- `workers/api/src/context.ts` (passes `env`), `env.ts` (comment), `http.ts` (`GET /v1/whoami`, no flag), `mcp.ts` (tool `whoami`, registered last so existing tool indexes hold). The `Origin` / `Sec-Fetch-Site` rule is in `principalOf`, so it covers `whoami` like every route.
- `scripts/smoke`: step "HTTP whoami: label e2e" (label `e2e`, either `via`, exactly two fields). `workers/api/smoke-test/smoke.test.mjs`: the new line in the passing case and one failing case (a whoami naming another label).
- `workers/api/README.md`: route table, MCP tools, new "Publish keys" section, configuration table.
- Tests: `workers/api/test/keys.test.ts` (new, 45 tests); `api.test.ts` lists `whoami` among the MCP tools.

## Name edge cases (decisions)

The pattern is `KEY_E2E`, `KEY_FOUNDER`, or `KEY_AGENT_` + words of `[A-Z0-9]+` joined by single `_`. So `KEY_AGENT_`, `KEY_AGENT__`, `KEY_AGENT__X`, `KEY_AGENT_X_` and `KEY_AGENT_X__Y` are ignored: no empty label and no leading, trailing or doubled hyphen. Mapping to labels is one to one, so two names never give the same label. Also ignored: `KEY_AGENT`, `KEY_GUEST`, `KEY_agent_x`, `KEY_AGENT_x`, non-ASCII, a trailing newline or space, `KEY_E2E_`, `PUBLISH_KEY_HASHES`, `POSTHOG_…`. No length limit on the name.

## Evidence

1. Criterion 1, `npx vitest run --project workers workers/api/test/keys.test.ts`, 45 of 45 pass. Both value forms with correct labels; the old list still works; short, over-long, newline, upper-case-hex, wrong-prefix and bare-64-hex values open nothing (also when the bare fingerprint is presented as the key); the same key in two secrets (either form, and with the old list also holding it) is refused while other keys work; 24 wrong-shape names, including `__proto__` and `constructor`, are ignored; non-`KEY_` bindings holding key-like values never act as keys; a key in both gets the secret's label and `key-secret`; with `PUBLISH_KEY_HASHES` missing, empty, not JSON, an array, `null`, a string or a number a `KEY_…` key still works; removing a secret between two calls refuses the key on the second, both on a plain object and on the real workerd `env` through HTTP and MCP. Hostile `env` objects: D1/R2 objects, objects with `toString`, numbers, `null`, arrays, functions, an inherited name, JSON-parsed own `__proto__` and `constructor`, 500 secrets; hostile presented keys (empty, padded, 100,000 characters, NUL, non-ASCII).
   Listing `env` works in workerd: the tests add and delete a secret on the real `env` and `whoami` follows. This is the local runtime only; production is criterion 5 of the contract.
2. Criterion 2, same file: `whoami` returns the same `{label, via}` over HTTP and MCP for the old list, a `KEY_AGENT_…` secret and a fingerprint-form `KEY_FOUNDER`; with no key, a wrong key, an unknown key, a bare-hex key, and valid keys sent with `Origin` or `Sec-Fetch-Site` it answers HTTP 401 `unauthorized` (identical bodies, `WWW-Authenticate: Bearer`) and an `isError` result with the same error over MCP. `POST /v1/whoami` is a 404.
3. Criterion 3, tails of the runs (all after the final edit):
   - `npm run check`: `tsc -p tsconfig.json` exit 0
   - `npx vitest run --project workers`: Test Files 14 passed (14); Tests 539 passed (539)
   - `npx vitest run --project smoke`: Test Files 1 passed (1); Tests 42 passed (42)
   - `npx vitest run --project view`: Test Files 10 passed (10); Tests 395 passed (395)
   - `shellcheck scripts/smoke`: exit 0, no output
   - `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`
   - `scripts/work-check lint`: `work-check: 52 task(s) ok`

## Not tried

- Production behaviour: listing `env` in a deployed Worker, and the minute after a secret is deleted (contract criteria 4 and 5).
- `npm run test:browser` and the script suites: nothing they cover changed.
- The timing of comparisons was not measured; the comparison does not stop at the first difference, and the time depends on the number of keys, which is not secret.

## Notes for the reviewer and executive

- A key found by the old list and by a duplicated pair of secrets is refused (clash among secrets wins over the list). The contract says duplicates authenticate nobody; this is the reading that fails closed.
- The worktree had no `node_modules` of its own, so `@spectral/core` resolved to the main checkout's older code and tests failed in confusing ways. I linked `node_modules/@spectral/*` (and `@ui-sdk`) into the worktree (ignored by git) and cleared the stale vitest cache. Reviewers using this worktree should check which `packages/core` their run resolves to.

## Proposals

- K-2 can rely on `via` and `whoami` as built; the `via` field goes away in K-3.
- Consider a log-free `deploy-guard` check that no `wrangler.jsonc` `vars` holds a `KEY_…` name (already planned for K-2).

## Proof after the merge (2026-12-12)

Merged as `fba7b42` (PR #94). The deploy and its smoke succeeded, with the new `whoami` step.

**Criterion 4.** From the executive's cloud session, `GET /v1/whoami` answered `{"label":"agent:claude-code","via":"legacy-list"}`, 200.

**Criterion 5, the probe (founder: "Probe: A").** The executive made a throwaway key of 48 letters and digits and added and deleted the secret `KEY_AGENT_PROBE` on `spectral-api` through the Cloudflare connector (`PUT` and `DELETE …/workers/scripts/spectral-api/secrets`). The executive's session cannot present another key: its network proxy replaces every `Authorization` header sent to the API host (a random key, `Basic abc` and no header at all each answered `agent:claude-code`). So the founder approved a second cloud environment, "Spectral key probe", which allows only the API host and holds no key, and a helper session there called `whoami` with the probe key about every 0.7 seconds and printed each change. Times are UTC; the connector's clock and the helper's clock are different machines.

| Step | Connector call finished | Helper saw |
| --- | --- | --- |
| Add (first run) | 12:41:33.4 | first `{"label":"agent:probe","via":"key-secret"}` 200 at 12:41:34, steady until that helper stopped at 12:47 |
| Add | 13:05:29.9 | first 200 at 13:05:30.6; then 401 at :31.3, 200 at :32.1, 401 at :38.0, 200 from :38.7 on |
| Delete | 13:06:26.6 | 401 at 13:06:26.9, steady |
| Add | 13:07:06.3 | 200 at 13:07:07.1, steady |
| Delete | 13:07:24.8 | still 200 at 13:07:25.6; 401 at 13:07:27.8, then 401 without a change until the helper stopped at 13:09:43 |

What this shows:
- **The Worker can list its secrets in production** (`Object.keys(env)`), the one thing R-0009 could not verify. The fixed-slot fallback is not needed.
- **A deleted key is refused** within about 3 seconds, and stayed refused for the 2 minutes 16 seconds watched after the last deletion (the criterion asks for one minute).
- **A new key is not accepted everywhere at once**: for about 8 seconds after an add, some requests were still refused. Wait ten seconds before judging a new key.
- Each add or delete of a secret made a new deployment of the Worker; no code deploy was running at the time.

Afterwards the Worker's secrets were listed again: only `PUBLISH_KEY_HASHES`. The session's own key still answered `agent:claude-code`. The probe key is dead; it appears in this session's and the helpers' transcripts, nowhere in the repository.

**Not done: the rollback check** (R-0009 §8 K-1 criterion 5: does `wrangler rollback <version> --yes --message …` proceed when a secret changed between versions?). It needs `wrangler` with the deploy token, which a session does not have, and it would roll production back. It stays open for K-2, to be run by the founder or from CI; until then `infra/MANUAL.md` should say that an automatic rollback may fail, or may bring a deleted key back, after a key change.

Also not done: a third helper refused to run the loop, and a fourth was not allowed to start; the table above comes from the two that ran.
