---
task: T-0018
author: worker
---

## Summary

`spectral-view` now serves `/a/<linkId>`. It reads through one RPC method on `spectral-api` over a service binding, has no storage bindings, and wraps every response it generates in the R-0003 §1.5 header set. The pipeline records, deploys, smoke-tests and rolls back both Workers.

Nothing was deployed. No Wrangler remote command, Cloudflare call or PostHog call was made, and no flag was touched. The live run is the first post-merge deploy.

**Merging this deploys both Workers to production.**

Files:

- `workers/view/` (new): `src/index.ts`, `src/security-headers.ts`, `src/header-constants.ts`, `wrangler.jsonc`, `README.md`, `test/`, `browser-test/`.
- `packages/core`: `viewArtifact` capability and `ArtifactStore.readLinked`.
- `workers/api`: `src/view.ts` (`ViewResolver` entrypoint), `src/store.ts`, `src/index.ts`, `test/view.test.ts`, `smoke-test/smoke.test.mjs`.
- `.github/workflows/deploy.yml`, `scripts/deploy-guard`, `scripts/smoke`, `scripts/ci-local`, and their tests; `scripts/deploy-rollback.test.sh`. `scripts/deploy-rollback` itself is unchanged.
- `package.json`, `package-lock.json` (`playwright` 1.64.1, exact; scripts `dev:view`, `test:browser`), `vitest.config.ts`, `vitest.browser.config.ts`.
- `README.md`, `workers/api/README.md`, `infra/MANUAL.md`, `work/README.md`.

### Choices to check

- **CSP origin is configuration** (`ARTIFACT_ORIGIN` var), never derived from the request, so no input can change the policy. Task D must change it together with the API's `VIEW_BASE`.
- **The viewer logs only** `{"event":"error","name":…}`. R-0003 §1.4 allows `link_hash[0:8]`; none is logged. Observability is explicitly off.
- **`scripts/smoke` fix:** `mcp_body` printed an SSE reply's JSON twice. `jq -e` hid this, but extracting the MCP `viewUrl` would have failed.

### Differences from R-0003

- §3.5's key table says the PostHog project token goes in both Workers' `vars`. The viewer evaluates no flags, so it has none.
- Pinned residual N4: Chromium 156 does not recognise `webrtc 'block'` at all. §1.5 said support was not established; it is now observed as unsupported.
- `/_sdk/…` is a 404 until Task C.

## Acceptance criteria

Test files: **V** `workers/view/test/view.test.mjs` (both real Workers, real service binding, local `workerd`), **H** `workers/view/test/security-headers.test.mjs`, **B** `workers/view/browser-test/isolation.test.mjs` (Chromium against `npm run dev` + `npm run dev:view`), **S** `workers/api/smoke-test/smoke.test.mjs`, **C** `workers/api/test/view.test.ts`.

Commands: V and H `npx vitest run --project view`; S `--project smoke`; C `--project workers`; B `npm run test:browser`.

### 1. R-0003 §7 Task B criteria 1–3

| Criterion | Test |
| --- | --- |
| 1: GET/HEAD valid | V `GET on a valid link: 200 with the published bytes` (and HEAD) |
| 1: unknown, revoked, malformed, `/a/`, `/`, `/anything` | V `… on unknown, revoked, malformed and other paths: one identical 404` |
| 1: 405 | V `POST is 405` (also PUT, PATCH, DELETE, OPTIONS, PROPFIND) |
| 1: forced 500 and RPC failure | V `answers a real RPC failure with a fixed 500` (stored bytes deleted); `answers … with a fixed 500, bodyless on HEAD` (4 injected faults) |
| 1: HEAD has no body | V `builds no body at all for HEAD` (calls the handler, so a body would show) |
| 2: no D1/R2 binding | V `spectral-view has the RPC binding and no storage or other binding` (allowlist of the whole config) |
| 2: no ACAO | V `sends no CORS header or cookie, …` |
| 3(a) | B `<channel> reaches the sink without the headers and not with them`, 14 channels; `a worker … never starts with them` |
| 3(b) | B `document.cookie and localStorage throw in an artifact, and no cookie exists` (with a control) |
| 3(c) | B `from an artifact: no Authorization, no Cookie, and 401` (recording proxy; control shows a cookie would be seen) |
| 3(d) | B `webrtc 'block' is NOT enforced: …sends STUN to the sink` |
| 3(e) | B `a script location change DOES reach the sink`; `a meta refresh DOES reach the sink` |

Every blocked channel has a positive control: the same HTML served without the headers does reach the sink.

### 2. Carried-forward requirements

- **(a) Fixed paths.** `scripts/deploy-guard` now also fails if `workers/view` exists without the header module, or if `header-constants.ts` depends on any module (before, it could import itself). Fixtures: `no header module`, `moved header module`, `constants: …`. The origin is the second argument of `withSecurityHeaders`.
- **(b) Usage proof.** The V tests above cover every path listed, plus `robots.txt`. H `keeps status and body, and ignores any extra argument` and `reads no global but Response and Object, so none can carry a flag` (runs the module with every free name recorded).
- **(c) Matrix.** V `is byte-for-byte identical with a flag on, off, PostHog unavailable and quota-limited`. It also checks the states really differ at the API, and that unknown and revoked answers are identical.

### 3. Pipeline

- `scripts/deploy-rollback.test.sh`: `(a)`, `(b)`, `(c)` for Task D criterion 5, plus recording both versions.
- `deploy.yml`: record both; deploy API then viewer in one step; roll back viewer then API (the viewer depends on the API).
- `scripts/deploy-guard.test.sh`: fixtures for missing, extra, reordered or masked record, deploy and rollback targets and `VIEW_VERSION`.
- `scripts/smoke` covers Task B criterion 4. S breaks each header, the bytes, HEAD, the 404, forbidden headers and the deploy output, and requires failure.

**Expected live lines** (`record` step):

```text
api: deployed version <id>
view: deployed version <id>
```

(`smoke` step; the flag lines may say `on`):

```text
smoke: ok: healthz
smoke: flag spectral-example for guest: off
smoke: ok: healthz as e2e
smoke: flag spectral-example for e2e: off
smoke: ok: HTTP publish
smoke: ok: HTTP get returns metadata and no view URL
smoke: ok: MCP publish_artifact
smoke: ok: HTTP publish without a key is 401
smoke: ok: MCP publish without a key is refused
smoke: ok: view HTTP publish: 200, published bytes, header set
smoke: ok: view MCP publish: 200, published bytes, header set
smoke: ok: view HEAD: 200, header set
smoke: ok: view unknown link: 404, header set
smoke: PASS
```

### 4. No link id in logs

V `across publish, views, misses and an RPC failure` captures both Workers' runtime output (and checks the capture contains their lines). V `even when the failure's message names the link`.

### 5. CI

`scripts/ci-local` runs the browser suite (`npm run test:browser` installs Chromium, then runs). GitHub results are on the PR.

`scripts/ci-local` on `da72789` (the code head; later commits touch only task records):

```text
agent-flags.test: 432 passed, 0 failed
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 160 checks passed, 0 failed
deploy-guard.test: 287 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 32 passed, 0 failed
fresh.test: 8 passed, 0 failed
infra-drift-github.test: 98 passed, 0 failed
shadowing.test: 50 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
 Test Files  7 passed (7)
      Tests  233 passed (233)
 Test Files  1 passed (1)
      Tests  24 passed (24)
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)
PASS  8 workflow YAML
ci-local: PASS
```

### Mutation sweep

97 single mutations on a disposable copy: every header value changed and removed; the wrapper skipped on each of 200, 404, 405, 500, HEAD and robots; the catch removed; flag by argument and by global; bindings; revocation; link-id validation; logging; one CSP loosening per G3 channel in the browser; smoke checks; rollback selection; new guard rules. Each was killed except one mis-specified entry: removing `form-action` alone leaves the browser suite green, because the sandbox still blocks submission. The header suite kills it (18 failures), and removing it together with adding `allow-forms` fails the browser `form` test.

## Round 2

Verification round 1 failed on B1 (the viewer logged `error.name`) and B2 (smoke's CORS matcher missed names such as `Access-Control-Allow-X1`). Both are fixed as classes. This section supersedes the logging statements above ("Choices to check", criterion 4).

### B1: logs hold only allowlisted values

- `packages/core/src/log.ts` (`logEvent`) is the only logger. A line holds an event (`publish`, `error`), a status, and an error class (`api_request`, `view_request`, `view_resolve`). It drops anything outside these sets at run time, whatever the static type said.
- No catch block binds the error. The API had the same pattern (`String(error)`), now removed.
- `ViewResolver.resolve` now catches, logs `view_resolve` and throws a fixed `Error("resolve failed")`, so nothing of a storage error is logged by the runtime or crosses the binding.
- **Behaviour change:** the publish line is now `{"event":"publish","status":201}` (200 over MCP). It no longer carries `principal` or `artifactId`; both remain in D1 (`created_by`, `id`).
- **Static check:** `scripts/deploy-guard` fails on the word `console`, or a `\u`/`\x` escape, in any source under `workers/*/src` or `packages/*/src` except `log.ts`. Fixtures cover calls, aliases, destructuring, computed access and escapes.
- **Tests** (`view.test.mjs`, "injected errors through the real RPC binding"): the link id in `name`, `message`, `stack`, `cause`, all four, a thrown string and a thrown object; once thrown by the resolver, once by storage under the real `ViewResolver`. Each asserts the id is absent and that the captured lines are exactly the fixed ones. Also the API's own 500, and `logEvent` with junk values.

### B2: one check on every response

- `scripts/smoke` has one `curl` call, in `fetch`, which runs `forbidden_headers` on every response: any name starting `access-control-` (any case, any suffix) outside `/_sdk/`, and `set-cookie`/`set-cookie2` anywhere.
- **Tests:** a fixture for each of the 12 responses of a passing run (the viewer retry loop, HEAD, 401s and 404 included) × 5 header spellings, including `Access-Control-Allow-X1`; failed retry attempts; a request count that fails if smoke gains a response without a fixture; one `curl` call in the source; and the `/_sdk/` exemption, tested on the function since smoke requests no SDK path until Task C.
- The smoke lines expected on the live run are unchanged.

### Round 2 mutations

23 mutations on a disposable copy, stub-only `PATH`, 0 survivors: each logging escape hatch (viewer, resolver, API, helper), each narrowing of the header check (suffix, case, cookie, exemption, per Worker, per status, HEAD) and each new guard rule.

### Not changed

The reviewer's suggestion (make the browser `form` test report the sink hit when the page navigates away) is not done.

## Round 3

Round 2 failed on one class: the static logging rule can be got round (computed access to the logger; modules outside the scanned directories). The control is now at run time. This supersedes Round 2's "only logger" and "static check" statements.

### The runtime control

- `packages/core/src/log-guard.ts` is the **first import** of both entries. It replaces every function on `console` and its prototypes with a no-op, and keeps the originals private.
- Its one writer, `writeRecord`, prints only an object with exactly `event`, `status` and optional `errorClass`, each in its closed set, checked at write time. The line is built from the checked values. `logEvent` writes through it.
- Console methods drop **everything**, records included. That is stricter than "drop anything except a record".
- **Why first:** ES modules evaluate imports depth-first, in source order, before the importing module's body.
- **A gap found while probing, and closed:** `import { log } from "node:console"` bypassed the override, because built-ins load before any bundle code and copy the native functions. Both `wrangler.jsonc` files now `alias` `node:console` and `console` to `packages/core/src/inert-console.ts`. Computed or dynamic imports, `require` and `getBuiltinModule` then reach only inert functions. (`disable_nodejs_console_module` was rejected: Wrangler substitutes a polyfill that makes its own copies.)
- `scripts/deploy-guard` fails unless each Worker has `main` = `src/index.ts`, the guard as the first code line of that entry, and both aliases. The `console`/escape rule stays as a lint only.

### Tests

- `workers/view/test/log-guard.test.mjs` (`workerd`): each Worker's real entry, with `test/fixtures/leak.mjs` (outside every scanned directory) logging a synthetic link id by computed access, alias, enumeration of every method, a reference taken at load, `node:console` and `console` imports, `require`, `getBuiltinModule` and `process.stdout`/`stderr`, during fetch and RPC. The captured output is exactly the one publish line. Also: junk records, extra keys and symbols, and getters.
- `workers/view/browser-test/log-guard.test.mjs`: the same fixture through **Wrangler's** bundling and the real configs.
- The older API log test spied on `console`, which no longer sees anything; its cases (both adapters' publishes, reads, the key) moved to the real output capture in `view.test.mjs`.
- Browser test files now run one at a time (parallel dev stacks hit a SQLite lock), and `stack.mjs` times out instead of hanging when a dev build fails.

### Mutations

18 on a disposable copy, stub-only `PATH`: 17 killed (override removed or skipping one method, each alias removed, each record check, double read, guard rules, two under Wrangler). The survivor was a redundant guard condition (a comment check that the first-line rule already covers), now removed. Removing the guard from an entry also fails `log-guard.test.mjs`.

### Residual

- **Platform lines.** Uncaught exceptions and the platform's request logs or live tail are written by the runtime, not through `console`. Request logs show URLs, so link ids. Observability is off for `spectral-view` (not set for `spectral-api`, which receives no `/a/` request); anyone running `wrangler tail` or the dashboard's live logs would see them.
- **Serializer sabotage (observed):** `workerd` serializes log arguments with the isolate's `JSON.stringify`, so code that patches it, or a prototype's `toJSON`, controls the printed bytes. This takes hostile code, not a stray call.
- Hostile code could encode data in valid records (for example a series of status numbers). It has easier ways out, such as the network.
- Only the logging routes listed above are tested. A runtime update could add another built-in that copies the native functions early.
- Third-party console output (for example OpenFeature warnings) is now dropped too.

During debugging, my own throwaway script left two pairs of local dev servers running; I killed them. The test harness itself leaves none.

## How to verify

```sh
npm ci --ignore-scripts && npm run check && npm test && npm run test:browser
bash scripts/deploy-guard.test.sh
bash scripts/deploy-rollback.test.sh
scripts/ci-local
```

For LES-010 I ran these through a wrapper with `env -i` and a `PATH` of symlinks to the needed tools only. That list needs `iconv` (`agent-flags`).

## Limitations and follow-ups

- **Not verified until the first deploy:** that the production token can deploy the service binding to a named entrypoint (R-0003 §3.1 says bindings need no extra permission); that `deployments status` and `rollback` work on the dashboard-made placeholder (if `record` fails, nothing is deployed); that Cloudflare's edge adds no duplicate of a security header (smoke would fail and roll back).
- **First rollback** would restore `spectral-view` to the placeholder, and R-0003 Q10 (rollback refusal after binding changes) is still open.
- **Propagation:** smoke retries the first view for up to about 30 s while the new versions start serving.
- **Browsers:** Chromium only.
- **Local dev logs** (`wrangler dev`'s request lines) include `/a/<linkId>`. They are the tool's, not the Workers', and stay on the machine.
- The browser suite applies the local D1 migration through `getPlatformProxy`, not the Wrangler CLI. It names `0001_init.sql`, as the other tests do; the next migration should switch all of them to read the directory.
- The browser suite downloads about 100 MB of Chromium on each CI run (not cached).
- `playwright` 1.64.1 rather than 1.65.2, which was three days old.

## Proposals

- **Harness:** the `*wrangler* secret*` / `*wrangler* deploy*` deny rules match any shell command text, including heredocs that write source files mentioning `wrangler.jsonc`. Two of my commands were denied this way; neither would have run Wrangler. I wrote those files with the edit tools instead. A note in the worker guidance ("write files with the file tools") would save steps.
- Add `/*.test.sh` tool dependencies (`iconv`) to the LES-010 stub-PATH guidance, or provide a shared `scripts/safe-path` so each task does not rebuild one.
