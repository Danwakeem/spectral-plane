# T-0256 result: the guard refuses log export and an old compatibility date

No stopping condition was met: neither config had a setting the new rules refuse, and `observability` sends nothing beyond Workers Logs. No Worker code or `wrangler.jsonc` changed (`page-templates/list.ts` has a comment change only).

## Scope 1: `scripts/deploy-guard`

| Rule | Where it applies | Failing cases in `deploy-guard.test.sh` (both Workers, top level and `env.x`) |
| --- | --- | --- |
| No `tail_consumers` (any value, `[]` included) | every wrangler config | a service; `[]` |
| No `streaming_tail_consumers` | every wrangler config | a service |
| No `logpush` except `false` | every wrangler config | `true`, `"false"`, `null`; `false` passes |
| No `unsafe` | every wrangler config | `unsafe.bindings` |
| `observability` exactly as each Worker has it | the two Workers | API: a destination, `invocation_logs: true`, traces, absent, other under `env`. Viewer: `enabled: true`, a destination, absent, other under `env` |
| `compatibility_date` present, a real `YYYY-MM-DD`, 2026-08-04 or later | the two Workers | `2026-08-03`, absent, `2026-9-1`, `2027-02-30`, trailing newline, `latest`, a number; `2026-08-04` and `2027-01-15` pass |
| No other date under `env` | the two Workers | `2026-08-03` and `2026-12-01`; the same date passes |

The test's expected check count went from 614 to 679. No existing case changed.

## What `observability` sends where

| Worker | Setting | Meaning |
| --- | --- | --- |
| `spectral-api` | `{"enabled": true, "logs": {"invocation_logs": false}}` | Workers Logs only, stored in our Cloudflare account: the Worker's own log lines, no per-request invocation log. `enabled` does not turn on traces. No `destinations`, so nothing is exported |
| `spectral-view` | `{"enabled": false}` | No logs kept |

**Verified** from documentation read 2026-12-23: `developers.cloudflare.com/workers/observability/logs/workers-logs/`, `/workers/wrangler/configuration/` (read in part: the first 100,000 characters), `/workers/observability/opentelemetry-export/` (documentation search), `/workers/observability/logs/logpush/`, `/logs/tail-workers/` and `/workers/runtime-apis/nodejs/diagnostics-channel/` (documentation search).

**Not verified:** the live account. Whether a Logpush job, an export destination or a Tail Worker was set in the dashboard was not looked at; the guard reads only the repository. `streaming_tail_consumers` was not on any page read today; it is refused because the contract names it.

## Scope 2: the built-ins test

`log-guard-builtins.test.mjs` hardcoded the date once, and its main runs took another hardcoded date from `test/workers.mjs`. Both now read it from the configs (`compatibilityDate()` in `workers.mjs`; each Worker gets its own).

## Scope 3: `infra/MANUAL.md`

- Durable Objects: the first deploy (PR #309) needed no further permission (taken from the contract); what to do if a later class is refused stays.
- Recording a record's ID: the `apply` step's log first; never the `AAAA` at `speck.page` itself.
- New short section "Logs stay in Workers Logs".

## Scope 4: the owner's line

The role decision is in React (`routes/page-comments.tsx`: `manages = role === "manage"`, `viewOnlyData = manages && …`), on the `role` that `GET /_api/pages/<id>` answers. One new test in `workers/api/test/app-page-state.test.ts`: on a public page with saved data and visitors off, the owner is answered `role: "manage"` and an edit grantee `role: "edit"`, both with `visitorsCanChange: false`. So the role is the only thing that keeps the line from an editor. The test holds the answer, not the React expression; no browser test was added.

## Scope 5: wording

The list template's comment and `workers/api/README.md` now say a tick follows its item only while the item keeps its id, and when it does not. No behaviour change. `workers/view/README.md` and the API README also name the new guard rules.

## Checks

Run in a scratch copy with the lockfile's versions (wrangler 4.176.0, miniflare 5.20261216.0; the shared `node_modules` has wrangler 4.170.0).

| Check | Result |
| --- | --- |
| `scripts/deploy-guard` | ok, 2 configs |
| `bash scripts/deploy-guard.test.sh` | 679 passed, 0 failed |
| `scripts/infra-guard` | ok |
| `wrangler deploy --dry-run`, both configs | both accepted |
| view project | 517 passed (19 files) |
| workers project | 1884 passed (76 files) |
| smoke project | 55 passed |
| browser tests | 374 passed, 3 skipped (41 files) |
| `npm run check`, `npm run lint:react` | pass |
| `shellcheck` on the two changed scripts, `scripts/shadowing.test.sh` | clean; 50 passed |

Not run: `scripts/infra-gate.test.sh` (it fails in this session because of its `rm` wrapper; its files did not change). The infra run that follows the merge must show no change.
