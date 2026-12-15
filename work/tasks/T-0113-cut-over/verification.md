---
task: T-0113
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 83dd04aceb196092b97a29d39249426899c3be56
verdict: pass-with-notes
---

# T-0113 verification

Round 1. HEAD cbd6d01 is one commit on dd8e8f7. Since then origin/main has moved one commit (63ca16a, AGENTS.md only). This commit does not touch AGENTS.md, `opencode.jsonc`, `.opencode/**`, `workers/view/src`, `view.ts`, `share-metadata.ts`, `mcp.ts` or `infra/` (checked with `git show --stat HEAD` and `git diff --stat`). Risk `boundary`, so I probed adversarially. I read the contract before `result.md`. Then I read the diff of `app-react.ts`, `app.ts`, `account.ts`, `favicon.ts`, `app-style.ts`, `icons.ts`, the React routes, `notices.tsx`, `lib/api.ts`, `main.tsx`, `scripts/smoke` and its harness. From the tests I read `app-react.test.ts`, `my-keys.test.ts` and the new browser test of the cut-over. Nothing blocks.

## 1. Checks on this head (run by me, in this worktree, real `node_modules` directory)

| Command | Result |
| --- | --- |
| `npm run build:app` | built (Vite's usual chunk-size warning only) |
| `npm run check` (`tsc -p tsconfig.json && tsc -p workers/api/app/tsconfig.json`) | exit 0 |
| `npm run lint:react` | exit 0, clean |
| `npx vitest run --project workers` | 39 files, 1153 passed |
| `npx vitest run --project view` | 14 files, 407 passed |
| `npx vitest run --project smoke` | 1 file, 169 passed |
| `npm run test:browser` | 24 files, 278 passed, 3 skipped (126 s) |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `scripts/work-check lint` | 109 tasks ok |
| `shellcheck scripts/*` | exit 0 |
| grep for `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval` in `workers/api/app/src` and `workers/api/src` | none |

Proof that the suites run this worktree's code. I broke the code, saw a test fail, restored it, and checked that `git status` was clean after each one:
- In `app-react.ts`, `MOVED["/keys"]` set to `/pagez`: `app-react.test.ts` failed 1 of 16 ("sends the old addresses ...").
- In `scripts/smoke`, the `/access` location set to `/x`: the smoke project failed 84 of 169.
- In `favicon.ts`, the ICO link href set to `/favicon.icx`: the browser test `app-react.test.mjs` failed 1 of 12 ("the cut-over (T-0113)").

## 2. Acceptance criteria

1. **Screens at the main addresses, `/next/*` and `/keys` redirect.** Pass. The browser suite drives Pages, Access and Account at `/pages`, `/access` and `/account`. That covers search, archive and restore, make and revoke a key, revoke an agent, name, picture, add and remove a way, matching, and sign out. `app-react.test.ts` and my probe (section 3) show the redirects.
2. **Server pages unchanged in policy and behaviour.** Pass. In `git diff` no `Content-Security-Policy` value, `SECURITY_HEADERS`, `shellPolicy`, `ASSET_POLICY` or `JSON_POLICY` changed. `html()` only gains the two `<link rel="icon">` tags in the body. The sign-in, Allow, join, shown-once key and error-page tests pass. The Allow page's text now points to `/access` ("Agents you allowed" on Access).
3. **Favicon, zero policy violations.** Pass. The browser test checks the React Account screen. I also checked the server pages myself, because the browser suite only fetches the home page's HTML and does not render it. A temporary browser probe (since deleted) loaded `/`, `/nothing-here` and `/pages` signed out in Chromium. Each fetched `/favicon.svg` with 200, the SVG decoded at 150 px, and there were no CSP console messages. Both pages run under `img-src 'self'`. No directive is looser.
4. **Each deleted test has a replacement.** Pass. I checked the security-relevant ones in full:
   - Key shown once. It is still `POST /keys` → `200` HTML, no-store. `my-keys.test.ts` now asserts the key is absent from `/keys`, `/pages`, `/access`, `/account` and every `/_api/` GET. My probe repeated this.
   - Revoke key and revoke agent. They go through `/_api/keys/revoke` and `/_api/agents/revoke` with Origin, JSON and CSRF checks (`app-access-account.test.ts`). Another account's id still gets one identical answer.
   - Take-down. Archive and Restore were already on `/_api/pages/take-down` and `/put-back`, unchanged.
   - Picture. It is still `GET /account/picture/<id>` with an owner-only session.
   
   I checked the rest as a sample: the `?done=` words of Add-a-way, and the landing notices. `accountResult` and `accessResult` carry the same words as the old `resultWords` and `KEY_RESULTS`. That includes `otherAccountWords`: the core string matches the inline one in `notices.tsx`.
5. **Commands.** Pass (table above). After merge, the production smoke and the founder's use are still to come.

## 3. Boundary probes (temporary workerd test, run and deleted; the source is kept at `$TMPDIR/spectral-plane/T-0113-review/zz-review-probe.test.ts`)

- **Redirects.** All requests below were signed in, and none set a cookie.

  | Request | `Location` |
  | --- | --- |
  | `/next//evil.example`, `/next/%2F%2Fevil.example`, `/next/\evil.example`, `/next/pages/..//evil.example`, `/next/https://evil.example`, `/next/pages#//evil` | `/pages` |
  | `/keys?//evil.example` | `/access?//evil.example` |
  | `/keys?\\evil.example` | `/access?\\evil.example` |
  | `/next/pages?@evil.example` | `/pages?@evil.example` |
  | `/keys?%0d%0aSet-Cookie:x=1` | `/access?%0d%0aSet-Cookie:x=1` |

  Every target is a fixed path followed by a `?` query, so none of them can become an off-host address. `/keys/`, `/KEYS`, `/Pages`, `/pages/`, `/access/x` and `//pages` all get `404` with the server policy.
- **Signed out.** `/pages`, `/access`, `/account`, `/pages?q=x`, `/keys` and `/next/pages` each get `303 /` with an empty body and the server policy string. `/_api/landing` gets `401 {"error":{"code":"unauthorized"}}`.
- **Deleted POST routes, signed in with a valid CSRF token and the right Origin.** `/pages/take-down`, `/pages/put-back`, `/keys/revoke`, `/keys/agents/revoke`, `/account/remove`, `/account/matching`, `/account/dismiss`, `/account/profile/name`, `/account/profile/picture/remove` and `/account/profile/picture/from/github` all get `404` under the server policy. Afterwards the `takedowns` table had 0 rows and the page was still `published`. No second way to change a page is left.
- **`GET /_api/landing`.** It follows the `/_api/` rules: the session cookie is required, a request with `Authorization` gets 403, the policy is `default-src 'none'; frame-ancestors 'none'`, and it sends no CORS header and no cookie.
  - For `?offer=<script>`, `__proto__`, `constructor`, `email`, `github` and `google` (none of them real for this account), and for `?joined=1` and `?joined=<b>`, it answers `{"notice":null,"joined":null,"offer":null}`. No query text is ever echoed.
  - `offer` is only set from the fixed `PROVIDER_LABELS` and `providers` tables, after `checkOffer` says it is real. That is the same rule as the old `landingNotice`, so it leaks nothing beyond what the old Pages page showed.
  - `notices.tsx` renders only React text nodes. The form's `action` uses the server's provider id.
  - `getLanding` forwards only `joined=1` and an offer matching `^[a-z]{1,20}$`.
- **Smoke against production.** Every new or changed step runs without a session and without the key: `/access` and `/keys` signed out, the icon link on `/`, the headers and bytes of `/favicon.svg` and `.ico`, and the 401 of `/_api/account/picture*`. The steps that were removed needed routes that are now deleted. The app host is served only by `spectral-api` (`run_worker_first: true`, and `app-dist` has no favicon file), so nothing depends on the order in which the two Workers deploy. The SVG check `href=.[^#]` passes on the real SVG (`href="#ring"`). The ICO check reads `00000100`, which matches the file.

## Blocking findings

None.

## Suggestions (non-blocking)

1. Stale docs in `workers/api/README.md`:
   - Line 309 still describes `POST /keys/agents/revoke` answering `303 /keys?done=agent-…` as if it worked, although line 218 says it is gone.
   - Line 154 still says a held session gets `/keys?done=held`; it is now `/access?done=held`.
   - Line 330 says "the agent on `/keys` and the page in 'Your pages'".
   - `infra/MANUAL.md:73` says "the card on `/next/pages`". `infra/` is out of scope for this task.
2. AC3's browser test checks violations on a React screen only. Add a `noViolations` check on one server page (for example `/`) to keep the evidence I gathered by hand.
3. `notices.tsx` keeps its own copy of the provider names (`PROVIDERS`) and of the "already signs in to a different account" words. The server's `PROVIDER_LABELS` and `otherAccountWords` hold the same text, so a third provider would need both copies changed.
4. In `my-keys.test.ts`, the forged-revoke cases now run against the JSON route with a filtered list. The cross-site JSON revoke cases are covered in `app-access-account.test.ts`. That is fine, but the file now mixes two adapters.
5. Deviations 2 and 3 in the result (a signed-out POST to a deleted route gets `404` instead of `403`; an unknown `/next/...` signed in goes to `/pages` instead of `404`) open nothing. I accept both.

## Not verified

- The production smoke on speck.page. It runs after deploy, and I made no Cloudflare calls.
- How the tab icon looks in a real tab. I did not view the `.ico` at 16, 32 and 48 px.
- Browsers other than Chromium.
- The interaction with T-0112's changes to `scripts/smoke`, the README and the harness. That is left to round 2, as instructed.

## Round 2 (HEAD 83dd04a, rebuilt on origin/main 053c4b8, which contains T-0112)

**What changed since round 1.** I compared the T-0113 patch file by file: `git diff dd8e8f7 cbd6d01` (round 1) against `git diff origin/main HEAD` (now). Both touch the same 65 files. Only four of them differ: `scripts/smoke`, `workers/api/README.md`, `workers/view/browser-test/app-react.test.mjs` and `result.md`.
- **Product code** (`workers/api/src`, `workers/api/app/src`, `packages/`) is byte-identical to round 1, so every round-1 probe still holds.
- **`smoke.test.mjs`** carries the same T-0113 lines as in round 1. They now sit beside T-0112's lines, which were already on main.
- **Root `README.md`.** T-0113 does not touch it, although the worker's message said it did.

**`scripts/smoke`, both tasks together.**
- **The new `app_icon` flag.** It is set to `no` at the top and set to `yes` only around the single `app_request` of the app-icon step (lines 1670 to 1672). `forbidden_headers` (line 147) exempts `/favicon.*` only while the flag is `yes`. So T-0112's viewer favicon step (lines 554 to 574, `view_request` to speck.page) still gets the full forbidden-header check plus its own header-set and cache checks.
- **The flag is needed.** With `app_icon=yes` on line 1670 turned into `no`, the smoke harness fails 26 of 177 tests. I restored the line and `git status` was clean.
- **The two favicon steps never meet.** They go to different hosts and Workers. The viewer's icon comes from `workers/view`. The app's icon comes from `spectral-api`, which handles every app-host request itself (`run_worker_first: true`).
- **Nothing in T-0113's steps can fail on production.** None needs a session or a key. T-0112 changed nothing in the app routes: in `workers/api/src` it changed only `mcp.ts` (tool words about the preview picture), `store.ts` and `view.ts`.
- **One die message on main is now wrong.** The viewer ICO check expects `000001000200`, an icon with two images. It is T-0112's step and holds for T-0112's file. The app's ICO has three images, and its own check reads only the first 4 bytes. Neither step can trip on the other's file.

**Words.** In T-0112's MCP tool words, `packages/core/src`, `workers/view/src` and `workers/view/README.md` there is no mention of `/keys`, `/next/` or "Your pages". In `workers/api/README.md`, round 1's note 1 is fixed:
- the agents paragraph now names `POST /_api/agents/revoke` and says the form is gone;
- the hold paragraph says `/access?done=held`;
- the Allow tests line says Access and Pages.

What remains is only history ("once `/keys`") and the redirect table. `infra/MANUAL.md:73` still says `/next/pages`; `infra/` is out of scope for this task.

**Note 2 fixed.** `app-react.test.mjs` now opens `/` in a context with no session and checks that the home page has no policy violation while it loads the icon and its style sheet.

**Commands (round 2, this worktree).**

| Command | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | exit 0 each |
| `npx vitest run --project workers` | 40 files, 1187 passed |
| `npx vitest run --project view` | 15 files, 431 passed |
| `npx vitest run --project smoke` | 1 file, 177 passed |
| `npm run test:browser` | 24 files, 278 passed, 3 skipped (188 s) |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/deploy-guard` | ok |
| `scripts/work-check lint` | 110 tasks ok |
| `shellcheck scripts/*` | exit 0 |
| `app-design.test.mjs` alone, 3 times | 3 of 3 passed each time |

**The `app-design.test.mjs` flake.** It did not happen for me: once inside the full browser suite and three times on its own, it passed every time. I can't reproduce it, so I can't call it a real fault. The worker's single failure under load looks like timing in the shared local stack, not product behaviour. If it comes back in CI, record which test and which assertion failed.

**Round 2 verdict: pass-with-notes.** Nothing blocks. Round-1 suggestions 3 and 4 still stand: `notices.tsx` keeps its own copy of the provider names and words, and `my-keys.test.ts` mixes two adapters. Not verified: the production smoke after deploy, and browsers other than Chromium.
