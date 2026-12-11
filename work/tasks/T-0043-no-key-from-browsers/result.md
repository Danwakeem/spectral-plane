---
task: T-0043
author: worker
---

## Summary
A request that carries an `Origin` or a `Sec-Fetch-Site` header now authenticates nobody. The rule is one early return in `principalOf` (`workers/api/src/context.ts`), which both the HTTP and the MCP adapter use, so the answer is the one a missing key gets today: HTTP `401 {"error":{"code":"unauthorized",...}}` with `WWW-Authenticate: Bearer`, MCP a `200` with `isError: true` and code `unauthorized`. No flag. `/healthz`, MCP `initialize` and `tools/list` never read the key and are unchanged. The viewer is untouched.

Files changed: `workers/api/src/context.ts`, `workers/api/README.md` (Publish API section), `docs/research/R-0003-init003-increment1-design.md` (history row 6.11), `scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`, `workers/api/test/api.test.ts`, new `workers/view/browser-test/no-key-from-pages.test.mjs`.

No legitimate client sends these headers: the smoke (curl), the workerd tests' `call()`, the viewer's RPC (a service binding, not HTTP) and the browser tests' Node `fetch` all pass unchanged.

## Acceptance criteria
1. Chromium page, cross-origin `no-cors` POST with the key attached on the way out (a Playwright route stands in for the network and adds `Authorization`; Chromium adds `Origin` itself): publish, lookup and take-down each get `401 unauthorized`, take-down is not recorded. `no-key-from-pages.test.mjs`, test 1. Its control (test 2) removes `Origin` and `Sec-Fetch-*` in the same route and the lookup then returns `200`, so the attached key is valid and only the headers decide. Without the fix test 1 fails (the request was honoured).
2. `no-key-from-pages.test.mjs` test 3 and the existing suites: all pass, see below.
3. `scripts/smoke` step "HTTP lookup from a web page" (keyed lookup with `Origin`, wants `401` and `unauthorized`); `smoke.test.mjs` has the passing line in the full run and a failing case ("a keyed lookup from a web page answered" -> `status 200`).
4. `api.test.ts` "a request made by a web page carries no key": for `Origin` and for `Sec-Fetch-Site`, a keyed publish, lookup, take-down and MCP `take_down_artifact` answer exactly as with no key (same status, `WWW-Authenticate`, body); no artifact is added and nothing is taken down.
5. `workers/api/README.md`, Publish API paragraph on the key.

## How to verify
```
npm run check
npx vitest run --project workers          # Test Files 10 passed, Tests 457 passed
npx vitest run --project smoke            # Test Files 1 passed, Tests 28 passed
bash -n scripts/smoke                     # syntax-ok
PLAYWRIGHT_BROWSERS_PATH=<dir> npx vitest run --config vitest.browser.config.ts   # Test Files 6 passed, Tests 51 passed
```
`npm run check` printed no errors. The production smoke step was not run (no request to the API host or `speck.page` from this session); it runs in the deploy.

## Limitations and follow-ups
- `npm run test:browser` runs `playwright install chromium`; this sandbox has Chromium revision 1243 and Playwright wants 1248, so I ran the same vitest config directly with `PLAYWRIGHT_BROWSERS_PATH` pointing at a scratch directory of symlinks to the installed browser. CI is unaffected.
- Out of scope as the contract says: old browsers that send neither header, non-browser code in the session, anyone who holds the key.
- The rule also refuses a keyed request from a non-browser client that sets `Origin` itself; none exists today.

## Proposals
none
