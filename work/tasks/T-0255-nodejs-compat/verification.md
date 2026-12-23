---
task: T-0255
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: fe8ee5b5f0b0464854cd2827123cccb2cf706f6c
verdict: pass
---

# T-0255 verification

The evidence supports "no change to the Worker config". Node compatibility is already on, by date, for both Workers. No path was found that prints a value to the log around the guard.

## Blocking findings

None.

## Suggestions (none needs another round)

1. **Floor for `compatibility_date` in `deploy-guard`.** The date now decides whether Node compatibility is on, and the guard does not look at it: `"2026-01-01"` in the API config, or a date under `env`, passes. Not blocking. A date before 2026-08-04 turns Node off, which opens no log path; a Worker using `agents` would then fail to bundle. A floor of 2026-08-04 fits B3, when code first depends on it. Moving the date forward can add built-ins, so it is worth re-running `log-guard-builtins.test.mjs` then. That test, like `test/workers.mjs`, writes `2026-11-01` out instead of reading the config.
2. **Refuse `tail_consumers`, `streaming_tail_consumers` and `logpush`.** I tried each in a config and the guard accepts it. A follow-up, not this task: none exists, opening one needs a reviewed config change, and this task does not make it easier. Do it before or with B3, because `agents` publishes its own events on diagnostics channels.
3. **More paths for the fixture, if it is next edited.** `fs.write`, `fs.writevSync`, `writeFileSync(1, …)`, `appendFileSync(2, …)`, a stream piped to `process.stdout`, `Writable.toWeb(process.stdout)`, and `process.stdout._write` also print without the guard. The guard stops all of them (below).

## What I checked

Tests, builds and probes ran in a scratch clone of the reviewed commit, installed with `npm ci` from the lockfile (wrangler 4.176.0, workerd 1.20261216.1).

### 1. Node compatibility is on by default

- **Documentation, read 2026-12-23.** The compatibility-flags page gives `nodejs_compat` "Default as of 2026-08-04". The Node.js page says that for that date or later Workers enables `nodejs_compat` and `nodejs_compat_v2` by default, and "Omit them from new configurations". The changelog entry of 2026-08-04 says the same. Both Workers have 2026-11-01.
- **Local runtime.** `process`, `Buffer`, `global` and `node:crypto` are present with the API's flags, with no flag (the viewer's case), and with `nodejs_compat` added. With `no_nodejs_compat` and `no_nodejs_compat_v2` all are absent.
- **`agents` 0.38.1.** Its page still says it "requires the `nodejs_compat` compatibility flag", with no word on the date. A scratch Worker importing it, at our date with only `global_fetch_strictly_public`, passes `wrangler deploy --dry-run` and answers a request under `wrangler dev`. The same Worker with the two `no_` flags fails to bundle and asks for `nodejs_compat`, so the check is real.
- Production itself was not probed. The production claim rests on the documentation.

### 2. The log guard

My own probe, separate from the worker's fixture, ran each path with and without the guard, using the API's flags and date. With the guard, the captured output was empty.

| Path | Without the guard | Status |
| --- | --- | --- |
| `process.stdout.write`, `_write`, the prototype's `write`; a stream imported before the guard; a pipe; `Writable.toWeb` | prints | covered |
| `fs.writeSync(1)` and `(2)`, `write`, `writevSync`, `writeFileSync(1)`, `appendFileSync(2)` | prints | covered |
| The real `node:console` by computed `import()`, `getBuiltinModule` (both names) and `createRequire`; `new Console` | prints | covered |
| `util.debuglog`; every function of `node:util`; every function of `process` except those that exit | prints | covered |
| `/dev/fd/1`, `/proc/self/fd/1` | no such file | not reachable |
| `node:worker_threads`, `node:child_process`, `node:vm`, `process.binding`, inspector `Session` | not implemented | not reachable |
| `eval`, `new Function` | code generation refused | not reachable |
| `node:trace_events`, `node:perf_hooks`, `node:v8`, `node:domain`, `node:repl`, `node:cluster`, `node:wasi`, `node:readline`, `node:crypto`, `node:module` | runs, nothing printed | nothing to cover |
| `reportError`, unhandled rejection, a throw in `queueMicrotask`, a failed `structuredClone`, `EventTarget` listener throw, rejected `waitUntil`, stream errors | nothing printed locally | the platform's own record in production, already listed under "Not covered" |

No path is OPEN. No fresh realm is available from which to get another `console`.

**Mutation.** With the line that makes the methods inert disabled, 24 of the 46 log-guard tests in the view project fail, among them all 21 printing paths, and so does the browser `log-guard` test. Restored afterwards.

### 3. `diagnostics_channel` and `process.env`

Both follow from the date the Workers already had, and this change touches no Worker code or config, so neither is worse. The documentation says channel messages are forwarded to Tail Workers; it does not mention Workers Logs. `process.env` holds bindings with text values (seen locally); it is not a way to the log.

### 4. `deploy-guard`

- Refused, each with the expected message: `nodejs_compat` added to the API; a flag on the viewer; a flag under `env` in either config.
- The API's list and the viewer's "none" match the configs today. Pinning the viewer to none is right: a flag there would change the runtime of the public boundary, so it should be a reviewed change.
- The test reports 614 passed. No existing case changed; only the expected count did.

### 5. Scope of the change

The diff against `origin/main` touches `scripts/deploy-guard` and its test, the view test and its fixtures, two READMEs and the task folder. No Worker source, config, package or lockfile changed, and no existing assertion.

### 6. Runs

| Check | Result |
| --- | --- |
| `build:app`, `check`, `lint:react` | pass |
| `scripts/deploy-guard` / its test | ok / 614 passed, 0 failed |
| `scripts/shadowing.test.sh` | 50 passed |
| `vitest --project workers` | 76 files, 1883 passed |
| `vitest --project view` | 19 files, 517 passed |
| `vitest --project smoke` | 1 file, 55 passed |
| Browser `log-guard` | 1 passed |
| `wrangler deploy --dry-run`, API and viewer | accepted |
| `scripts/work-check lint` | 250 task(s) ok |

## Not checked

- Production's runtime, whether Workers Logs or live tail show diagnostics-channel messages, and whether a Tail Worker was attached outside the repository.
- The full browser suite: no Worker or app code changed.
- The worker's startup times, bundle hashes and rollback statements.
