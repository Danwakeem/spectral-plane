---
task: T-0107
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: a7074b175d7878f028b17e5fa70e9b67c6d3ae82
verdict: pass-with-notes
---

# T-0107 verification

Round 1. HEAD 7c495c8 is one commit on origin/main (8d7c65c). Risk `boundary`. I reviewed `git diff origin/main HEAD` against the contract, including its "No flag" amendment (FDN-063). I read the Worker code, the policies, the `/_api/` routes, the workflow and guard changes, the smoke steps and the app source closely. I skimmed the lockfile and `prototype/`. I found nothing that blocks. The notes below are suggestions.

## 1. Checks on this head (run by me)
- `npx tsc --noEmit -p .`: exit 0. App type check (`tsc -p workers/api/app/tsconfig.json --noEmit`): exit 0. `npm run build:app`: ok (JS 485.6 KB, CSS 54.3 KB, no source maps).
- `npm run lint:react` (`eslint --no-inline-config --max-warnings 0 workers/api/app/src`): clean.
- `npx vitest run --project workers`: 38 files, 1255 passed.
- `npx vitest run --project view`: 14 files, 416 passed. One earlier run had a `HookTimeoutError` in `beforeAll` of `state.test.mjs`, a file this change does not touch, while the machine was loaded. Two later runs passed, so I count it as a flake.
- `npx vitest run --project smoke`: 1 file, 173 passed. This includes the 13 new failing-case mutations of the `app react` steps.
- `npx vitest run --config vitest.browser.config.ts`: 26 files, 280 passed, 3 skipped (the opt-in screenshot ones).
- `shellcheck scripts/*`: clean. `scripts/deploy-guard`: ok (2 wrangler configs). `bash scripts/deploy-guard.test.sh`: 552 passed, 0 failed. `bash scripts/test-scripts origin/main`: exit 0 (it ran deploy-guard.test 552/552 and shadowing.test 50/50; the other suites are unchanged since the base). `scripts/work-check lint`: 104 tasks ok.
- `git ls-files workers/api/app-dist`: empty. After every experiment, `git status` showed only this file.

### The tests ran this worktree's code
`node_modules` is a real directory in this worktree.
- I removed the exact-`Origin` line from `jsonBody` in `workers/api/src/app-react.ts`. "refuses every request that is not exactly the app's own" then failed (1 failed, 12 passed). I restored the file with `git checkout --`.
- I removed `font-src 'self'` from the shell policy. Every test in `browser-test/app-react.test.mjs` then failed, and the watcher listed each blocked font, for example `font-src http://localhost:…/_app/assets/geist-latin-wght-normal-….woff2`. So the zero-violation check is really watched (the `securitypolicyviolation` event plus the console), and `font-src` is genuinely needed. I restored the file.

## 2. `/_api/`, the new take-down and put-back: pass
The routes call `listMyPages`, `takeDownMyPage` and `putBackMyPage`, the same capabilities the server-rendered `changePage` calls, with the same input (`token`, `csrf`, `artifactId`, `takedownId`). The adapter only parses the request and maps errors to fixed codes. It does no validation or authorization of its own (AP-009). On top of the worker's 13 workerd tests, I ran a temporary probe file (now deleted):

| Attempt | Answer | Page still live |
| --- | --- | --- |
| No session, everything else right | 401 `unauthorized` | yes |
| Another account's session and form token, the founder's (A's) page id | 404 `not_found` | yes |
| A's form token with B's cookie | 403 `refused` | yes |
| Missing, empty, wrong, numeric or array form token (worker's tests) | 403 | yes |
| `Origin` absent, `null`, `https://speck.page`, a suffix host, trailing `/`, `http://`, uppercase host | 403 | yes |
| `Sec-Fetch-Site` `same-site`, `cross-site` or `none` | 403 | yes |
| `text/plain` carrying JSON; `application/x-www-form-urlencoded`; no content type; `application/json;foo=bar`; `application/json; charset=utf-8` | 403 | yes |
| 5 KB body with no `Content-Length` (streamed), and 3 KB with one | 403 | yes |
| `Authorization: Bearer <key>` alone, with a cookie, or empty with a cookie | 403 | yes |
| GET `/_api/pages/take-down`; PUT; `X-HTTP-Method-Override: POST`; `?_method=POST` | 404, the unknown-route page | yes |
| `Content-Type: Application/JSON` with everything else right | 200, archived | (accepted: MIME types ignore case, and the value still needs a CORS preflight) |

- No answer carries an `access-control-*` header or a cookie. The workerd tests assert this for every JSON answer, and the smoke checks it in production.
- Answers never contain a key, a session token or another account's data. The workerd test checks the whole list body, and the browser test checks every body the app received. `openUrl` is the owner's own view link, which the old `/pages` already showed its owner. It is built by the core from `LINK_ID` and `VIEW_BASE`, never from stored text.
- Take-down and put-back on the public page behave as today. The browser test shows the link answering 404 after Archive and 200 after Restore. The founder's take-down cannot be restored (409 `taken_down_by_founder`, and the card has no menu).
- **The form token.** The shell gets it only from `GET /_api/session`, a same-origin `fetch`. That answer has no CORS header and a `frame-ancestors 'none'` policy, and the token is never in the shell HTML. `__Host-session` is `SameSite=Strict`, so a page on `speck.page` (same site, different origin) does send the cookie. But the browser keeps the answer from it because there is no CORS. Any POST from there also carries `Origin: https://speck.page` and `Sec-Fetch-Site: same-site`, both refused. The browser test's cross-site `fetch` from another origin is blocked, and the page stays live.

## 3. Policies and header set: pass
- Shell: `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-<64 hex, fresh>'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`, with `no-store`, `nosniff` and `no-referrer`. The nonce is on `style-src` only, and it changes on every answer (tested). The shell has one module script from `/_app/assets/`, with no inline script, style or handler.
- JSON: `default-src 'none'; frame-ancestors 'none'`. Built files: `default-src 'none'`, `CORP: same-origin`, immutable.
- Server-rendered pages: `default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'` is byte for byte the origin/main string. No CSP line in `app.ts` changed, and the workerd test checks `/`, `/pages`, `/keys`, `/account`, `/app.css` and an unknown route.
- Against R-0018 §5.1 (line 299), `font-src 'self'` is the only added directive. It is justified: the fonts are self-hosted, and without it they are blocked (shown in §1).

## 4. Static Assets: pass
- `"assets": {"directory": "app-dist", "binding": "ASSETS", "html_handling": "none", "run_worker_first": true}`: the Worker runs first for every request, so no existing address can be answered by an asset. `handleReact` answers only `/next`, `/_api/` and `/_app/` (none existed before) and returns null otherwise, so the old handler runs.
- Only `/_app/assets/<[A-Za-z0-9._-]{1,128}>` reaches the binding. `..`, `.`, `...`, `.vite`, `%2e%2e`, `..%2f.vite%2fmanifest.json`, `/_app/.vite/manifest.json`, `/_app/index.html`, `/_app/`, `/_app` and `/_app/assets/index.html` all give 404 (probe). `sourcemap: false`, and there is no `.map` in the build. Script and SVG files carry `default-src 'none'` and `nosniff`, so a direct navigation runs nothing.
- **Cost (AP-025).** I checked Cloudflare's docs (`workers/static-assets/billing-and-limitations`, `workers/platform/pricing`). Asset storage has no additional cost, and requests to static assets are free. With `run_worker_first`, each asset request is a Worker request. That is billed like every other request this Worker already serves, and it is within the plan's included requests at this stage, so it is not a new charge or resource. The `view` Worker already deploys assets with the same token, so the first deploy needs no new permission. `infra/workers.tf` manages only the Worker's existence ("Wrangler owns every setting").
- **Rollback.** Assets belong to a Worker version. `scripts/deploy-rollback` runs `wrangler rollback <recorded version>`, which restores code and assets together (docs: `versions-and-deployments/rollbacks`). The app is one bundle, so an open tab never asks for a missing lazy chunk.

## 5. Untrusted text: pass
There is no `dangerouslySetInnerHTML`, `innerHTML` or `eval` in `workers/api/app/src` (the lint also refuses `dangerouslySetInnerHTML`). Titles and names are rendered as React text; the browser test renders a title containing markup as text. The only `href` built from data is the card link, `page.openUrl`, which is null unless the page is published and its address is `new URL('/a/' + linkId, VIEW_BASE)` from the core, so a `javascript:` URL is impossible. It has `target="_blank" rel="noopener noreferrer"`, and the browser test asserts `window.opener === null`.

## 6. FDN-027: pass
- A grep of `workers/api/app/src` finds no `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout` or `setInterval`, including in the shadcn files under `components/ui/`. Those files are linted like everything else: a planted `React.useEffect` in `ui/button.tsx` failed.
- `work-check.yml` runs `npx --no-install eslint --no-inline-config --max-warnings 0 workers/api/app/src` as its own step, outside the tests.
- Plants, each exit 1 and then restored with `git checkout --`: `useEffect` from `react`; `useLayoutEffect as q` from a Radix package; `setTimeout(...)`; `window.setInterval(...)`; `setInterval` under `// eslint-disable-next-line`; `R["useInsertionEffect"]`; `useEffect as ue`; `const { useEffect: x } = await import("react")`.
- Gap (suggestion S1): `(g: typeof globalThis) => g.setTimeout(...)` passes the lint (exit 0). This is the same class as the admitted dynamic-access gap.

## 7. Deploy safety: pass
- `deploy.yml` adds `build` (`npm run build:app`, 3 min, gated) after `install`, before `checks`. `scripts/deploy-guard` requires exactly this step and this assets setting, and refuses a committed `app-dist/`.
- Each changed expectation in `deploy-guard.test.sh` is a genuine consequence:
  - `EXPECTED_CHECKS` 542→552: the new cases.
  - The budget 35→38 and the over-budget sums 39→42: the 3-minute build step.
  - `job limit 37`→`41`: the 37-minute case would now be under budget, so the test moved to another non-40 value that still trips the header check.
  - `jq 'del(.assets)'` for the copied configs: only the two real configs may carry assets.
  - The API-config assets cases now expect "must be exactly", and seven new variants (including `run_worker_first = false` and `del(.assets)`) are refused.
  No check was weakened.
- `scripts/smoke`'s new steps run with no session:
  - 303 `/next/pages`;
  - 401 JSON for `/_api/session` and `/_api/pages`;
  - 401 for a take-down with no session;
  - 403 for a stranger's `Origin` and for a `Bearer` key;
  - 200 for the entry script named by the on-disk manifest. The deploy job builds it in the same run, so the file names match what was deployed.
  - 404 for an unbuilt name.
  Each matches the Worker's real answers, which I checked with the workerd tests and the probe. Each has a failing harness case, so they should pass on the first production deploy.
- CI installs with `npm ci --ignore-scripts`. In the lockfile, every new `resolved` is on `registry.npmjs.org` or a local workspace. The only existing packages that moved are vite 8.4.1→8.4.4, rolldown and its bindings 1.3.4→1.5.0, postcss 8.5.34→8.5.35 and @oxc-project/types 0.160.0→0.162.0. Wrangler bundles the Worker with esbuild, not Vite, so the Worker build is unaffected, and every vitest project passes on the new Vite. The packages with install scripts are the same as on main (esbuild, fsevents, workerd).

## 8. The screen and licences: pass
- The browser tests cover:
  - sign-in, the cards, a click on the picture area or Enter on the title opening the public page in a new tab with no opener, and the menu button opening no tab;
  - Archive asking first (Cancel changes nothing) and then archiving without a reload, with the link 404; Restore at once, with the link 200; the counts;
  - the founder's removal shown as Removed with no menu;
  - the phone menu;
  - Mode following an emulated device change, Theme, storage being refused, and the avatar menu with sign-out.
  All have zero violations.
- The screenshots match `prototype/look-pages-arcade.png` and `look-phone-menu.png`: the pixel brand, OpenMono titles, Arcade outlines and offset shadows with normal gaps, and the starfield.
- Licences:
  - `workers/api/app/src/fonts/OpenMono-OFL.txt` is the SIL Open Font License 1.1 text, with copyright lines, next to the font files.
  - The app's runtime tree is MIT (81), ISC, Apache-2.0, 0BSD (tslib) and OFL-1.1 (the fontsource fonts), all acceptable.

## 9. Nothing else breaks: pass
- These are untouched: `workers/view/src`, `http.ts`, `mcp.ts`, `view.ts`, `flags.ts`, and every CSP line in `app.ts`. The only change in `app.ts` is the `handleReact` call and its import.
- The only core change adds `openComments` to `MyPage` and to the `listMine` SQL. The old `/pages` does not show it.
- No existing assertion changed: the only existing test files touched get additions, apart from the deploy-guard expectations in §7. All suites pass.

## Suggestions (not blocking)
- S1. The lint misses timers reached through an alias of the global (`g.setTimeout` where `g` is `globalThis`), and fully dynamic names. Note this beside the admitted gap.
- S2. `founder-checks.md` items 4 and 6 have small errors. The appearance menu is the palette icon, not "your picture". The card has no "Open" button.
- S3. With no session, a POST with a wrong `Origin` gets 403 `refused`, not the 401 signed-out answer, because the body is checked first. Both refuse, so this is harmless. Say it in the README, or swap the order for consistency.
- S4. `deploy-guard` exempts all of `workers/api/src/app-react.ts` from the SDK-only header scan. A future `Access-Control-Allow-Origin` there would be caught by the workerd tests and the smoke, but not by the guard. Narrowing the exemption to the CORP value would keep the guard's protection.
- S5. `Content-Type` is compared without regard to case (`Application/JSON` is accepted). This is correct per RFC 9110; I record it only because the contract says "exact".
- S6. `@eslint/js` is an unused dev dependency, and Vite warns about the 485 KB chunk. Both are already noted in the result.
- S7. Apply `result.md`'s proposed code-map and test-table rows to `AGENTS.md` (a governance file, so it is for the executive).

## Verdict
**pass-with-notes.** I found no blocking findings:
- The new take-down and put-back route holds against every attempt above and calls the same capabilities.
- Publish keys never appear, and the public viewer is untouched.
- Static Assets shadow and expose nothing and add no charge.
- The policies are exact.
- The FDN-027 lint is in CI and fails on the plants.
- The deploy, its guard and its smoke should pass in production.

## Round 2 (CI fix)
CI on the pull request failed only in `workers/api/smoke-test/smoke.test.mjs`: its `beforeAll` hit vitest's default 10 s hook timeout. The hook starts seven sets of local Workers one after another, and since this task each set also loads the built app's assets. HEAD bdeb5d2 is one commit on top of the round 1 record (d709876).

- `git diff 7c495c8 HEAD --stat`: only `smoke.test.mjs` (+2 −1), this file and `contract.md` (`status: in-review` → `done`). `git show --stat HEAD`: only `smoke.test.mjs`.
- The code change passes `120_000` as the `beforeAll` timeout and adds a one-line comment. No test, assertion, Worker option or step changed, and nothing is skipped.
- `npx vitest run --project smoke`: 1 file, 173 passed, 289 s.
- `npx vitest run --project smoke -t "fails when the API never serves the deployed version"` (the hook plus one short test): 1 passed, 172 skipped, about 9.4 s on this machine. So the hook alone is close to 10 s here, and a slower CI runner going over it is expected. It does not hang: it finishes well under the new 120 s limit.

Verdict on the delta: **pass.** It is a sound fix for a setup that is legitimately slower, and it does not weaken the test. The overall verdict stays **pass-with-notes**. Suggestion (not blocking): if the hook keeps growing, start the seven sets in parallel with `Promise.all`.

## Round 3 (CI fix, hook timeout in the project config)
CI failed again on the same class of problem in another file: `workers/view/test/state.test.mjs:25`, its `beforeAll` hit the default 10 s hook timeout (1825 tests passed, nothing else failed). That hook starts four sets of local Workers, which since this task load the app's assets. HEAD a7074b1 moves the fix from one hook to the project config.

- `git diff 7c495c8 HEAD --stat`: only `vitest.config.ts` (+4 −2) and the two task files. `git diff --quiet 7c495c8 HEAD -- workers/`: no difference, so `smoke.test.mjs` is byte-identical to 7c495c8 (the round 2 per-hook timeout is gone).
- The code change adds `hookTimeout: 120_000` to the `smoke` and `view` projects, with a two-line comment saying why. `testTimeout`, includes, tests and assertions are unchanged, and nothing is skipped.
- The setting takes effect in both projects. View: I put a 15 s wait at the end of the `beforeAll` in `state.test.mjs` and ran `npx vitest run --project view workers/view/test/state.test.mjs`: 19 passed, 20.4 s. Smoke: a temporary file `workers/api/smoke-test/zz-hook.test.mjs` with a 15 s `beforeAll` and one test, run with `--project smoke`: 1 passed, 15.3 s. Both would fail at the default 10 s. I restored `state.test.mjs` from a copy and deleted the temporary file; `git status` then showed nothing.
- `npx vitest run --project view`: 14 files, 416 passed, 21.2 s. `npx vitest run --project smoke`: 1 file, 173 passed, 171.9 s.
- It does not hide a hang. These hooks finish in seconds alone (round 2 measured the smoke hook at about 9 s with one test); they only pass 10 s when CI runs the suites side by side. A real hang still fails, at 120 s, with the same `HookTimeoutError`. A project-level setting also covers the other view files whose hooks start Workers, which a per-hook fix would miss one by one.

Verdict on the delta: **pass.** The overall verdict stays **pass-with-notes**.
