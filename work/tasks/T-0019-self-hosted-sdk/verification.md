---
task: T-0019
reviewer: reviewer
verdict: pass-with-notes
---

> The verdict was updated in round 3 (final, LES-007); see "Round 3" at the end. The round 1 and round 2 sections are kept as they were.

Reviewed PR #34 at `0e86aede27ffa9e47cb08b093d3829c9919c8d01`. I read the contract including DEC-008 before the result, and reviewed `git diff origin/main...HEAD` against R-0003 §§1.5, 4 and 7 Task C. `git diff --check origin/main...HEAD` was clean and `git status --short` was empty before this record. All fixtures and mutations were in scratch copies under `$TMPDIR/spectral-plane/T-0019/`. I used a restricted tool/stub PATH and loopback-only sandbox for tests, killed test process groups, and used the npm registry separately for provenance. No deploy, Cloudflare API or PostHog calls.

## Criteria

1. **Pass — vendoring, rendering, and routing (including DEC-008).** `npm test`: 477 passed; `npm run test:browser`: 43 passed. The Chromium tests operate the switch and tabs under the artifact CSP, check that the stylesheet applied and no CSP violation occurred, then remove ACAO and require a real CORS denial and no element definition (`workers/view/browser-test/sdk.test.mjs:91–151`). Direct SDK navigation returned `200` with `Content-Security-Policy: sandbox; default-src 'none'` (`:201–212`). All 151 listed files were checked for byte equality and the exact SDK header set (`workers/view/test/sdk.test.mjs:119–142`).
   - `npm view @ui-sdk/web dist-tags dist.integrity license --registry https://registry.npmjs.org --json` returned `latest=0.1.0-beta.23`, `beta=0.1.0-beta.24`, and `Apache-2.0`. `scripts/vendor-sdk <scratch>` verified `sha512-F9pBNGyn8MAxuKnGNVChDCJiqaOs3+cEeNIGEEy9edLNDGRsogJMvzp+x+zHFMc+74lAXl0XByeHJmLJ+0vf8g==`; `diff -qr` of `_sdk/` and `cmp` of `sdk-files.ts` both reported no differences, including LICENSE and NOTICE.
   - For the 404 criterion I tested GET/HEAD; non-read methods keep the viewer's documented secured 405 (`workers/view/src/index.ts:44–46`; `workers/view/test/sdk.test.mjs:204–209`). The read matrix below covered all the requested encodings. For the executive's dot/backslash ruling, I verified that reaching a listed file does not confer access to any unlisted file.
2. **Fail — publish rejects the ordinary cases but accepts unsupported SDK references in static encoded URLs.** Both HTTP and MCP passed the existing fixtures for literal unsupported paths/jsDelivr URLs and vendored successes (`workers/view/test/sdk.test.mjs:316–389`). The independent tests below found two inputs that should be rejected and are accepted by both interfaces.
3. **Pass for the enumerated guard and ACAO fixtures; CORP regression coverage fails the reviewer gate.** Asset configuration, file types and exact `_headers` are checked in `scripts/deploy-guard:530–586`. Both a real `/a/<fixture>` and an unknown `/a/*` were covered by the viewer suite with no ACAO; independent raw `/a/<fixture>` and API `/healthz`/`/_sdk/` probes with `Origin: null` likewise had neither ACAO nor CORP at the reviewed head. Injecting ACAO into each Worker separately made the viewer test and the smoke check fail at the corresponding Worker. The API CORP mutation survived (see blocker 2).
4. **Pass — smoke.** Local `scripts/smoke` against both Workers returned `0`; I compared its complete stdout byte-for-byte with the 17 lines in `result.md:72–92` (flags off). The fixture suite catches redirects, wrong SDK bytes, missing/changed headers and leaks. Widening the exemption was caught (below).
5. **Pass — local CI and GitHub checks.** `scripts/ci-local` in the clean scratch clone merged `0e86aed` against `origin/main` at `e446111` and printed `ci-local: PASS`; the deploy-guard and vendoring fixture suites reported 401 and 60 passes respectively. `scripts/agent-gh pr checks 34` showed both `work-check (ubuntu-latest)` checks passing. `scripts/agent-gh run list --branch t-0019-self-hosted-sdk --json databaseId,headSha,status,conclusion,event,workflowName` returned completed/success for PR run `47425000852` and push run `47424993341`, both on `0e86aed`.

## Adversarial checks

- **Raw request matrix (real local Wrangler stack):** `node review-route-matrix.mjs` sent 96 distinct non-canonical/missing targets, each with GET and HEAD, conditional and range headers. This included single-character percent encodings in both cases (literal `@` encoded as `%40`, letters, `%5F`, `%2F`), case changes, doubled slashes, SDK root with and without slash, version directory with and without slash, nonexistent file, trailing slash and `index.html`. Result: **192 secured 404s**, no `Location`, ACAO or CORP. The exact file was 200 despite conditional/range headers. A combined dot/backslash variant of `web.css`, `…/ghost/%2E./browser\web.css`, was 200 with identical body and all five SDK headers, no `Location`; the corresponding `missing.css` was 404 without any SDK headers. A URL normalizing *out* of `/_sdk/` to a valid `/a/` still got artifact headers, not ACAO or CORP.
- **Worker-first and exact match:** setting `run_worker_first: false` was rejected by `bash scripts/deploy-guard`, and the local Wrangler routing suite independently failed `expected 307 to be 200`. Prefix matching in each direction, percent decoding, collapsing slashes and case folding before lookup each failed the `never reaches asset serving` Vitest cases (`workers/view/test/sdk.test.mjs:265–285`): the expected empty request list instead contained an `ASSETS` request. Removing the wrapper broke assertions for the secured 404.
- **Configuration, file types and headers:** `html_handling: "auto-trailing-slash"` failed with `assets must be exactly`. Deleting ACAO or sandbox, widening the `_headers` path to `/*`, or adding ACAO at `/a/*` each failed with `differs from the required /_sdk/* block`. A separate browser run with ACAO deleted failed waiting for the custom elements to register. Mutating the guard to permit `.html`, `.svg`, `.json` or arbitrary extensionless files each failed the focused fixtures (`guard passed a violation`); removing LICENSE and NOTICE from the allowed names individually failed the legal fixture.
- **Publish and smoke mutations:** removing percent decoding, making the package match case-sensitive, folding the version's case, or limiting the scanner to jsDelivr each failed the respective publish test with `expected 201 to be 400`. Changing the smoke pattern to `/_sdk*` or `*/_sdk/*` made the delimiter/nested-path fixtures say `allowed` where `forbidden` was expected. Exempting `/a/*` made smoke miss an injected ACAO on the viewer response. Adding ACAO to API JSON caused `smoke: FAIL: healthz: response carries a forbidden header`; adding it to published viewer HTML produced `expected '*' to be undefined`.
- **T-0018 controls:** no diff to `security-headers.ts`, `header-constants.ts` or `log-guard.ts`. A scratch import of `./sdk-files` into the header module failed with `not on the import allowlist`; moving the log guard off the first import or changing the `node:console` alias failed the corresponding deploy-guard checks. The browser runtime logging regression passed for both Workers. The exact viewer binding check includes `ASSETS` and rejects adding either D1 or R2 (`workers/view/test/view.test.mjs:202–220`).

## Alignment

Worker-first preserves the AP-008 untrusted-content boundary: only exact listed file responses bypass `withSecurityHeaders`, and those carry the isolated static policy. AP-013 pin and licence are verified; AP-009's shared capability is used by both publishers (`packages/core/src/capabilities.ts:68–71`). The change stays within the SDK scope and did not touch the production deployment workflow (AP-024/AP-025); the contract still requires a passing verdict before merging. R-0003 §§4 and 6 document DEC-008's quota effect. In a scratch copy of the Chromium sample test I asserted `sdk.length === 20`; it passed and logged `20 cold-cache SDK requests`. The modeled arithmetic checks: `1000 + 300/30 + 10 = 1020`, `1000 × 20 = 20,000`, and `100000 / 21020 ≈ 4.76`. This is a scenario for the measured sample, not an upper bound for all artifacts. Production parity and upload privileges were not verified.

## Blocking issues

1. **The publisher accepts static encoded references that are not pinned to the vendored version.** In a scratch `startWorkers()` stack, I submitted HTML of the form `<script type="module" src="…"></script>` to `POST /v1/artifacts` and `publish_artifact` over MCP. Both rows returned HTTP **201** and MCP **`isError: false`**:

   | Literal `src` | Independent check |
   | --- | --- |
   | `/_sdk/@ui-sdk/w&#9;eb@0.1.0-beta.24/browser/web.js` | Chromium parsed `&#9;` to TAB, and `new URL()` serialized the path to `/_sdk/@ui-sdk/web@0.1.0-beta.24/browser/web.js`. The scanner misses the package name: `packages/core/src/sdk.ts:17–19,39`. |
   | `https://cdn.jsdelivr.net/npm/@ui-sdk/web@0.1.0-beta.23%20%7C%7C%200.1.0-beta.24/browser/web.js` | [jsDelivr documents support for version ranges](https://github.com/jsdelivr/jsdelivr#use-a-version-range-instead-of-an-exact-version). Local `semver.maxSatisfying` for the decoded range `0.1.0-beta.23 \|\| 0.1.0-beta.24` over the two published versions returned `0.1.0-beta.24`. The scanner accepts the supported prefix followed by a space (`packages/core/src/sdk.ts:16,43–45`). The CDN's response was not tested. |

   These are literal HTML URLs, not script-assembled references. The viewer CSP remains the control and neither case defeats viewer isolation. The blocker is the contract's separate publish requirement and explicit URL-encoding threat model: both entrypoints should reject these inputs and name the supported version. Add regressions for encoded whitespace/URL normalization and for ranges beginning with the supported version.

2. **No regression tripwire for CORP leaking on the API.** In a scratch copy I added `Cross-Origin-Resource-Policy: cross-origin` next to `Cache-Control` in `workers/api/src/http.ts:14–16`. The independent raw `/healthz` probe failed with actual `cross-origin`, expected `undefined`. The actual regression checks stayed green: `bash scripts/deploy-guard` → `ok (2 wrangler config(s))`; `npm test` (including smoke) → 477 passed; `npm run test:browser` → 43 passed. `scripts/smoke:49–54` checks CORS and cookie names, not CORP. This is a surviving mutation in the explicit “ACAO or CORP leaking beyond `/_sdk/*`” threat model, not an observed leak in the reviewed head. Require the absence of CORP on API responses in a test that fails that mutation.

## Suggestions

- Clarify the shorthand “every response except `/_sdk/*`” in R-0003 §1.5 (`:171`): only successful asset pass-through skips the viewer headers, not `/_sdk/` errors. In §6 (`:623`) call the 20,000 SDK requests/day a scenario for the sample, not a worst-case bound.
- Keeping old SDK versions is an executive-approved follow-up; complete it before the first version upgrade after artifacts depend on the SDK (`workers/view/README.md`, “Changing the version”).

## Round 2

**Verdict: fail.** B2 is fixed. B1 is fixed for every input from round 1 and for every character encoding I tried, but the URL-normalisation half still lets a static literal reference to an unvendored version through. A different reviewer session reviewed head `82fe9bd834d00b36ca152bfb7b5e50dff26c0c9c`, which matches `origin/t-0019-self-hosted-sdk`. The scope was limited to the two round-1 findings (LES-004). The executive's rulings on version-less mentions and case-sensitive version comparison were applied and not re-examined.

Method: I used a `git archive HEAD` copy under `$TMPDIR/spectral-plane/T-0019/r2.*/` with the worktree's `node_modules` symlinked, and a stub-only `PATH` that contains `node`, Homebrew `bash`, `jq`, `git` and POSIX utilities only, with no `say`. I ran it under `env -i`. Baseline in the copy: `bash scripts/deploy-guard` printed `ok (2 wrangler config(s))`, and `vitest run` reported **567 passed** across 10 files. There were no deploys and no Cloudflare or PostHog calls. Chromium ran with `page.route` fulfilling every request locally, so nothing reached the network.

### B1: publish check (still blocking)

I published `<script type="module" src="…"></script>` through `POST /v1/artifacts` and `publish_artifact` over MCP, using the real two-Worker `startWorkers()` stack.

| Input `src` | HTTP / MCP `isError` | Chromium requests |
| --- | --- | --- |
| R1: `/_sdk/@ui-sdk/w&#9;eb@0.1.0-beta.24/browser/web.js` | **400 / true**, the message names `@ui-sdk/web@0.1.0-beta.23` | — |
| R1: jsDelivr `…web@0.1.0-beta.23%20%7C%7C%200.1.0-beta.24/…` | **400 / true** | — |
| Control: `/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.js` | 201 / false | — |
| `/_sdk/@ui-sdk/web@0.1.0-beta.23/x y/../../web@0.1.0-beta.24/browser/web.js` | **201 / false** | `/_sdk/@ui-sdk/web@0.1.0-beta.24/browser/web.js` |
| same, segment `x'` instead of `x y` | **201 / false** | `/_sdk/@ui-sdk/web@0.1.0-beta.24/browser/web.js` |
| same, segment `x%20` | **201 / false** | `/_sdk/@ui-sdk/web@0.1.0-beta.24/browser/web.js` |
| `https://cdn.jsdelivr.net/npm/@ui-sdk/x y/../web@0.1.0-beta.24/browser/web.js` | **201 / false** | `https://cdn.jsdelivr.net/npm/@ui-sdk/web@0.1.0-beta.24/browser/web.js` |

The function was also refused (`usesUnservedSdk` → true) for these other literal forms:
- `%2e%2E` and plain `..` segments;
- `&#x77` with no semicolon, and `&#00000000119;`;
- `&NewLine;` inside the name;
- `&#12;` after the version;
- a space after `_sdk/`;
- `esm.sh/@ui-sdk/web@0.1.0-beta.24`;
- upper-case unpkg;
- `0.1.0-BETA.23`.

`<base href>` is not a route: the viewer CSP has `base-uri 'none'` (`workers/view/src/header-constants.ts:20`). A JSON `/` escape (for example in an import map) gets past the scanner, but the author declared JS escapes out of scope, and the CSP blocks the CDN, so I recorded it here only as a note.

**Cause:** `resolved()` (`packages/core/src/sdk.ts:52`) removes a `seg/..` pair only when the segment matches `[^/\s"'<>\`]+`. The WHATWG URL parser accepts whitespace, quotes, `<`, `>` and backticks inside a path segment (it percent-encodes them) and still resolves the following `..`. A segment containing one of those characters therefore survives the scanner's normalisation but not the browser's. Earlier dot-segments then shift a later `web@<other>` under `@ui-sdk/`.

**Impact:** No isolation control is defeated. An unvendored `/_sdk/` path returns 404, and the viewer CSP blocks the CDN. This is still the contract's explicit publish requirement and its "publish check bypassed by URL encoding" threat. The Round 2 result says dot segments are resolved "as a URL parser reads it", and they are not for these inputs.

**Expected fix:** resolve dot segments over any non-`/` segment, or run candidate references through `new URL()`. Add regression tests over HTTP and MCP for a `..` that follows a segment containing a space, a quote and `%20`.

### B2: SDK-only headers (fixed)

Each mutation was applied to the real sources in the scratch copy. I then ran `deploy-guard`, the full vitest suite, and the `smoke` project on its own.

| Mutation | deploy-guard | Full suite | Smoke project alone |
| --- | --- | --- | --- |
| M1 API `json()` adds CORP, name assembled as `"Cross-Origin-"+"Resource-Policy"` (the round-1 mutation, lint-evading) | ok | **fail**: `on the API and the viewer, success and failure`, plus API `call` checks | **fail**: `passes against both Workers…` |
| M2 the same, literal name | **fail**: `names an SDK-only header or value: Cross-Origin-Resource-Policy` | **fail** | **fail** |
| M3 API `Cache-Control: public, max-age=31536000, immutable` (assembled) | ok | **fail** | **fail** |
| M4 viewer `withSecurityHeaders` sets CORP (assembled) | ok | **fail**: `/a/` 200, 404 and 405 cases | **fail** |
| M5 CORP added to the viewer's own `SECURITY_HEADERS` (changes the derivation input) | ok | **fail**: `is what the /_sdk/* block adds to the viewer's headers`, and the `/a/` cases | **fail** (smoke keeps its own copy of the viewer set) |
| M6 viewer `withSecurityHeaders` sets ACAO (assembled) | ok | **fail**: `/_sdk/` 404 cases | **fail** |
| M7 API `Content-Security-Policy: sandbox; default-src 'none'` (assembled) | ok | **fail** | **fail** |

No mutation survived. Note: for M5 the deploy-guard lint passed, because CORP stops counting as SDK-only once the viewer set contains it. The tests and smoke still catch that case.

### CI (LES-009)

`scripts/agent-gh run list --branch t-0019-self-hosted-sdk --repo Danwakeem/spectral-plane` lists work-check runs `47433808603` (pull_request) and `47433800734` (push), both `completed/success` on `82fe9bd`. `scripts/agent-gh pr checks 34` shows both `work-check (ubuntu-latest)` checks passing.

### Round 2 blocking issues

1. **Publish accepts static literal references to an unvendored version through dot segments that follow a segment containing whitespace, a quote, `<`, `>` or a backtick** (table above; `packages/core/src/sdk.ts:52`). Reproduced over HTTP (201) and MCP (`isError: false`), and confirmed in Chromium.

### Round 2 suggestions

- The 5-round bound refuses any artifact containing text that is still changing after five decodes, for example a tutorial showing `&amp;amp;amp;amp;amp;amp;`. That fails closed, but the error message should say why.

## Round 3 (final)

**Verdict: pass-with-notes. B1 is closed.** I reviewed head `6d93ed2857b5ed136ba6c715b8e3608dd77c257b` (equal to `origin/t-0019-self-hosted-sdk`). The scope was only B1's `..` resolution (`packages/core/src/sdk.ts`, `refusedOnceResolved`, and the new "dot segments after any segment content" tests).

These executive rulings were applied and are not blocking:
- Workers CPU time on 1 MiB inputs is a follow-up.
- Script-built URLs and JS/CSS escapes are out of scope.

**Setup:** I used a `git archive HEAD` copy under `$TMPDIR/spectral-plane/T-0019/r3.*/`, with the same stub-only `PATH` as round 2 (node, Homebrew bash, jq, git and POSIX utilities; no `say`) under `env -i`. I made no deploy, Cloudflare or PostHog calls. Baseline in the copy: `deploy-guard: ok (2 wrangler config(s))`, and `vitest run` gave **605 passed** (10 files).

**Harness caveat (and correction):** at first I symlinked the worktree's whole `node_modules`. That made `@spectral/core` resolve to the worktree's unmutated `packages/core`, so the bundled Workers did not see core mutations. I replaced it with a scratch `node_modules` whose `@spectral/*` links point at the scratch packages (verified with `pwd -P`). All core-mutation results below come from that corrected setup. This did not affect round 2: its B1 probes ran unmutated code, and its B2 mutations were in `workers/*/src`, which are bundled from the scratch entry points.

### Inputs over HTTP and MCP (real two-Worker `startWorkers()` stack)

`<script type="module" src='…'>` sent to `POST /v1/artifacts` and to MCP `publish_artifact`:

| Input | HTTP / MCP `isError` |
| --- | --- |
| Round-2 input 1: `/_sdk/@ui-sdk/web@0.1.0-beta.23/x y/../../web@0.1.0-beta.24/browser/web.js` | **400 / true** |
| Round-2 input 2: `https://cdn.jsdelivr.net/npm/@ui-sdk/x y/../web@0.1.0-beta.24/browser/web.js` | **400 / true** |
| Both inputs with the `x y` segment as a tab, `'`, `&lt;`, backtick, `%20` or `%2F` (12 inputs) | **400 / true** for all 12 |
| Own: `.&#10;.` and `..&#9;` as dot segments; backslash separators; `%40` in the name and version | **400 / true** |
| Control: `/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.js`, and the same reached through `x y/../` | 201 / false |
| Own: `/_sdk/@ui-sdk/web@0.1.0-beta.23/x y/../../../@ui-sdk/evil.js` (resolves to `/_sdk/@ui-sdk/evil.js`) | 201 / false (see note 1) |

Note: in the single-quoted attribute, the `'` variant ends the attribute early. I checked that variant again at the function level in a double-quoted attribute, and it was refused.

At the function level, I compared each input against `new URL(src, "https://spectral-view…/a/tok")`. Besides the inputs above, these were also refused:
- the `&quot;`, `>` and literal `<` variants;
- `&#46;%2E` / `&period;.` dots;
- empty segments followed by extra `..`;
- a 40-character segment containing spaces;
- an upper-case `_SDK/@UI-SDK/WEB`;
- a trailing `?/../../..`;
- a later `/../../..` in body text after the `</script>`.

These were refused because the scanner judges each segment as it is appended.

### Oracle and fixture tests can fail

These mutations were applied to `packages/core/src/sdk.ts` in the scratch copy, with the view project run each time (baseline 213 passed):

| Mutation | Result |
| --- | --- |
| O1: `refusedOnceResolved` returns `false` | **39 failed**, including both round-2 inputs over HTTP and MCP, every content variant over HTTP and MCP, the fixture cases, and `refuses every generated path the URL parser resolves to another version` |
| O2: round 2's rule restored (`..` does not pop after a segment with whitespace, a quote, `<`, `>` or a backtick) | **26 failed**, including both round-2 inputs over HTTP and MCP, the variants and the oracle test |
| O3: context `slice(-32)` → `slice(-3)` | 10 failed (dot-segment fixtures)* |
| O4: resolution only on the percent-decoded text | 1 failed (the oracle) |
| O5: backslashes not treated as separators | 1 failed (the oracle) |
| O6: `..` never pops | 10 failed (dot-segment fixtures)* |

\*O3 and O6 were run only before the harness correction. That affects only the HTTP/MCP rows; the unit-level fixtures import the scratch `sdk.ts` directly. I did not record whether the oracle was among those 10 failures.

The oracle cannot pass vacuously. It asserts `bad > 500` generated paths that `new URL()` resolves to another version, and it was confirmed failing under O1, O2, O4 and O5. O4 and O5 were caught **only** by the oracle.

### Linear time

I timed the whole `usesUnservedSdk` in local Node at 128 KiB, 256 KiB, 512 KiB and 1 MiB for 14 crafted documents:
- the author's long segment followed by `x/../`;
- the served reference repeated;
- `ui-sdk/web@V/` repeated;
- a deep stack followed by pops;
- `@ui-sdk/` and `_sdk/` stacked;
- one slash-free blob;
- `&` + letters with no `;`;
- `&#` + zeros;
- `&amp;` repeated;
- `%25` repeated;
- `a/%2e%2e/` repeated;
- a backslash/tab mix;
- `_sdk/x y/` pairs.

Each doubling roughly doubled the time. The worst case was backslash/tab: 28 → 58 → 115 → **255 ms at 1 MiB**. Other 1 MiB times were 1–170 ms. I saw no quadratic growth. Workers CPU time was not measured (executive ruling).

### CI (LES-009)

`scripts/agent-gh run list --branch t-0019-self-hosted-sdk --repo Danwakeem/spectral-plane` shows push `47440180941` and PR `47440190795`, both completed/success on `6d93ed2`. `scripts/agent-gh pr checks 34` shows both `work-check (ubuntu-latest)` checks passing.

### Round 3 notes (non-blocking)

1. Result.md claims that "under `_sdk/` only `@ui-sdk/web@0.1.0-beta.23/` is allowed on resolved paths too". This does not hold for a `_sdk/@ui-sdk/<non-web>` path reached through `..`: `/_sdk/@ui-sdk/evil.js` publishes (HTTP 201, MCP `isError: false`). The `_sdk` check skips a following `@ui-sdk` segment, and the pair check after it only looks for `ui-sdk/web`. This is not a version reference, so it is outside the contract's "any version other than the vendored one". The path 404s and has no isolation impact. Either correct the claim or extend the check.
2. The round 2 suggestion about the 5-round decode error message still stands.
