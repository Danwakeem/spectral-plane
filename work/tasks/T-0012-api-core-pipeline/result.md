# T-0012 result: capability core, API Worker and prod pipeline (R-0003 Task A)

Nothing was deployed. No Wrangler command, Cloudflare call, login or secret was used. **Do not merge until the founder bootstrap is complete and the items under "Needed before merge" are done.**

## Files changed

| Area | Files |
| --- | --- |
| Core (AP-009) | `packages/core/src/{index,capabilities,auth,ids,store}.ts` |
| API Worker | `workers/api/src/{index,http,mcp,context,store,cleanup,env}.ts`, `workers/api/migrations/0001_init.sql`, `workers/api/wrangler.jsonc` |
| Tests | `workers/api/test/{api,cleanup}.test.ts`, `helpers.ts`, `workers/api/smoke-test/smoke.test.mjs`, `vitest.config.ts` |
| Pipeline | `.github/workflows/deploy.yml`, `scripts/{fresh,deploy-preflight,deploy-rollback,smoke,deploy-guard}` and their `*.test.sh` |
| CI | `scripts/ci-local` (steps 6, 7), `scripts/ci-local.test.sh`, `.github/workflows/work-check.yml` (`setup-node`) |
| Toolchain | `.nvmrc`, `package.json`, workspace `package.json`s, `package-lock.json`, `tsconfig.json`, `.gitignore` |
| Docs | `workers/api/README.md`, `README.md`, `work/README.md` (CI section) |

## Verification commands

```sh
scripts/ci-local                      # everything, on the merge with origin/main
npm ci --ignore-scripts && npm run check && npm test
npm test -- --project workers         # Worker tests only
npm test -- --project smoke           # scripts/smoke against the Worker
bash scripts/deploy-guard.test.sh; bash scripts/deploy-rollback.test.sh
bash scripts/fresh.test.sh; bash scripts/deploy-preflight.test.sh
scripts/work-check lint
```

## Test output

`scripts/ci-local` at `ba52ff2` (base `90e001d`), exit 0:

```text
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 127 checks passed, 0 failed
deploy-guard.test: 97 passed, 0 failed
deploy-preflight.test: 7 passed, 0 failed
deploy-rollback.test: 14 passed, 0 failed
fresh.test: 8 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
 Test Files  3 passed (3)
      Tests  57 passed (57)
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)
ci-local: PASS
```

Mutation check: each property was broken in the source, `npx --no-install vitest run --project workers` was run, and the source was restored. All 12 were caught:

```text
CAUGHT  HTTP adapter bypasses core validation: 2 failed | 41 passed
CAUGHT  title limit 201: 1 failed | 42 passed
CAUGHT  html counted in characters: 1 failed | 42 passed
CAUGHT  no auth on publish: 4 failed | 39 passed
CAUGHT  no auth on get: 3 failed | 40 passed
CAUGHT  ACAO on JSON: 39 failed | 4 passed
CAUGHT  cookie on MCP: 30 failed | 13 passed
CAUGHT  plaintext link stored: 1 failed | 42 passed
CAUGHT  get returns viewUrl: 1 failed | 42 passed
CAUGHT  viewUrl logged: 1 failed | 42 passed
CAUGHT  cron ignores creator: 1 failed | 42 passed
CAUGHT  cron ignores age: 1 failed | 42 passed
```

## Acceptance criteria

Contract criterion 1, by R-0003 §7 Task A number. `api` = `workers/api/test/api.test.ts` (`npm test -- --project workers`).

| # | How met | Test |
| --- | --- | --- |
| 1 | Both adapters call `publishArtifact` / `getArtifact` in `packages/core`; neither validates or authorizes. | api "publishes over HTTP and reads the same artifact over MCP" and the reverse; "rejects … the same way on both adapters" (identical error objects) |
| 2 | T-0004 title and html rules for publish and get. Update, list, version and ETag cases do not exist in increment 1. | api "validation" (5 accepted, 13 rejected, malformed bodies, body cap) |
| 3 | The core returns `unauthorized`: HTTP 401, MCP `isError`. | api "refuses %s with 401 or isError, storing nothing" |
| 4 | No CORS or cookie code. Every test request goes through `call()`, which asserts the absence on every response. | api "no CORS and no cookies on any API response" and all others |
| 5 | Only `SHA-256(linkId)` is stored. | api "returns viewUrl only from publish and stores only the link hash" |
| 6 | The only publish log line has the principal label and artifact id. | api "never logs a view URL, a link id or a publish key" |
| 7 | `scripts/deploy-guard`, run by `ci-local` step 6. | `bash scripts/deploy-guard.test.sh` (each §3.4 item has a violating copy of the real files) |
| 8 | Guard requires `spectral-` on `name`, `env.*.name`, `database_name`, `bucket_name`, `preview_bucket_name`. Founder tag listing: not in this PR (contract 2). | deploy-guard.test "unprefixed …" |
| 9 | Not required before merge. See below. | n/a |
| 10 | Daily cron, `created_by = 'e2e'` and older than 24 h, R2 then D1 batch. | `cleanup.test.ts` "the cron deletes only e2e artifacts older than 24 hours, rows and blobs" |
| 11 | `scripts/deploy-rollback`. | deploy-rollback.test cases 1–3, plus no-op rollback and two-Worker partial failure |
| 12 | `scripts/fresh`; gates fixed by the guard. | fresh.test "main is this commit", "main has moved"; deploy-guard.test "ungated …", "rollback if …", "deploy_start after deploy" |
| 13 | `fresh` exits non-zero and writes nothing on a failed or empty lookup; compares the SHA field. Documented as a snapshot. | fresh.test "lookup errors", "lookup errors after output", "no ref returned", "malformed output", "another ref" |
| 14 | Guard rejects `continue-on-error` and masking. | deploy-guard.test "continue-on-error on …", "masked deploy: …", "ignored status: …" |

Contract criteria:

- **2:** met (row 8).
- **4:** local `ci-local` passes (above); GitHub status is on the PR. `work-check lint` is `ci-local` step 1.
- **5:** with no `production` secrets, `fresh`, `setup-node` and `install` run, then `checks` fails because `deploy-preflight` sees `HAVE_API_TOKEN`, `HAVE_ACCOUNT_ID` and `HAVE_E2E_KEY` as `false`. `record`, `migrate`, `deploy_start`, `deploy` and `smoke` are then skipped by GitHub's default `success()` check. `deploy_start` never writes `started=true`, so `rollback`'s condition is false. The same step also fails today because `database_id` is a placeholder. This rests on GitHub's documented step semantics (R-0003 §3.4) and the guard-fixed conditions; no workflow run has exercised it.
- **6:** met; guard-enforced (deploy-guard.test "script …").

## What the first post-merge run will do

1. Check out the pushed commit; `fresh` confirms it is still `main`'s head.
2. Install, run `deploy-guard` and `deploy-preflight`.
3. `record`: read the currently deployed `spectral-api` version (the founder's placeholder).
4. `migrate`: apply `0001_init.sql` to `spectral-prod`.
5. `deploy_start`, then `wrangler deploy` of `spectral-api` with its cron trigger.
6. `smoke`: health, publish over HTTP and MCP with the e2e key, metadata read, unauthenticated publish refused on both, forbidden headers absent. It leaves two `[e2e]` artifacts, removed by the cron after 24 h. View URLs are not fetched (no viewer yet).
7. On failure in 5 or 6, `rollback` returns `spectral-api` to the version from step 3. D1 stays migrated.

For the executive to record: whether D1 Write was needed and anything else the token lacked (Q3), and any refused rollback (Q10).

## Needed before merge

1. **D1 `database_id`.** `wrangler.jsonc` has an all-zero placeholder; agents cannot look the id up. It is not a secret. Send it to me and I will commit it. Until then `deploy-preflight` blocks any deploy.
2. **`PUBLISH_KEY_HASHES` as a Worker secret on `spectral-api`.** The §8.8 checklist does not list this step. Format: `{"e2e":"<sha256 hex of E2E_PUBLISH_KEY>","agent:<name>":"<sha256 hex>"}`. Without it the smoke gets 401 and the first deploy rolls back.
3. **GitHub secret names** must be `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `E2E_PUBLISH_KEY`.
4. **The `production` environment must exist, with its branch rule, before merge.** GitHub creates a referenced but missing environment without protection rules.
5. `spectral-api` exists with a deployed version, and the account's `workers.dev` subdomain is set.
6. Confirmation that the agents' machine holds no Cloudflare credential (`wrangler logout`, R-0003 §8 decision 9).

## Differences from R-0003 and choices to check

- **MCP handler.** §1.2 names `createMcpHandler` from `agents` 0.34.1. I use `createMcpHandler` from `@modelcontextprotocol/server` 2.4.0 instead. The `agents` wrapper classifies requests with the SDK's default 4 MiB limit even when `maxRequestBodySize` is set, so valid, heavily escaped 1 MiB html was rejected over MCP. This also removes `agents` and its dependency tree. Test: "accepts html that is six times larger once JSON-escaped".
- **`jq`** is used by the new scripts, beyond "POSIX utilities plus git" (FDN-008). `scripts/agent-*` already require it. Wrangler configs must be plain JSON (no comments) so `jq` can read them.
- **The guard is stricter than the §3.4 list.** It holds the exact required text of `deploy.yml`, so any workflow change also needs a guard change in the same PR.
- **Additions:** `deploy-preflight` (in `checks`), a `setup-node` step, step timeouts on `deploy` and `smoke` (a step timeout counts as failure, so rollback runs), and dev dependencies `miniflare` and `esbuild` (already in the tree) for the smoke test.
- **Request bodies** are capped at 6 × 1 MiB + 64 KiB rather than T-0004's optional 2 MiB, so the largest valid fields fit even when fully JSON-escaped. It is a cap on the whole request: a body padded beyond it is refused even if its fields are valid.
- `title` is stored trimmed and lone surrogates are rejected (T-0004 rules and byte-for-byte storage).
- `viewUrl` host is derived by replacing `spectral-api.` with `spectral-view.`, overridable with `VIEW_BASE`.

## Limitations

- **Nothing has run against real Cloudflare or GitHub's deploy workflow.** Wrangler's flags, `--json` output and output file format were read from the 4.170.0 source, not executed. Rollback and record are tested with a stub.
- `npm run dev` was not run (agents are denied Wrangler).
- Cancelling a run, or the job timeout, skips `rollback` (`failure()` is false on cancellation). (The limit was 20 minutes in round 1; see Round 3.)
- Rolling back the first deploy returns to the placeholder Worker.
- Wrangler may ask to confirm a rollback when secrets changed; non-interactive behaviour is unverified. `deploy-rollback` verifies the version afterwards and fails if it did not move.
- The guard checks workflows, configs and package scripts. It does not constrain the contents of the scripts `deploy.yml` calls (tests cover those), cannot protect against a PR that edits the guard, and, in round 1, checked only direct imports for the header-module rule (**superseded**: see Round 3).
- `npm audit` reports 4 high findings, all `ws` through `miniflare` in dev tooling (`wrangler`, `@cloudflare/vitest-plugin`). The suggested fix is a breaking downgrade; not applied.
- The smoke retries only `/healthz` while a new version propagates; a slow edge could still serve the old version to a later check and cause a rollback.

## Proposals

- Add the `PUBLISH_KEY_HASHES` step to the R-0003 §8.8 bootstrap checklist.
- Correct R-0003 §1.2 to name the SDK handler.
- Apply the §3.4 harness rules (executive follow-up, per the contract).

## Round 2 (after verification verdict `fail`)

Verified code head: `196edd9`.

### Findings

| Finding | Fix | Tests (`bash scripts/deploy-guard.test.sh` unless stated) |
| --- | --- | --- |
| **B1** alternate config passes the guard | The guard checks every `wrangler.json`/`jsonc` at any depth outside `node_modules` (`wrangler.toml` is refused), plus every file selected by `--config X`, `--config=X`, `-c X`, `-cX` or `-c=X` in `package.json` or `deploy.yml`, and `deploy-rollback name=PATH` targets in `deploy.yml`. A selected file must exist, be a listed repository file and be JSON. `wrangler dev`/`types` scripts may pass only a short list of other flags, so `--c`, `--name`, `--routes`, `--cwd` and combined short flags are refused. | Generated: each standard name and depth × 7 violations (build, routes, route, custom_domain, name, database_name, bucket_name); 7 script spellings × 7; 3 `deploy.yml` spellings × 7; workspace-relative path; rollback target; missing, outside, ignored, TOML and dangling selections; refused flags |
| **B2** multiline flag import passes | The guard no longer parses statements. A specifier is always a quoted string on one line, so every fragment between quote characters is examined. Relative and `@spectral/*` specifiers are followed **transitively**. A specifier containing `flag`, `openfeature` or `posthog` fails, as do computed `import()`/`require()` and escaped specifiers. | 25 import, re-export, `import()` and `require` layouts; 5 computed forms; escaped specifier; 4 transitive cases (one hop, two hops, workspace package and subpath); 5 definition layouts; a no-false-alarm case with a cycle |
| **B3** `jq` | Executive ruling: not blocking (existing precedent, `scripts/agent-identity`, FDN-007/T-0008). Listed beside it in `work/README.md`, "Agent identity". The executive will raise the FDN-008 wording with the founder. | n/a |
| **B4** 24-hour boundary untested | `cleanup.test.ts` now has artifacts at exactly 24 h (kept), 24 h − 1 ms (kept) and 24 h + 1 ms (deleted). Runtime code unchanged. | `npm test -- --project workers` |

Cron mutations, each run and restored:

```text
CAUGHT  both cutoffs <=: 1 failed | 42 passed
CAUGHT  select/link/version cutoff <=: 1 failed | 42 passed
CAUGHT  artifact delete cutoff <=: 1 failed | 42 passed
CAUGHT  age 24h - 1ms: 1 failed | 42 passed
CAUGHT  age 24h + 1ms: 1 failed | 42 passed
```

### Suggestions taken

- `deploy-preflight` requires a UUID-shaped `database_id`; empty, non-id and truncated values fail (`deploy-preflight.test.sh`).
- `setup-node`, `install`, `checks`, `record` and `migrate` now have time limits, and the job limit is 35 minutes (was 20), leaving room for rollback. The guard's required shape changed with it.
- `workers/api/README.md`: manual recovery after cancellation, job timeout or runner loss; which MCP methods need no key; the body cap as a request limit.
- The "no valid input is refused" wording above is corrected, and the machine-credential confirmation is added to "Needed before merge".

### A round 1 defect found while fixing

The round 1 fixture "escaped script in a workspace" never contained an escape: my editing tool decoded `\u0061` to `a` before the file was written, so it tested plain `wrangler deploy`. The escape fixtures now build the backslash at run time and assert it is on disk. The escapes in `api.test.ts` were checked and are intact.

### Output

`scripts/ci-local` at `196edd9`, exit 0 (it warns about the untracked `verification.md`):

```text
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 127 checks passed, 0 failed
deploy-guard.test: 252 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 14 passed, 0 failed
fresh.test: 8 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
 Test Files  3 passed (3)
      Tests  57 passed (57)
ci-local: PASS
```

### Limitations of the new checks

**Superseded for the header-module rule by Round 3.**

- The header-module check identifies the flag client by name (`flag`, `openfeature`, `posthog` in a specifier). It follows relative and `@spectral/*` imports, **not** path aliases, `#` subpath imports or third-party packages' own dependencies. A flag client under a neutral name is caught only if it imports OpenFeature or PostHog; one that calls PostHog with `fetch` alone, under a neutral name, is not.
- It finds the header module by a definition or alias named `withSecurityHeaders`; object method shorthand is not recognised.
- It can over-report: any matching quoted string in the header module's import graph fails it.
- Config selection is checked on `package.json` scripts and `deploy.yml` command lines, not inside other scripts those call.

## Round 3 (after the round 2 verdict `fail`)

Verified code head: `5684682`.

### B2: the header check is now an allowlist

**Task A ships no `withSecurityHeaders` module** (the viewer is Task B), so there is no real module to run a passing case against. The guard instead fixes where it must live, and the passing fixture uses that layout.

- `withSecurityHeaders` lives in `workers/view/src/security-headers.ts`. Any other non-test source file that names it must import it from there on one line, so it cannot be defined elsewhere.
- The import allowlist, kept in `scripts/deploy-guard`, is one file: `workers/view/src/header-constants.ts`. Nothing external is allowed.
- That module and everything it imports must satisfy all of:
  - only printable ASCII, tabs and newlines;
  - no backslashes, so no escape sequences anywhere;
  - no template literals;
  - every line using the word `import`, `require` or `from` is exactly `import|export [type] { names } from "./relative";`, so there is no `import()` or `require()` at all. Only `//` lines without `*/` are skipped;
  - each dependency is on the allowlist, is a regular file, and no other file can answer the same specifier.
- The name check (`flag`, `openfeature`, `posthog` in a specifier) is kept.

Fixtures (`deploy-guard.test.sh`): the passing layout with a caller that also uses flags; concatenated `import()`; Unicode-escaped specifier (asserted on disk); import outside the allowlist; transitive import, re-export and dynamic `import()` outside it; 14 non-canonical forms; flag names; template literal; non-ASCII and CR bytes; shadowing and symlinked files; definitions elsewhere.

**What Task B must do:** use those two paths, or change the guard in the same PR. Write the header module without template literals or backslashes, and without the words `import`, `require` or `from` in strings or trailing comments. Pass anything environment-dependent, such as the artifact origin, in as an argument.

**What it does not cover:** a flag value passed in by a caller or read from a global is not an import (Task E's behavioural matrix covers that). It does not prove the viewer actually uses this module (Task B's header tests do). A caller that deliberately fakes the canonical import line inside a comment could still define its own function.

### Rollback window

Every step in `deploy-prod` now has `timeout-minutes`, and `deploy-guard` computes the budget from the file:

| Step | Cap (min) |
| --- | --- |
| `checkout` | 2 |
| `fresh` | 1 |
| `skipped-note` | 1 |
| `setup-node` | 3 |
| `install` | 5 |
| `checks` | 2 |
| `record` | 2 |
| `migrate` | 3 |
| `deploy_start` | 1 |
| `deploy` | 5 |
| `smoke` | 5 |
| **through `smoke`** | **30** |
| `rollback` | 5 |

`30 + 5 = 35` minutes of caps, plus a 2-minute margin, is `37 <= 40`, the job's `timeout-minutes` (was 35). The guard requires `sum through smoke + rollback cap <= job limit - 2`. `skipped-note` never runs in the same run as the later steps; it is counted anyway, which only makes the check stricter.

Fixtures: each of the 11 steps with its cap removed; a computed cap; job limits 36, 35 and 20; limit 37 reports no budget error; a raised pre-rollback cap and a raised rollback cap; no job limit.

This bounds ordinary failures and step timeouts. It does not help after cancellation, runner loss or a Cloudflare failure, and whether 5 minutes is enough for the up to three Wrangler calls per Worker has not been measured.

### Output

`scripts/ci-local` at `5684682`, exit 0 (it warns about the untracked `verification.md`):

```text
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 127 checks passed, 0 failed
deploy-guard.test: 267 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 14 passed, 0 failed
fresh.test: 8 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
 Test Files  3 passed (3)
      Tests  57 passed (57)
ci-local: PASS
```

The reviewer's visited-set suggestion (cycles revisited under growing paths) no longer applies: paths are normalized and only allowlisted files are followed.
