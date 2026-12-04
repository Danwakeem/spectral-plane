---
task: T-0019
author: worker
---

## Summary

`spectral-view` serves `@ui-sdk/web` **0.1.0-beta.23** under `/_sdk/`, Worker-first as the contract change requires. Publishing refuses other versions. Nothing was deployed, and no Wrangler remote command, Cloudflare call or PostHog call was made.

**Merging this deploys both Workers to production.**

### Vendored package

| | |
| --- | --- |
| Package | `@ui-sdk/web@0.1.0-beta.23` (npm `latest` dist-tag), vendored 2026-12-04 |
| Integrity | `sha512-F9pBNGyn8MAxuKnGNVChDCJiqaOs3+cEeNIGEEy9edLNDGRsogJMvzp+x+zHFMc+74lAXl0XByeHJmLJ+0vf8g==` |
| Contents | `browser/` (148 `.js`, 1 `.css`), `LICENSE`, and a `NOTICE` we wrote; 151 files, about 1.4 MB |

It is also an exact `devDependency`, so `package-lock.json` holds the hash, `npm ci` checks it, and a test compares every vendored file byte for byte with the installed package. npm installs the declared peer `@ui-sdk/core` (0.1.0-beta.24) beside it; nothing from it is vendored or bundled.

### Files

- `workers/view/assets/` (new): `_headers`, `_sdk/@ui-sdk/web@0.1.0-beta.23/`.
- `workers/view/src/`: `index.ts` (`sdkFile`), `sdk-files.ts` (generated); `wrangler.jsonc` (assets).
- `packages/core`: `sdk.ts` (new), `capabilities.ts`, `index.ts`.
- `scripts/`: `vendor-sdk` and `vendor-sdk.test.sh` (new); `deploy-guard`, `smoke` and their tests.
- Tests: `workers/view/test/sdk.test.mjs`, `workers/view/browser-test/sdk.test.mjs` (new); `view.test.mjs` (binding allowlist), `workers.mjs` (assets from the real config), `stack.mjs` (artifact origin option), `smoke.test.mjs`.
- Docs: R-0003 (§4, §6, revision 6.3), `workers/view/README.md`, `workers/api/README.md`.
- `package.json`, `package-lock.json`.

`infra/MANUAL.md` needed no change: there is no new manual step.

## One difference from the contract change

The change says every non-canonical variant returns 404. **Four forms do not:** dot segments (`/x/../`, `/x/%2e%2e/`, `/./`, `/a/../_sdk/…`) and backslashes. The runtime's URL parser resolves them before the Worker runs, so the Worker receives exactly the listed path and cannot tell them apart. They return that file (200, the `_headers` set, no redirect). Nothing unlisted becomes reachable, and no response is a 3xx. A test pins this. All the encodings named in the change (`@`/`%40`, percent-encoded letters, `//`, `%5F`, `%2F`) return 404.

## Acceptance criteria

Test files: **S** `workers/view/test/sdk.test.mjs` (both real Workers and real asset serving in local `workerd`), **B** `workers/view/browser-test/sdk.test.mjs` (Chromium, `npm run dev` + `npm run dev:view`, behind a header-editing proxy), **G** `scripts/deploy-guard.test.sh`, **K** `workers/api/smoke-test/smoke.test.mjs`.

### 1. R-0003 §7 Task C criteria 1-5

| | Test |
| --- | --- |
| 1 renders, no CSP violations | B `defines, styles and operates the components with no CSP violation`: opaque origin, switch toggles, tabs switch, `web.css` applies, no `securitypolicyviolation`, no console error but T-0018's known `webrtc` notice, every SDK request 200. A control shows a violation is reported when there is one. |
| 2 no ACAO, no SDK | B `is blocked by CORS in the browser and defines no component`: the same page, the same files, only `Access-Control-Allow-Origin` removed; Chromium reports the CORS block |
| 3 routing | S `answers … with the viewer's 404: no redirect, no file` (32 paths × GET, HEAD), B `answers … with 404, never a redirect` (13, under Wrangler), B `sandboxes a direct navigation to an SDK file` |
| 4 no `.html`/`.svg` | S `hold only allowed file types`, G `asset …` fixtures, `deploy-guard` in `ci-local` |
| 5 LICENSE and NOTICE | S `are byte for byte …`, S `come with a NOTICE naming …` |

`/_sdk/`, `/_sdk`, trailing slash, `index.html`, unknown files and version directories are all in the S list.

**Full `_headers` set on a real 200 from the pass-through:** S `answers every listed file with its bytes and exactly the _headers set` checks all 151 files; the only other headers are asset serving's own (`content-type`, `etag`, `cf-cache-status`) and transport.

**Pass-through (contract change b):** S `the asset pass-through` calls the handler with a recording `ASSETS`: only the canonical encoding of a listed path is asked for, with no caller header; nothing unlisted or non-GET/HEAD reaches it; every non-200 asset status (3xx included) becomes the secured 404; a throw becomes the secured 500.

**Binding (a):** `view.test.mjs` allowlists the whole config, now with `assets`; still no D1 or R2.

### 2. Publish rejection

S `rejects an unserved version by /_sdk/ path on both` and `… by jsDelivr URL on both` (same error object over HTTP and MCP, naming the supported version); `accepts the served version by relative/absolute path on both`. 28 further rejections (case, encodings, entities, other hosts, ranges, unversioned URLs) and 8 acceptances over HTTP.

### 3. Guard fixtures

G: `.html`, `.svg` and other extensions, files outside `_sdk/`, ignored files, symlinks; `html_handling`, `run_worker_first`, `binding`, `directory` and extra asset settings; assets on another Worker; twelve `_headers` edits including ACAO on `/a/*`.

### 4. Smoke

K: each `_headers` value removed or changed, a second CORS header, cookie, `Location`, changed bytes, a redirect, CORS or a bare 404 on missing paths, forbidden headers on all 15 responses, and the `/_sdk/` exemption (`/a/_sdk/…`, `/v1/_sdk/x`, `/_sdk`, `/_sdkx`).

**Lines the first post-merge deploy should print** (flag lines may say `on`):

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
smoke: ok: sdk file: 200, vendored bytes, _headers set
smoke: ok: sdk encoded path: 404, header set, no redirect
smoke: ok: sdk unknown file: 404, header set, no redirect
smoke: PASS
```

### 5. CI

`scripts/ci-local` on `a3e155a` (later commits touch only task records), under a `PATH` of links to the needed tools only (LES-010):

```text
agent-flags.test: 432 passed, 0 failed
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 160 checks passed, 0 failed
deploy-guard.test: 401 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 32 passed, 0 failed
fresh.test: 8 passed, 0 failed
infra-drift-github.test: 98 passed, 0 failed
shadowing.test: 50 passed, 0 failed
vendor-sdk.test: 60 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
 Test Files  9 passed (9)
      Tests  477 passed (477)
 Test Files  3 passed (3)
      Tests  43 passed (43)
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

GitHub results are on the PR.

### Mutations

60 single mutations on a disposable copy (66 runs, some checked by two commands), restricted `PATH`, each run's process group killed afterwards: **0 survivors**. They cover:

- exact matching (prefix, decoded, slash-collapsed, case-folded, trailing slash), method and asset-status filtering, what is passed to `ASSETS`, and which responses skip the wrapper;
- `html_handling`, `run_worker_first` and five `_headers` edits;
- the new guard rules;
- the publish check: not called, decoding steps, case, boundary, unversioned URLs, one CDN host only;
- the smoke `/_sdk/` exemption widened three ways, and the new smoke checks removed;
- `vendor-sdk`'s integrity, file-type and link checks.

## How to verify

```sh
npm ci --ignore-scripts && npm run check && npm test && npm run test:browser
bash scripts/deploy-guard.test.sh && bash scripts/vendor-sdk.test.sh && bash scripts/deploy-guard
scripts/vendor-sdk && git status --short   # re-downloads from npm; expect no change
scripts/ci-local
```

A restricted `PATH` for these needs, among the usual tools, `curl`, `dd`, `openssl`, `iconv` and `ruby`.

## Limitations

- **Not verified until the first deploy:** that production behaves like local `workerd` and `wrangler dev` (Worker-first routing, `_headers` on `ASSETS` responses, the edge not rewriting `Cache-Control`), and that the deploy token can upload assets. Smoke checks the first three; a failure rolls back.
- **Publish check is a help, not a control.** It misses URLs assembled by script, JavaScript/CSS character escapes, tab or newline inside a URL, and mirrors that do not use the package name (for example a GitHub-based CDN). A CDN URL naming the served version is accepted (the CSP blocks it at view time).
- **It can refuse prose:** text such as `@ui-sdk/web@latest` or `node_modules/@ui-sdk/web/…` anywhere in the HTML is rejected.
- **SDK coverage:** the browser test uses a switch and tabs in Chromium. Other components are not exercised; features needing `localStorage` (saved sizes, preferences) cannot persist in an opaque origin.
- **Request quota:** the sample page made 20 SDK requests uncached, each now a Worker request. Anyone can spend the free daily limit by requesting listed files, as they already can with `/a/`.
- **One version.** `scripts/vendor-sdk` replaces it. Keeping old versions alive (R-0003 §4) must be added before the first upgrade once artifacts depend on it.

## Proposals

- Add a task before the first SDK upgrade: multiple versions in `vendor-sdk`, core and tests.
- The harness text-deny rules (`*wrangler* deploy*`) again rejected two shell commands that only wrote files. The write tool is also denied outside the project, so the `$TMPDIR` scratch root cannot be written with it.
- A shared `scripts/safe-path` for LES-010 would save each task rebuilding the tool list.

## Round 2

Verification round 1 failed on B1 (literal encoded references were accepted) and B2 (CORP on the API went undetected). Both are fixed as classes. This section supersedes the publish-check statements above (criterion 2, "It can refuse prose", and the first Limitations bullet).

### B1: normalise, then allowlist (`packages/core/src/sdk.ts`)

- **Normalise:** every numeric HTML character reference and every named one that stands for an ASCII character, then percent-escapes, until stable; still changing after five rounds is refused. Backslashes and repeated slashes become one slash. The text is read as written and as a URL parser reads it (tabs and newlines dropped; `.` and `..` resolved).
- **Allowlist:** names match in any case. Every `ui-sdk/web` must be followed by `@0.1.0-beta.23/`, and every `_sdk/` path segment by `@ui-sdk/web@0.1.0-beta.23/`. Anything else is refused.
- **Version case** is still compared exactly (not lowercased), which is stricter than asked: our paths are case-sensitive.
- **Error docs:** the error message, both READMEs and the source say that script-assembled URLs are not checked and the CSP is the control. JavaScript and CSS character escapes are also out of scope.
- **Behaviour change, stricter than round 1:** prose or an import specifier naming the package without version and slash is now refused, as are `@ui-sdk/web-extras` (it contains the name), the served version followed by anything but `/`, and any other `…/_sdk/` path, on any host.
- **Tests** (`sdk.test.mjs`): the reviewer's two inputs; 21 generated encodings (percent, double and triple percent, decimal, hex and named references, references to `%`, encoded references, tab/newline/CR literal and encoded, case), each applied to single characters and to whole names, for another version and for a range, with the served reference as a control; each encoding, all mixed together and a double reference over HTTP **and** MCP.

### B2: SDK-only headers, derived from `_headers`

SDK-only = what the `/_sdk/*` block sends that the viewer's header set does not: ACAO and CORP (by name), and the file sandbox CSP and public cache lifetime (by value, as the names are shared). Nothing is listed by hand.

| Place | Check |
| --- | --- |
| Tests | `test/sdk-only.ts` derives the set. `sdk-only.test.mjs` checks every route and status of both Workers (200, 201, 400, 401, 404, 405, 413, 500, `/_sdk/` errors), with a real SDK file as a control. The API suite's shared `call` checks every response too. |
| `scripts/smoke` | The shared check derives the set from `assets/_headers` and applies it to every response outside `/_sdk/`; the two missing-path probes check it too. Fixtures: CORP on an API response, a viewer 404, `/a/` 200 and a missing SDK path; the shared-name values; CORP on each of the 15 responses (except the SDK file itself). |
| `scripts/deploy-guard` | A header can be set statically in source, so no source under `workers/*/src` or `packages/*/src` may contain an SDK-only name or value. A lint only: an assembled name gets past it and is caught by the tests. |

The smoke lines expected on the first deploy are unchanged.

### Also

The reviewer's two wording suggestions for R-0003 (§1.5 "except `/_sdk/*`", §6 "worst case") are applied.

### Verification

`scripts/ci-local` on `28cf616`, restricted `PATH`: `ci-local: PASS` (deploy-guard 417, vendor-sdk 60; 566 tests; 43 browser tests). The one later code change is a test fixture; GitHub results are on the PR.

Mutations: 32 on a disposable copy (38 runs, all baselines passing), including the reviewer's CORP cases injected into the real sources. One survived (`_sdk` matched case-sensitively); a fixture was added and that mutation then failed the suite. No other survivors.

## Round 3

Round 2 failed on one gap in B1: `..` after a segment holding a space, a quote or `%20` was not resolved. This supersedes Round 2's description of dot-segment handling.

### Approach

**Not the `URL` parser on candidates; the standard's dot-segment rule applied to any segment content** (the contract feedback's stated minimum), with the real `URL` parser as the test oracle. Why not `new URL` directly:

- where a URL starts and ends in a document depends on the surrounding HTML, CSS or text, so candidates cannot be extracted reliably;
- run over a longer stretch of text, it lets a later `..` remove an earlier bad reference from the result.

`refusedOnceResolved` in `packages/core/src/sdk.ts`:

- segments are split on `/` only, so spaces, tabs (dropped first), quotes, `<` and backticks are ordinary content;
- `.`, `..` and their `%2e` forms are recognised as the standard does; backslashes are separators;
- it runs **before** percent-decoding, so `%2F`, `%3F` and `%23` stay inside a segment (decoding first was a second way past), and again after decoding, as a server might read;
- each segment is judged as it joins the path, so a later `..` cannot hide it; cost is linear in the document;
- on resolved paths the `_sdk/` rule is **partial** (corrected after verification note 1): a path that reaches `_sdk/@ui-sdk/<not web>` through `..`, such as one resolving to `/_sdk/@ui-sdk/evil.js`, still publishes. It names no SDK version, the viewer answers 404 and isolation is unaffected. A literal `_sdk/` path of that kind is refused. Extending the check belongs to the follow-up task.

`?` and `#` are not treated as ending a path: this only refuses more.

### Tests (`sdk.test.mjs`, "dot segments after any segment content")

- Both reviewer inputs, and each with a tab, double and single quote, `<`, `>`, backtick, `%20`, `%2F`, `%3F`, `%23` and a quote reference in the preceding segment: HTTP **and** MCP.
- A later `..` (inside and outside the URL), encoded and referenced dots, backslashes, empty segments, server-side-only decoding, leaving the package but not `/_sdk/`.
- Controls that are accepted.
- Differential: seeded generated paths; every one that `new URL()` resolves to another version (over 500) is refused.
- A 1 MiB document built to repeat work finishes quickly.

### Verification

`scripts/ci-local` on `f65cc8c`, restricted `PATH`: `ci-local: PASS` (deploy-guard 417, vendor-sdk 60; 605 tests; 43 browser tests). GitHub results are on the PR.

Mutations (disposable copy, baseline passing): 15, including round 2's behaviour restored. Three survived at first: two lacked fixtures (added), and the `?`/`#` split protected nothing (removed). The remaining 14 are all killed.

### Limitations

- The check is still a help, not a control; script-assembled URLs and JavaScript or CSS escapes are out of scope.
- **CPU time on Workers is not measured.** In local Node, 1 MiB inputs took 60 to 460 ms in the whole check. A very large publish could exceed the Workers CPU limit and fail; this applies to authenticated publishers only.
