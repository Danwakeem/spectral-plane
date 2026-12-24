---
task: T-0256
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: c87bfb2541540bd3b15876a436844b68f10da44a
verdict: pass
---

# T-0256 verification

The guard refuses every log-export setting the contract names, at the top level, under `env` and under `previews`, in both configs. I found no way to add a Tail Worker, Logpush or an `observability` destination that the guard accepts and wrangler reads.

## Blocking findings

None.

## Suggestions (none needs another round)

1. **Decide about the `otlp` binding before B3.** The guard accepts `"otlp": {"binding": "OTLP"}`. This is the Agents SDK's tracing binding (changelog of 2026-12-17; wrangler 4.172.0 or later, and the lockfile has 4.176.0). Cloudflare's tracing page says it records messages, system instructions, tool arguments and results, and error text by default, and that the account's agent-tracing settings can forward them to an external destination. It does not pass the log guard. It is not blocking: it carries agent spans only, not the Worker's logs; it does nothing until code passes `env.OTLP` to a framework and agent tracing is turned on for the account; and the contract does not name it. Adding `otlp` to the refused keys would be a small change, and it is the likeliest next way for chat content to leave.
2. **The set of bindings is not pinned.** The guard pins assets, `browser`, Durable Objects, the flags and now `observability`. Any other new binding passes: I tried `analytics_engine_datasets`, `pipelines`, `queues`, `k2`, `send_email`, `services`, `dispatch_namespaces`, `worker_loaders`, `vpc_services`, `hyperdrive` and `logfwdr`. None exports logs by itself; Worker code has to send something to it. So this is not a gap in this task. `logfwdr` (undocumented in what I read; its schema says "send to logfwdr") has no use here and could be refused with `otlp`.
3. **A date in the future passes the guard**, `2099-01-01` included, and so does `wrangler deploy --dry-run`. The built-ins test does catch it: it fails to start at that date. Whether Cloudflare refuses it at upload was not tested. No rule is needed while that test runs in CI.
4. **The `observability` message says what the value must be, not where to change it.** An editor has to find `API_OBSERVABILITY` or `VIEW_OBSERVABILITY` in `scripts/deploy-guard`. The other pinned settings read the same way.
5. **`observability` and the date are checked on the two Workers only.** A third config, should one be added, could name a destination. `deploy.yml`, whose shape is pinned, deploys only these two.

## What I checked

Everything ran in a scratch clone of the reviewed commit, installed with `npm ci` (wrangler 4.176.0). The shared `node_modules` has an older wrangler and was not used.

### 1. The guard's rules, both ways

The repository as it is passes. For each config, at the top level, under `env.production` and under `previews`:

| Tried | Result |
| --- | --- |
| `tail_consumers`: a service, `[]`, `null` | refused, named |
| `streaming_tail_consumers`: a service, `null` | refused, named |
| `logpush`: `true`, `"true"`, `1`, `null` | refused, named |
| `logpush: false` | accepted, as intended |
| `unsafe`: an object, `null` | refused, named |
| `observability`: log destinations, trace destinations, `null` | refused, with the wanted value |
| `compatibility_date`: `2026-08-03`, `null` | refused |
| `compatibility_date`: `2026-12-01` | accepted at the top level, refused under `env` and `previews` |

Forms of the date, top level: `2026-08-04` passes. `2026-08-04T00:00:00Z`, `2026-08-4`, `2026/11/01`, a leading or trailing space and `12026-01-01` are refused. Moving the date forward needs no change to the guard.

Ways round, each compared with what wrangler's own config reader returns:

| Tried | Guard | Wrangler |
| --- | --- | --- |
| Line comment, block comment, trailing comma, second document | refused: the config must be plain JSON | not needed |
| A string holding `//` and `/*` before `tail_consumers` | refused | reads the tail |
| `tail_consumers` or `logpush` with a `\u` escape in the key | refused | reads it |
| `tail_consumers` inside `__proto__` | refused | reads the tail |
| `observability` inside `__proto__` | refused | keeps the real one |
| The same key twice (`observability`, `logpush`, `env`), the bad one first | accepted | also takes the last, harmless one |
| `logpush` twice, `true` last | refused | not needed |
| Other case (`Tail_Consumers`, `tailConsumers`, `Logpush`, `Observability`) | accepted | ignores it |
| A NUL in the key | accepted | ignores it |

The guard strips no comments: `jq` must parse the file, so no comment trick applies. The duplicate-key and `__proto__` cases, and the bindings in suggestion 2, were tried on the API config only.

### 2. The `observability` pin

Pinning the whole value is right. Documentation read through Cloudflare's documentation search on 2026-12-23 and 24 (Workers Logs, Wrangler configuration, OpenTelemetry export, Tail Workers, Logpush, agent tracing): `observability.enabled` is shorthand for `logs.enabled` and does not turn on traces; logs are stored in Cloudflare by default; `logs.destinations` and `traces.destinations` are the keys that export. Other keys are `persist`, `head_sampling_rate`, `redact_query_string` and `issues`. The API's setting has no destination, so it goes to Workers Logs only. The Traces page says a later compatibility date may make `enabled` turn on tracing too: worth a look whenever the date is moved.

`streaming_tail_consumers`, which the result could not find documented, is in wrangler's schema and on the `cf` configuration page (experimental, `tailStream()` handler). Refusing it is right.

### 3. The guard's test file

679 passed, 0 failed. The diff has additions and the changed expected count, nothing else. `shellcheck` is clean on both scripts.

### 4. The built-ins test

It reads the date from the real configs. With both configs set to `2026-01-01` it fails (`No such module "node:async_hooks"` and `"node:diagnostics_channel"`); at `2099-01-01` it fails too. No hardcoded date is left in the tests.

### 5. The owner's line

The React condition starts with `role === "manage"`, and the role comes from `GET /_api/pages/<id>`. The new test asks that route as the owner and as a person with an edit grant. It is a real check: with the route changed to answer `manage` to everyone, it fails. It does not hold the React condition itself, which the contract allows and the result says.

### 6. Wording

- `infra/MANUAL.md`: the `deploy` run of #309's commit succeeded. The `apply` step prints `tofu apply` output, so its log is a fair first place for a record's ID. The new section is accurate. The changed text adds no account ID, token, new record ID or personal detail; the zone ID in the edited paragraph was already there.
- The list template's comment and `workers/api/README.md` match `ids()`: only a-z and 0-9 are kept, the name is cut at 40 characters including `item-` (so 35), and a repeat gets a number in drawing order.

### 7. No behaviour change

No `wrangler.jsonc` and no file in a Worker's `src` changed. The only file under `packages/` is the list template, comment lines only.

### 8. Runs

| Check | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | pass |
| `scripts/deploy-guard`, `scripts/infra-guard`, `scripts/infra-validate` | pass |
| `wrangler deploy --dry-run`, both configs | accepted |
| view project | 517 passed (19 files) |
| workers project | 1884 passed (76 files) |
| smoke project | 55 passed |
| browser, `log-guard` only | 1 passed |

## Not checked

- The live Cloudflare account: whether a Tail Worker, Logpush job, export destination or agent tracing was set in the dashboard.
- The rest of the browser tests, and `scripts/infra-gate.test.sh`.
- The infra run after the merge, which must show no change.
