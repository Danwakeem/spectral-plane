---
task: T-0043
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: d697768b3e810228beca8bb40298f0c65d8d0a23
verdict: pass-with-notes
---

## Round 2 (head `d697768b3e810228beca8bb40298f0c65d8d0a23`)

Round 1 reviewed `eb8e0fc` and did not run `npx vitest run --project view`. CI then found that suite failing. In `workers/view/test/sdk-only.test.mjs`, "every route and status of both Workers" sent every row with `Origin: null`, keyed rows included, and expected a keyed publish to return 201; under the new rule it gets 401. The executive added one test-only commit, which I re-checked:

1. **Only that test file changed.** `git diff eb8e0fc HEAD --stat` gives `workers/view/test/sdk-only.test.mjs | 28 ++++++++++++++++++----------` and nothing else. `git status --short` shows only this untracked file.
2. **The view project passes.** `npx vitest run --project view` gives `Test Files 9 passed (9)`, `Tests 376 passed (376)`.
3. **The test still proves what it did, and the new statuses are right.**
   - **Leak check:** every row is still sent with `Origin: null`, and `leaks(...)` runs on that answer. Keyed rows are also sent without `Origin` at their original status, and the leak check runs on that answer too. So no route on either Worker can add cross-origin or SDK-only headers when a page asks, whether the answer is a success or a failure. Keyless successes are still checked with `Origin`: `/healthz` 200, MCP `tools/list` 200, and the viewer routes.
   - **The only lost coverage:** a keyed *success* (for example publish 201) is no longer checked with `Origin`. Under the rule a page can no longer get such an answer, so this coverage cannot be kept.
   - **"From a page" statuses:** the rows that keep a non-401 status are those whose route never reads the key:
     - `/healthz` 200 (`http.ts:55`);
     - the 413 publish, where `readInput` hits the transport cap and answers `tooLarge()` whatever the principal (`http.ts:63-64`);
     - MCP `tools/list` 200;
     - `GET /mcp` 405.

     Every other keyed row expects 401.
   - **Each "from a page" answer equals a keyless caller's.** I checked this in a scratch copy (`$TMPDIR/spectral-plane/T-0043/review.LyFDjl/copy2`). For every keyed row I added a keyless send, with and without `Origin`, both expecting the row's from-page status. Result: `Test Files 1 passed`, `Tests 11 passed`. So no keyed row from a page answers differently from a keyless caller, and in particular `{}` → 401 and `/v1/artifacts/none` → 401 match the keyless answer.
   - **The test catches a regression.** With `context.ts:16` deleted in the scratch copy, the committed test fails with `AssertionError: POST /v1/artifacts from a page: expected 201 to be 401`, `Tests 1 failed | 10 passed`. If the rule regresses, this test fails rather than hiding it.
4. **Nothing else.** I did not look for issues outside this diff. Round 1's evidence below still applies: the diff since `eb8e0fc` touches only this test file. Production was not contacted.

## Round 1 (head `eb8e0fc8127a86a886062f04c1306010a3b9982d`)

Reviewed the committed head `eb8e0fc8127a86a886062f04c1306010a3b9982d` on `t-0043-no-key-from-browsers` (`git status --short`: empty) against `origin/main` (fetched). No request was sent to `spectral-api.spectral-plane.workers.dev` or `speck.page`. All runtime evidence is from the local stack (`workers/view/browser-test/stack.mjs`, both Workers under `wrangler dev`). Scratch: `$TMPDIR/spectral-plane/T-0043/review.LyFDjl/` (a `git archive HEAD` copy plus a symlinked `PLAYWRIGHT_BROWSERS_PATH`).

## Criteria

1. **A browser page cannot publish, take down or look up: met.**
   - `npx vitest run --config vitest.browser.config.ts` with `PLAYWRIGHT_BROWSERS_PATH=$TMPDIR/.../pw` (symlinks to `/opt/pw-browsers`, aliasing revision 1243 as 1248) gave `Test Files 6 passed (6)`, `Tests 51 passed (51)`.
   - The author's test injects the key with `context.route` and forwards the headers Playwright reports. To check this independently, I used a real HTTP forward proxy that adds `Authorization: Bearer <key>` on the wire. Chromium was launched with `proxy: {server, bypass: "<-loopback>"}`, and the page ran on `http://localhost:<port>`, cross-site to the API on `127.0.0.1`. The publish, lookup and take-down attempts all got `401 unauthorized`. `takedown after all vectors: null` (`probe-fixed.txt`).
2. **Non-browser clients with the same key still work: met.** The view project was not run in round 1; it passes at `d697768` (see Round 2).
   - `npx vitest run --project workers`: `Test Files 10 passed (10)`, `Tests 457 passed (457)`.
   - `npx vitest run --project smoke`: `Tests 28 passed (28)`.
   - The browser suite passes (see criterion 1).
   - In my probe, a keyed Node `fetch` lookup returned `non-browser keyed lookup: 200`, and a raw keyed lookup without the headers returned `HTTP/1.1 200 OK`.
3. **The smoke step and its failing case are in place: met.** `bash -n scripts/smoke` reports no syntax errors.
   - The new step, `scripts/smoke:331-334`, sends a keyed lookup with `Origin: https://example.invalid`. It requires `401` and `.error.code == "unauthorized"`, and runs on the production deploy through `deploy.yml`.
   - `smoke.test.mjs:152` adds the passing line.
   - `smoke.test.mjs:172` adds the failing case: any request carrying `origin` gets status 200, and the smoke must die with `HTTP lookup from a web page: status 200`. The smoke suite passed with both, so a production API that honoured such a request would fail the smoke and roll the deploy back.
4. **An MCP tool call with a key and `Origin` is refused like a keyless one: met.**
   - `api.test.ts:214-244` compares the full answers (status, `WWW-Authenticate`, body) for `Origin` and for `Sec-Fetch-Site`.
   - Independently, I compared the raw HTTP/1.1 response bytes, with `Date` removed, against the local stack. For `get_artifact`, `take_down_artifact` and `publish_artifact`, the output was `keyless==Origin true, keyless==SFS true`. Each answered `200` with `isError` and `unauthorized`.
5. **The README states the rule: met.** `workers/api/README.md:22` covers the rule where it describes the key. History row 6.11 was added to the R-0003 §1.5 history table.

## Adversarial checks

- **Is there any other path to the key?** No.
  - `grep -rn "principalOf|authenticate|authorization|PUBLISH_KEY_HASHES" workers/api/src packages/core/src` finds only one place that reads the key: `context.ts:15-18`, with the new early return on line 16. `authenticate` is called only there.
  - Every keyed route goes through `context()`: `http.ts:62,73,81,102,115,128`, and `mcp.ts:64,85,98,122,143,159,177`. The MCP `request` is the original request, so its headers are kept.
  - `/healthz` (`http.ts:55`) never reads the key.
  - `view.ts` (`ViewResolver`, RPC) and `flags.ts` take no request and read no key. `flags.ts` only receives the principal that has already been resolved.
- **Can a page make a keyed request that carries neither header?** Not in current Chromium. I used the network-layer proxy probe (`copy/workers/view/browser-test/probe.mjs`). The table shows what reached the API and how it was answered, first with the fix, then with the fix reverted.

  | Vector | Headers the API saw | Answer with the fix | Answer with the fix reverted |
  | --- | --- | --- | --- |
  | fetch `no-cors` POST text/plain | Origin + SFS cross-site | 401 | 200 |
  | same, with `referrerPolicy: no-referrer` | Origin + SFS | 401 | 200 |
  | fetch `no-cors` GET `/v1/artifacts/<id>` | SFS only | 401 | 200 |
  | fetch `cors` POST json | OPTIONS preflight only (Origin + SFS) | 404, POST never sent | 404 |
  | fetch `same-origin` / `navigate` | nothing sent (TypeError) | n/a | n/a |
  | form POST text/plain with a JSON-shaped body, urlencoded, multipart | Origin + SFS | 401, 401, 401 | 200, 400, 400 |
  | `<img>`, `<script>`, `<link rel=stylesheet>`, `<link rel=prefetch>` GET | SFS only | 401 ×4 | 200 ×4 |
  | `sendBeacon` to take-down | Origin + SFS | 401 | 201 (taken down) |
  | sandboxed iframe (`Origin: null`) | `Origin: null` + SFS | 401 | 200 |
  | WebSocket handshake to `/v1/artifacts/<id>` | Origin | 401 | 200 |
  | service worker `no-cors` POST | Origin + SFS | 401 | 200 |
  | `window.open`, link with `rel=noreferrer`, address-bar navigation | SFS cross-site or none | 401 | 200 |

  The reverted run shows that the probe really delivers the key, so the refusals in the fixed run come from the rule. One gap in the evidence: `Sec-Fetch-*` reaches only potentially trustworthy URLs. The production API is HTTPS, so this applies there, but it is untested against production by design.
- **Header-name case and values**, sent raw to the local stack with a valid key (`probe-fixed.txt`):

  | Extra header | Answer |
  | --- | --- |
  | `ORIGIN:` | 401 |
  | `origin:` | 401 |
  | `SEC-FETCH-SITE: none` | 401 |
  | `Sec-Fetch-Site:` (empty) | 401 |
  | `Origin: null` | 401 |
  | `Origin:` (empty) | **200**, the key is honoured |
  | `Sec-Fetch-Mode` only | 200 |
  | `Referer` only | 200 |

  The two 200s on headers other than `Origin` and `Sec-Fetch-Site` are expected under the contract's rule. The empty-`Origin` case is not a browser behaviour: a page cannot produce it, and an opaque origin is serialized as `null`, which is refused. I did not determine whether the local dev layer or workerd drops the empty value. This is a suggestion, not a blocker.
- **The refusal reveals nothing new.** Over HTTP, the keyless and keyed-with-`Origin` answers are byte-identical, minus `Date` (`HTTP keyless == keyed+Origin ...: true`): `401`, `Content-Type: application/json`, `Cache-Control: no-store`, `WWW-Authenticate: Bearer`, and the same body. Over MCP they are identical too (see criterion 4).
- **No flag, and the unkeyed paths are unchanged.** The check sits in `principalOf`, and no flag is consulted. With a key and `Origin`:
  - `/healthz` answers `200`.
  - MCP `initialize` and `tools/list` answer `200`, with bodies identical to plain requests (`same body true`).
- **Legitimate clients are unaffected.**
  - `grep -niE "origin|sec-fetch"` over `scripts/agent-artifact`, `scripts/agent-publish` and `scripts/smoke` finds no such header on any API request.
  - The `Sec-Fetch-*` headers at `scripts/smoke:412-419` (`navigation`) are used only by `view_request` at line 453, which goes to the viewer, not the API.
  - The viewer reaches the API through the `env.API.resolve` and `resolveImage` service binding (`workers/view/src/index.ts:87-89`), not over HTTP.
  - The workerd, smoke and browser suites all pass.
- **Reverting the fix makes the browser test fail.** In the scratch copy I deleted `context.ts:16` and ran `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/no-key-from-pages.test.mjs`. The result was `× is not honoured ...`, `AssertionError: /v1/artifacts: expected [ 400, 'invalid_request' ] to deeply equal [ 401, 'unauthorized' ]`, `Tests 1 failed | 2 passed`.

## Alignment

- **AP-009:** the adapter only decides that no key was presented. Authorization stays in the capabilities, and both adapters share one function.
- **AP-017 / FDN-034:** the feature is proven by a real Chromium test, a smoke step against production, and a failing case for that step.
- **AP-025:** nothing is charged or created.
- The change stays inside the contract's scope: no CORS headers were added, and the viewer is untouched.

## Blocking issues

None.

## Suggestions

- Treat an `Origin` header that is present but empty as present. Browsers never send it, so this is defence in depth only.
- The browser test simulates the network with `context.route` and Playwright's reported headers. A network-layer proxy, as in this review's probe, would be closer to the real environment.
- `npm run test:browser` cannot run in this sandbox: Chromium 1243 is installed and Playwright wants 1248. Running the browser suite here needs the symlink workaround.
