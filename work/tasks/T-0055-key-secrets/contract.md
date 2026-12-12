---
id: T-0055
title: Per-key secrets and whoami (R-0009 task K-1)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: boundary
---

## Objective
Publish keys must not depend on one laptop. On 2026-12-12 the founder accepted R-0009's decisions K1 to K7 as recommended ("Let's go with your recommendations for K1-K7"): one Worker secret per key, a secret holds either the key or its fingerprint, the old list stays until every client has moved. This task builds the Worker side: `authenticate` accepts `KEY_…` secrets beside the old list, and a new `whoami` tells a caller which label its key has and by which path, so the migration can be checked step by step. Read `docs/research/R-0009-publish-keys.md` §3.1, §3.4, §6, §7 and §8 (task K-1) before you start; they are the specification.

## Scope
- `packages/core`: `authenticate` (today in `packages/core/src/auth.ts`) accepts both the old `PUBLISH_KEY_HASHES` list and `KEY_…` secrets, exactly as R-0009 §3.1 says:
  - Names: only `KEY_E2E` (label `e2e`), `KEY_FOUNDER` (`founder`) and `KEY_AGENT_` followed by one or more of capitals, digits and `_` (label `agent:` plus the rest in lowercase with `_` as `-`). Decide and test the edge cases so no label is empty or ends up outside `agent:[a-z0-9-]+` (for example `KEY_AGENT_`, `KEY_AGENT__`). Every other name is ignored.
  - Values: a key (32 to 128 ASCII letters and digits) or `sha256:` plus 64 lowercase hex characters. Anything else opens nothing. A key-form value that is exactly 64 lowercase hex characters is refused (review note N1: a fingerprint pasted without its prefix must not become a working key). Today's keys are 64 hex and stay valid through the old list only.
  - The set of keys is built from the request's `env` on every request. Nothing about keys is kept in module scope or anywhere else between requests.
  - The same key in two `KEY_…` secrets authenticates nobody. A key in both the old list and a secret gets the secret's label. A missing or malformed `PUBLISH_KEY_HASHES` disables only the old list.
  - Comparison stays constant-time on hashes, as today. No key or fingerprint is ever logged or returned.
- A capability `whoami` in `packages/core/src/capabilities.ts`, exported from `packages/core/src/index.ts`, returning `{label, via}` with `via` either `legacy-list` or `key-secret`. `GET /v1/whoami` in `workers/api/src/http.ts` and an MCP tool `whoami` in `mcp.ts`; both answer alike, `unauthorized` (HTTP 401) without a valid key. No feature flag: it reveals only the caller's own label and the migration needs it. The rule from T-0043 holds for it as for every route: a key arriving with `Origin` or `Sec-Fetch-Site` is no key.
- `workers/api/src/env.ts` as far as needed to read `env` by name.
- `scripts/smoke`: one step that calls `whoami` with the deploy's key and requires label `e2e`; accept either `via` (the `e2e` key moves during the migration). One passing and one failing case in `workers/api/smoke-test/smoke.test.mjs`.
- `workers/api/README.md` documents `whoami` and the two ways a key is accepted. `infra/MANUAL.md` is not touched here (task K-2).
- Run before you report: `npm run check`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `npx vitest run --project view` (auth is shared), `shellcheck scripts/smoke`, and `scripts/deploy-guard` (it refuses hex and unicode escapes in Worker sources).
- Out: scripts other than `scripts/smoke` (K-2), `infra/`, `.github/`, removing the old list (K-3), the fixed-slot fallback, governance files. No new dependency.

## Acceptance criteria
1. In workerd tests: a key in a `KEY_…` secret is accepted with the right label in both value forms; a key in the old list still is; a short, malformed or bare-64-hex value opens nothing; the same key in two secrets is refused; names of the wrong shape (`KEY_GUEST`, `KEY_AGENT`, `KEY_agent_x`, and the empty-label cases) are ignored; a key in both the list and a secret gets the secret's label and `via: key-secret`; with `PUBLISH_KEY_HASHES` missing, and with it malformed, a `KEY_…` key still works; removing a secret from `env` between two calls refuses the key on the second call.
2. `whoami` over HTTP and MCP returns the same `{label, via}` for a valid key and `unauthorized` otherwise, including for a key sent with an `Origin` header.
3. Nothing that worked before breaks: all existing tests pass, and the smoke project passes with the new step.
4. After the deploy: the production smoke passes with today's `e2e` key, and `whoami` from a cloud session answers `agent:claude-code`, `via: legacy-list` (the executive checks this and appends it to the result).
5. Recorded after the merge as the migration reaches them, each appended to the result (R-0009 §8 K-1 criteria 3 to 5; they need a throwaway secret `KEY_AGENT_PROBE` in the Cloudflare dashboard, which only the founder may add or approve): the probe key answers `agent:probe`, `via: key-secret`; after the secret is deleted the key is refused for a minute, with the delay recorded; the rollback check with a changed secret. These do not hold up the merge. If the probe is refused, stop the migration and propose the fixed-slot fallback.

## Threat model
- **What is new:** a second way for a key to be accepted, driven by binding names, and a route that tells a key holder its label.
- **Publish keys:** no value other than the two forms may open anything; no binding other than the three name shapes may act as a key (in particular not `PUBLISH_KEY_HASHES`, `POSTHOG_…` or any other secret whose value happens to look like a key); a label a key gets must be one of `e2e`, `founder`, `agent:[a-z0-9-]+`, never `guest`; a deleted secret stops working on the next request of every running copy, so nothing is cached; clashes fail closed; an unauthenticated caller learns nothing from `whoami` or from timing about which keys or labels exist.
- **A key held as itself** in a secret can be read by any deployed version of the Worker (accepted by the founder as K2 "either"; `founder` and `e2e` are to hold fingerprints). The code must never log, echo or store a secret's value.
- **Take-down and what the viewer serves:** unchanged; the viewer has no keys. The view tests must still pass.
- **The reviewer checks:** each line above against the built code, by reading `authenticate` and by probing it in workerd with hostile `env` objects (odd names, prototype keys such as `__proto__` and `constructor`, non-string bindings such as the D1 and R2 objects, very many `KEY_…` entries) and hostile `Authorization` headers.

## Budget / stopping condition
About 100 tool steps. If `env` cannot be listed in the workerd test environment, stop and report; do not build the fallback.
Review rounds: 2
