---
task: T-0014
author: worker
---

## Summary

`spectral-api` can now gate behaviour behind PostHog flags through OpenFeature, failing closed. `spectral-example` adds `"example": true` to `/healthz`. `scripts/agent-flags` manages `spectral-` flags. No live PostHog or Cloudflare call was made, and no flag was created.

**Read first:** two things differ from R-0003 §7 Task E (see "Differences from R-0003").

Files:

- `workers/api/src/flags.ts` (new): provider, cache, timeout, distinct ids, `isFlagEnabled`.
- `workers/api/src/http.ts`, `context.ts`, `env.ts`, `wrangler.jsonc`: the gated `/healthz` and the public project token in `vars`.
- `workers/api/test/flags.test.ts` (new), `workers/api/smoke-test/smoke.test.mjs`, `vitest.config.ts` (tests replace the token and block all outbound network).
- `scripts/smoke`, `scripts/agent-flags` (new), `scripts/agent-flags.test.sh` (new), `scripts/deploy-guard.test.sh` (one more fixture).
- `workers/api/package.json`, `package-lock.json`: `@openfeature/server-sdk` 1.23.0, `@openfeature/core` 1.12.0 (exact).
- `docs/research/R-0003-init003-increment1-design.md` (revision 6.2), `workers/api/README.md`.
- `work/tasks/T-0016-remove-spectral-example/contract.md` (new, `proposed`).

### Provider choice: the thin `/flags` provider

I tried the official provider first, in `workerd` under `@cloudflare/vitest-plugin`, with a stubbed `fetch`, in a scratch copy. Two pairs: `@posthog/openfeature-node-provider` 0.1.3 + `posthog-node` 5.74.0, and 0.2.0 + 6.5.2. It loads and evaluates. Both pairs gave the same result:

```text
on     {"value":true,"reason":"TARGETING_MATCH",...}
errors {"value":true,"reason":"TARGETING_MATCH",...}      <- errorsWhileComputingFlags: true
quota  {"errorCode":"FLAG_NOT_FOUND",...,"value":false}
s500   {"errorCode":"FLAG_NOT_FOUND",...,"value":false}
```

It returns `true` from a partially failed response, which breaks Task E criterion 1, and its result does not expose that field, so we could not avoid caching it either. So `flags.ts` implements the OpenFeature `Provider` over `fetch`. Call sites depend only on the OpenFeature client.

`@openfeature/server-sdk` imports `node:events` and `async_hooks`. No `compatibility_flags` change is needed: Node compatibility is on by default from compatibility date 2026-08-04 (read in wrangler 4.170.0's `resolveNodejsCompat`), and the smoke test runs the bundle in Miniflare at 2026-11-01 with no flags.

## Acceptance criteria

### 1. R-0003 Task E criteria 1–5 and 7

Tests are in `workers/api/test/flags.test.ts` ("F") and `workers/api/smoke-test/smoke.test.mjs` ("S").

| E | How | Test |
| --- | --- | --- |
| 1 | 14 failure modes give `false` with reason `ERROR`; the next good answer is used, with a second request | F `fail closed (criterion 1) > returns the default and caches nothing on …`; `distrusts every flag of a response with errorsWhileComputingFlags, and caches none`; `gives up after 300 ms`; S `gives up on a slow PostHog and answers with the flag off` (real `fetch` and abort) |
| 2 | 30 s TTL, injected clock | F `cache bound (criterion 2) > reuses a value for less than 30 seconds, then re-evaluates`; `does not extend an entry's life when it is read`; `serves no stale true when re-evaluation fails` |
| 3 | API only, see Differences | F `flags cannot change security or authorization (criterion 3, API) > is identical with the flag on, off, PostHog unavailable and quota-limited` |
| 4 | Exact body and headers; one request, no events | F `sends only token, flag key and distinct id for …`; `maps the key label … to …`; S `sends PostHog no header or field taken from the caller` (headers as seen leaving `workerd`) |
| 5 | The existing allowlist guard covers it; added the real client path as a fixture | `scripts/deploy-guard.test.sh`: `header module: import { isFlagEnabled } from "../../api/src/flags";` → "imports the flag client". `HEADER_MODULE` does not exist until Task B. |
| 7 | Removal task filed | `work/tasks/T-0016-remove-spectral-example/contract.md` (`work-check lint`; a record, not a behaviour test) |

### 2. Criterion 6: what the smoke prints

With the flag off (or not yet created, or PostHog failing):

```text
smoke: ok: healthz
smoke: flag spectral-example for guest: off
smoke: ok: healthz as e2e
smoke: flag spectral-example for e2e: off
```

After `scripts/agent-flags create spectral-example` and `scripts/agent-flags target spectral-example e2e`:

```text
smoke: ok: healthz
smoke: flag spectral-example for guest: off
smoke: ok: healthz as e2e
smoke: flag spectral-example for e2e: on
```

The other lines are unchanged and both runs end `smoke: PASS`. A second run means re-running the deploy workflow for the current `main` commit. Allow for the 30 s cache plus PostHog's propagation.

### 3. Criterion 8 (R-0003)

Revision 6.2: §8 decision 13 now says a valid mistaken `true` enables the feature; the billing wording in §6 item 4 and the total row is conditional on a $0 limit; §6 records the paid flag tier ($0.0001 per request from 1M to 2M, lower above) citing https://posthog.com/pricing, retrieved 2026-12-04; Q9 is closed.

### 4. Criterion 9 (key scope)

Not part of this PR. The founder or executive confirms it from the key's scope display (`feature_flag:write` only, project 27169 only).

### 5. `scripts/agent-flags`

`scripts/agent-flags.test.sh`, with a stubbed `curl`, fixture key files, and `HOME` and `SPECTRAL_POSTHOG_KEY_FILE` inside a temporary directory:

- **Key never printed:** every run checks output and `curl` argv; cases include HTTP errors, truncation, `curl` failure and success output that echo the key, broken files and `bash -x`.
- **`create` always off:** `create sends active false and 0%`, `create that came back on is an error`, `create takes no option …`.
- **Other projects refused:** `--project other`, `--project=other`, `key file project …`, `key file without project_id`.
- **Unprefixed keys refused:** `create …`, `target|rollout|delete unprefixed`.
- **Verbs:** `verb '…'`.
- **Executive's added rules:** `key file host …`, `key file without host`, `key file mode …`, `symlink to a readable key file`.

Every refusal also asserts that nothing was sent.

### 6. The Worker never throws because of flags

F `the gated behaviour on /healthz > answers 200 without it on …` runs all 14 modes through the Worker; `isFlagEnabled` also catches everything.

### 7. CI

See below. GitHub results are reported on the PR.

## How to verify

```sh
npm ci --ignore-scripts && npm run check && npm test
bash scripts/agent-flags.test.sh
bash scripts/deploy-guard.test.sh
scripts/ci-local
```

`scripts/ci-local` at `9a3eba0` (the code commit; later commits touch only task records):

```text
agent-flags.test: 128 passed, 0 failed
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 155 checks passed, 0 failed
deploy-guard.test: 269 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 14 passed, 0 failed
fresh.test: 8 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
 Test Files  4 passed (4)
      Tests  111 passed (111)
-- PASS: 1 lint (default bash)
-- PASS: 2 tests (default bash)
-- N/A: 3 lint and tests (/bin/bash 3.x)
-- PASS: 4 shellcheck
-- PASS: 5 contract-diff
-- PASS: 6 deploy guard
-- PASS: 7 node (npm ci, check, test)
-- PASS: 8 workflow YAML
ci-local: PASS
```

Mutation check: 43 hand-written mutations of `flags.ts`, `http.ts`, `agent-flags` and `scripts/smoke` (each fail-closed rule, timeout, redirect, TTL, cache key, identifier filter, request shape, each refusal, redaction) were each run against the relevant suite: 43 killed. A first pass found two survivors (`redirect: "manual"` and redact-before-truncate); both tests were fixed.

## Differences from R-0003

1. **Task E criterion 3 is met for the API only.** There is no viewer (contract non-goal), so no viewer header set and no link resolution exist. "Identical 404s for unknown and revoked links" cannot be tested yet; the matrix covers 401s, an unknown artifact id and an unrouted `/a/…` path. **Task B must extend the matrix to the viewer.**
2. **The request has two fields beyond token, flag key and distinct id.** `person_properties: {distinct_id}` repeats the same id, so a `distinct_id` condition can match a person PostHog has never seen. `geoip_disable: true` is §3.5's GeoIP setting.

## Limitations and follow-ups

- **Not verified against live PostHog:** the `/flags` request fields, targeting by `distinct_id`, and the management API shapes (written from PostHog's docs and the observed `posthog-node` request). They fail closed or fail loudly. Criterion 6 is the first real check; if `e2e` stays `off` after targeting, suspect the targeting condition.
- **Not verified with wrangler's deploy bundler** (agents cannot run it): that `node:events` and `async_hooks` resolve. If they did not, `wrangler deploy` would fail in the pipeline before replacing the live version.
- `/healthz` is public and now asks PostHog. Successful answers are cached 30 s per isolate and distinct id; during a PostHog failure or quota limit every request retries and can take up to 300 ms longer. Anyone can therefore generate some billable flag requests (R-0003 §6 limits apply).
- `agent-flags` guards against accidental disclosure, not a hostile caller: whoever controls `PATH` controls which `curl` receives the key. The harness permissions are that boundary.
- `target` replaces all release conditions. `rollout` accepts only 100 or 0, since guests share one id. `list` reads one page of 200.
- `FLAG_NOT_FOUND` (a deleted or not-yet-created flag) is not cached, so it asks PostHog every time. This is what R-0003 requires.

## Proposals

- Executive: add the viewer half of Task E criterion 3 to Task B's contract.
- Confirm that `proposed` is the right status for the removal task T-0016 (numbered T-0016 because another branch holds the preceding ID).

## Round 2

Round 1 verdict: `fail` (PR #29 comment 7414981174). All three blocking issues are fixed. Counts here supersede the earlier ones (CLI checks 128 → 381, Vitest 111 → 161).

### 1. Ambiguous key files (class: the whole file is judged at once)

`scripts/agent-flags` now reads the file once, in one `jq --stream` run. The token stream must be exactly four events whose first three paths are `personal_api_key`, `project_id` and `host`, so a second document, a duplicate key, an extra or missing key, or a nested value is refused. Project, host and key type and characters are checked on that same object, and the key is emitted only from it. NUL bytes are turned into a control byte first, because `jq` stops at a NUL: a fixture with `\0{}` after a good object was accepted before that.

Generated fixtures in `scripts/agent-flags.test.sh` (each asserts refusal and no `curl` call): wrong `project_id` values; wrong `host` values; wrong key types and shapes (including a trailing newline); each member missing, renamed, duplicated or nested; non-object documents; wrong-project and wrong-host objects followed or preceded by approved metadata, with three separators; trailing documents; trailing garbage; truncation; NUL. Member order and whitespace are still accepted.

### 2. Surviving mutations, and the tests that now catch them

Worker tests are in `workers/api/test/flags.test.ts`; "CLI" names are check labels in `scripts/agent-flags.test.sh`. Each mutation was applied alone and the named tests failed.

| Mutation (from verification.md) | Caught by |
| --- | --- |
| Timeout 300 → 600 ms | `PostHogFlagsProvider > bounds the whole request with a signal of exactly 300 ms` (spies `AbortSignal.timeout`, asserts `[300]` and that `fetch` gets that signal) |
| Provider `catch` throws | `PostHogFlagsProvider > resolves to the caller's default with an error on …` (7 fail) |
| `catch` returns `true` with `ERROR` | same tests (called with defaults `true` and `false`) |
| Missing flag returns `true` with `ERROR` | `… with an error on an unknown flag` |
| Missing targeting-key check removed | `PostHogFlagsProvider > asks nothing and resolves to the default with no targeting key` / `an empty targeting key` |
| `--project` without a value | CLI `arity: --project` |
| `list` arity | CLI `arity: list extra` |
| `delete`/`create` arity | CLI `create takes no option …`, `arity: delete …` |
| `target` arity | CLI `arity: target`, `arity: target spectral-a` |
| `rollout` arity | CLI `arity: rollout …` |
| Mode inspection failure proceeds | CLI `find fails` |
| `jq`, `curl`, `find` preflights removed | CLI `without jq`, `without curl`, `without find` |
| `find -H` removed | CLI `a symlink is judged by its target's mode` (the mutant refuses a symlink to a 0600 file) |
| Metadata taken from another document | CLI `key file: documents …` and the other shape fixtures |

### 3. My sweep

Generated mutants: every non-comment line of `flags.ts` and `agent-flags` deleted one at a time, each `if (…) return` and `|| die` / `|| bad_usage` / `die` disabled, plus operator and constant changes to every condition. Worker mutants ran against `npm test`; CLI mutants against `agent-flags.test.sh`.

Further gaps found and closed:

- A non-2xx check weakened to `>= 500` survived: only the 500 case had a flag-shaped body. Now generated for 300, 302, 400, 401, 403, 404, 429, 500 and 503.
- `--project=27169` was never tried (`--project=27169 is accepted`).
- Also now asserted: error codes and reasons, the non-boolean resolvers, one provider per isolate, `isFlagEnabled` when the client throws, TTL counted from the request time, body release on non-2xx, key absent from `curl`'s environment (`bash -a`, an exported `key`), `--proto`, `--max-time`, lookup and `list` edge cases.
- Dead code that no test could catch was removed (`pipefail`, three unused initialisers, a redundant regex check on the key).

Final sweep: `flags.ts` 129 of 142 killed by Vitest; `agent-flags` 231 of 243. The 25 survivors:

| Survivors | Why they stay |
| --- | --- |
| 11 type-only lines in `flags.ts` | Each fails `npm run check` (verified one by one) |
| `readonly runsOn = "server"` | OpenFeature metadata; no behaviour change |
| Delete the `return` inside `if (!response.ok)` | Equivalent: the body is cancelled just above, so parsing it fails and resolves to the same default and error code |
| `set -u`, the last `;;` | Defensive or optional syntax; no behaviour change |
| 10 `--help` text lines | Documentation; only part of the text is asserted |

### Also

R-0003 §9 Q7 is closed with the `workerd` evidence (reviewer suggestion).

## Round 3

Round 2 verdict: `fail` (PR #29 comment 7416019623). Counts here supersede Round 2 (CLI checks 381 → 433; Vitest unchanged at 161). The Worker code is unchanged.

### 1. No custom parsing

The `tr` normaliser and token-stream checks are gone. In order:

1. `iconv -f UTF-8 -t UTF-8` refuses invalid UTF-8.
2. A `tr`/`wc` count refuses any NUL byte (`jq` stops reading at one).
3. One `jq -rs` run over the raw file requires exactly one document, an object with exactly the keys `host`, `personal_api_key`, `project_id`; `project_id == 27169`; `host == "https://us.posthog.com"`; and a well-formed string key. Any non-zero exit refuses, and output is used only on exit 0.

`set -o pipefail` is back. Tests: `jq|iconv|tr|wc|find fails after output`; `NUL …`; `invalid UTF-8 …`; the multi-document, trailing-garbage and shape fixtures.

### 2. The file never decides where requests go

Host and project are constants in every URL; the file contributes only the key. The two file checks are defence in depth. So `jq`'s lenient number spellings (`027169`, `+27169`, `27169.`) are harmless: they can only pass the check, never change a request. Tests: `project spelled …`; `without checks: …` runs a copy with both file checks removed against a file naming project 1 and another host and asserts every request still goes to the constant URL; `key file: project_id …` / `host …` assert refusal.

**Changed from Round 2: duplicate member names are no longer refused.** A plain parse cannot see them; `jq` keeps the last value, and that same object is what is checked and used. A duplicate that ends in a wrong project or host is refused (`right project then wrong one`, `right host then wrong one`). The Round 1 instruction asked to refuse duplicates; doing so needs the stream parsing that Round 3 removes.

### 3. The key never enters an environment

- `curl` runs as `env -i PATH=… LC_ALL=C curl …`; the header arrives on stdin (`--config -`).
- `key`, `body`, `id` are `local +x` in `main`; the other helper variables are `local +x` too.
- Tests record argv and environment of `curl` **and of `jq`** (which also runs after the key is loaded), with `verdict`, `key`, `out`, `body` and other names pre-exported, with and without `bash -a`; `curl inherited: …` asserts its environment is only `PATH` and `LC_ALL`.
- Side effect: proxy and CA override variables no longer reach `curl`.

### 4. Helper names that are system commands (executive report)

The wrapper had a function `say`. Mutants of mine that lost its definition ran macOS `/usr/bin/say`, which read flag states from the **stub** responses aloud on the founder's machine. No real data or key was involved.

- Renamed `say` → `emit_line` in the wrapper and `expect` → `assert_run` in its test (`/usr/bin/expect`).
- The test now runs with `PATH` holding only its stubs and the listed tools, plus a `say` stub that records the call and fails; any `say` or unavailable command fails the suite.
- A static check fails if a function in `agent-flags`, its test or `smoke` names a command on the `PATH` or on a fixed list. Both guards were shown to fail on a deliberately broken copy.
- Also found: eight mutant processes from earlier sweeps were still looping (the sweep's timeout killed the test, not its child). I killed them; the sweep now runs each mutant in its own process group and kills the group.

### Sweep

`agent-flags`: 250 of 264 generated mutants killed. Survivors: `set -u`, the last `;;`, 10 `--help` lines, and `local +x tool exposed nuls` / `local +x listing` (the first three variables never hold the key; no process starts after `listing` is set, so its export state cannot be observed). `flags.ts` is unchanged since Round 2.

### Proposals (not changed here: outside this task)

The same name scan flags existing scripts: `code` in `scripts/deploy-guard` (an editor CLI), `reset` in `scripts/agent-identity.test.sh`, and `expect`/`reset` in `scripts/deploy-rollback.test.sh`. A small follow-up task could rename them and apply the static check to all of `scripts/`.
