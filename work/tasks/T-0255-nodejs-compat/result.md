# T-0255 result: the flag is not needed, and it was not added

## Summary

- **The contract's premise does not hold.** Both Workers have `compatibility_date` 2026-11-01. From 2026-08-04 a Worker has `nodejs_compat` and `nodejs_compat_v2` on by default. So Node's built-ins, `process`, `Buffer` and `global` have been there all along, on both Workers, as far as the documentation and local `workerd` show.
- **No Worker config changed** (scope 1: the narrowest setting that satisfies `agents` is no flag). R-0028 §3's "`wrangler.jsonc` has only `global_fetch_strictly_public`" is true of the file, not of the runtime.
- **The log guard already covers every path to the log that was tried.** `log-guard.ts` and the alias are unchanged; tests now hold this path by path.
- **One thing passes the guard:** `node:diagnostics_channel` publishes reach a Tail Worker. Not the log, and neither Worker has a tail consumer.
- `scripts/deploy-guard` now pins the flags of both Workers.

## Scope 1: which flags

| Statement | Status |
| --- | --- |
| The current versions are `agents` 0.38.1 and `@cloudflare/ai-chat` 0.13.0 | verified (`npm view`, 2026-12-23) |
| `agents` "requires the `nodejs_compat` compatibility flag" | verified (developers.cloudflare.com/agents/getting-started/add-to-existing-project/, read 2026-12-23) |
| `@cloudflare/ai-chat` states no flag of its own; it peer-depends on `agents` | verified (`npm view`; no `nodejs_compat` in its `dist`) |
| From compatibility date 2026-08-04, `nodejs_compat` and `nodejs_compat_v2` are on by default and "are not used"; new configurations should omit them | verified (workers/runtime-apis/nodejs/ and workers/configuration/compatibility-flags/, read 2026-12-23) |
| With our date and only `global_fetch_strictly_public`, `process`, `Buffer`, `global`, `setImmediate` exist and 68 `node:` modules import, the same as with `nodejs_compat` added. With `no_nodejs_compat` and `no_nodejs_compat_v2` they do not | verified (probe in `workerd` 1.20261216.1) |
| `Agent` and `AIChatAgent`, bundled, import `node:async_hooks`, `node:crypto`, `node:diagnostics_channel`, `node:os`, `path` and `cloudflare:email` | verified (scratch install, wrangler 4.176.0 dry run) |
| `nodejs_als`, the one narrower flag, gives `AsyncLocalStorage` only, so it would not be enough if anything were needed | verified (same nodejs page) |
| What `nodejs_compat` turns on at our date: every module and `process` behaviour whose default date is 2026-11-01 or earlier (table on the compatibility-flags page). `nodejs_process_version_24` is later (2026-11-24) and off | read in part: the fetched page was truncated past 100,000 characters |
| `agents` also needs Wrangler 4.145.0 or later (we have 4.176.0) and, for tests, `@cloudflare/vitest-plugin` 1.9.1 or later | verified (the add-to-existing-project page) |
| Raw `workerd` accepts a redundant `nodejs_compat` at our date and starts | verified (local). Whether Cloudflare's upload API accepts it: not verified |

If the founder or the executive wants the flag written down anyway, it is one line in `wrangler.jsonc` and one in `API_FLAGS` in `scripts/deploy-guard`. It would change nothing, and the documentation says to leave it out.

## Scope 2: the deploy guard

`check_compat_flags`: the API Worker's `compatibility_flags` are exactly `["global_fetch_strictly_public"]`, the viewer has none, and neither may set them under `env`. Ten new cases refuse `nodejs_compat`, `no_nodejs_compat`, `nodejs_als` and a repeated flag (`EXPECTED_CHECKS` 604 → 614). A missing flag is still reported by the existing check.

The guard does not pin `compatibility_date`, which now decides more than the flags do.

## Scope 3: the log guard

Method: each path ran in `workerd` once without the guard (is it a way to print at all?) and once with it. Kept as `workers/view/test/log-guard-builtins.test.mjs` over `test/fixtures/builtin-paths.mjs`. The printing paths are also added to the existing `leak.mjs` fixture, so both Workers' real entries, under the test bundler and under Wrangler's (`browser-test/log-guard.test.mjs`), run them too.

All rows are verified in local `workerd` 1.20261216.1; production's runtime was not tried.

| Path | Without the guard | With it |
| --- | --- | --- |
| `process.stdout` / `stderr` `.write` and `.end`: global, named import taken before the guard, `getBuiltinModule` | prints, prefixed `stdout:` / `stderr:` | nothing |
| `process._rawDebug` | prints | nothing |
| `util.debuglog`, `util.debug` (with `NODE_DEBUG` set in code), `util.log` | prints | nothing |
| `MaxListenersExceededWarning` of an `EventEmitter` (carries the event name) | prints | nothing |
| `fs.writeSync(1 or 2)`, `fs.createWriteStream` on fd 1 | prints | nothing |
| The real `node:console`: computed `import()`, `getBuiltinModule`, `createRequire`, every method, `new Console(process.stdout)` | prints | nothing |
| `process.emitWarning`, the `warning` event, `util.deprecate`, `util.inspect` | nothing | nothing |
| `node:inspector` console, `tty.WriteStream` (throws), `/dev/stdout` (refused), `process.report` (not implemented) | nothing | nothing |
| `node:async_hooks` (`AsyncLocalStorage`, `createHook`) | nothing | nothing |
| Uncaught: thrown in a microtask, `nextTick`, timer or `setImmediate`, unhandled rejection, `reportError`, unhandled `error` event, `uncaughtException` event | nothing locally | nothing locally |
| `diagnostics_channel` publish | nothing in the log; the message reaches a Tail Worker | the same |

Why the guard holds: what prints does so through the global `console` methods at the time of the call, which the guard replaced, even for a stream taken before the guard loaded (inferred from the results above, not read in `workerd`'s source).

Not covered, as before (`workers/view/README.md`, "Not covered"):

- **Uncaught exceptions** are recorded by the platform in production, with their message. That nothing shows locally says nothing about that. Node compatibility adds more ways to throw late, not a new kind of line.
- **`diagnostics_channel`** (now named in the README). The documentation says every published message is forwarded to a Tail Worker (verified: workers/runtime-apis/nodejs/diagnostics-channel/). Neither config names one. Whether live tail or Workers Logs shows these messages: not verified. `agents` publishes its own events on such channels, so B3 should decide what may be in them.
- `process.env` holds the Worker's vars and secrets (verified: probe, and the compatibility-flags page, default from 2025-04-01). Any code in the isolate can read them. No path to the log follows from it.

**Suggestion, not done:** have `deploy-guard` refuse `tail_consumers`, `streaming_tail_consumers` and `logpush` in both configs, so that the one outlet the guard does not watch cannot be opened by a config line.

## Scope 4: nothing else changes

No Worker config or source changed, so production behaviour cannot differ. Measured anyway, with and without the flag (scratch copy, wrangler 4.176.0):

| | as is | with `nodejs_compat` |
| --- | --- | --- |
| Upload / gzip | 2362.28 KiB / 482.81 KiB | the same |
| `index.js` SHA-256 | `21ddc1da…` | the same |
| `wrangler check startup`, profile window, 3 runs | 109, 114, 109 ms | 103, 100, 95 ms |

The bytes are identical, so the startup difference is noise (local profile; production startup not measured).

`typeof process`, `typeof Buffer`, `globalThis.process` and the like:

- `packages/*/src`, `workers/*/src`, `workers/api/app`: no hit.
- The API Worker's bundle: no hit for `typeof process|Buffer|global`, `globalThis.process|Buffer|global`, `process.`, `Buffer.`, `global.` or `require(`.
- Its bundled inputs: no `typeof` or `globalThis` hit. One `Buffer.concat` in `@modelcontextprotocol/server` (stdio reader), which is not in the bundle.
- The API bundle imports no `node:` module (only `cloudflare:workers`).

## Scope 5 and 6

- The workers test project reads a copy of the real config, and `workers/view/test/workers.mjs` passes the API's real flags and none to the viewer, at the same date. Nothing to change.
- `workers/api/README.md` and `workers/view/README.md` say that Node compatibility is on by date. `infra/MANUAL.md` states no flags and is unchanged.

## Acceptance criterion 5: rollback

A version includes its bindings and compatibility settings (verified: workers/versions-and-deployments/), and a rollback redeploys the selected version. What blocks a rollback is a Durable Object lifecycle change or a deleted resource, not a flag (verified: workers/versions-and-deployments/rollbacks/). That a rollback restores flags is inferred from those two. On a failed smoke, `deploy.yml` runs `scripts/deploy-rollback rollback` for the viewer and then the API, to the versions recorded before the deploy (verified: the workflow). This change ships no config or Worker code.

## Checks

Run in a scratch copy with the lockfile's versions (the shared `node_modules` has wrangler 4.170.0).

| Check | Result |
| --- | --- |
| `npm run check` | pass |
| `npm run lint:react` | pass |
| `vitest --project workers --project view --project smoke` | 95 files, 2451 tests passed |
| Browser suite, all | 41 files, 371 passed, 3 skipped (screenshot suites that run only when asked by env var) |
| Browser `log-guard` alone | 1 passed |
| `wrangler deploy --dry-run`, API and viewer | accepted |
| `scripts/deploy-guard` / its test | ok / 614 passed, 0 failed |
| `scripts/shadowing.test.sh` | 50 passed, 0 failed |
| `shellcheck` on the two changed scripts | clean |

The new view test takes about 3 s.

## Acceptance criteria

1. Met, except that no flag was added: the dry run accepts the config, the guard passes and refuses further flags, its test passes.
2. Met.
3. Met; no existing assertion changed.
4. This file.
5. Above.

No deploy, login, Browser Run or model call. No dependency added to the product.
