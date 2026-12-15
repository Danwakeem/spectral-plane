# T-0107 result

## Scope change, 2026-12-15: no flag

The founder removed feature flags from the product for now, so this work has none. `/next/…`, `/_api/…` and `/_app/…` are always served and need a session as the contract says: no session sends `/next/pages` home (303 to `/`, the app's usual header set), and `/_api/` answers a fixed JSON 401. Nothing here reads PostHog; `flags.ts` and the flag checks in `mcp.ts`, `http.ts` and `app.ts` are untouched (the one comment line I wrote in `app.ts` no longer mentions a flag). The flag cases were dropped from the tests, the smoke and the docs. Acceptance criterion 3 is read as: every existing test passes with no assertion changed, and the old addresses behave as before. I changed no existing assertion. In `scripts/deploy-guard.test.sh` I had to update expected numbers, because a build step adds 3 minutes to the deploy time budget (35 to 38) and a copy of the API config now carries `assets`; the intent of each case is unchanged.

## What changed

- A workspace `workers/api/app` (Vite 8, React 19, React Router 8 in data mode, Tailwind 4, shadcn/ui), built by `npm run build:app` into `workers/api/app-dist/` (git-ignored). `vitest.build-app.ts` builds it before a test run if the manifest is missing.
- Static Assets on the existing `spectral-api` Worker (`wrangler.jsonc` `assets` block): no new resource, no charge. The Worker writes the shell itself (`workers/api/src/app-react.ts`) with a fresh style nonce and serves `/_app/assets/<name>` from the binding.
- Session-only JSON routes under `/_api/` that call the existing capabilities (`listMyPages`, `takeDownMyPage`, `putBackMyPage`); `openComments` was added to the core's `MyPage` and `MyListedPage` and to the `listMine` SQL.
- The Pages screen at `/next/pages` in the approved look: cards, Archive (with confirmation) and Restore, tabs, phone menu in a Sheet, avatar menu with sign-out, Mode (System, Light, Dark) and Theme (Normal, Arcade).
- FDN-027 lint (`npm run lint:react`) and its step in `work-check.yml`, plus a `build:app` step there.
- `deploy.yml` has a `build` step after `install`. `scripts/deploy-guard` knows the step, the second exact assets setting (`{"directory":"app-dist","binding":"ASSETS","html_handling":"none","run_worker_first":true}`), refuses a committed `app-dist/`, and lets `app-react.ts` name the headers the viewer's `_headers` also holds (they are on the app origin, not the artifact origin).
- `scripts/smoke`: `app react` steps (no session: the 303, the `/_api` refusals for no session, a stranger's Origin and a key, and one built file's headers read from the manifest on disk). The built-file fetch is exempt from the generic SDK-only header check, and the step checks its own headers and "no CORS" itself.
- Docs: `workers/api/README.md` (new section), `workers/api/DESIGN.md` (React app section).

## Evidence per acceptance criterion

Commands run in the worktree at the final commit:

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npx tsc -p workers/api/app/tsconfig.json` | pass |
| `npm run build:app` | pass (JS 485.6 KB, 152.9 KB gzip; CSS 54.3 KB) |
| `npx vitest run --project workers` | 37 files, 1247 tests pass |
| `npx vitest run --project view` | 14 files, 416 pass |
| `npx vitest run --project smoke` | 171 pass (includes 13 new failing-case mutations of the `app react` steps) |
| `npx vitest run --config vitest.browser.config.ts` | 26 files, 274 pass, 2 skipped (not mine) |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 552 pass, 0 fail |
| `scripts/work-check lint` | 102 tasks ok |
| `npm run lint:react` | clean |

Tests run this worktree's code: breaking `JSON_POLICY` in the worktree's `app-react.ts` made 10 workerd tests fail, and restoring it made them pass again. The CSP-violation watcher in the browser test was shown to work: weakening the shell policy (dropping the nonce) failed the tests with `style-src-elem inline` violations. FDN-027 plants, each failed with exit 1 and was then removed: `useEffect` from react, `useLayoutEffect` imported by name from a Radix package, `setTimeout`, `React.useEffect` through the namespace, and `setInterval` under an `eslint-disable` comment.

Screenshots (`screenshots/`): desktop light and dark in Normal and Arcade, phone, card menu, phone menu, avatar menu, archive confirmation, archived tab.

## Exact policies

- Shell: `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-<fresh>'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`
- JSON: `default-src 'none'; frame-ancestors 'none'`
- Built files: `default-src 'none'`, with `Cache-Control: public, max-age=31536000, immutable`, `Cross-Origin-Resource-Policy: same-origin`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`
- Server-rendered pages (unchanged, byte for byte): `default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`

`font-src 'self'` is the one directive beyond R-0018's draft (self-hosted fonts are blocked by `default-src 'none'` otherwise). The nonce is needed for Radix's scroll-lock `<style>`. No `unsafe-inline`, no other origin.

## Runtime dependencies (workers/api/app, exact pins)

| Package | Version | Licence |
| --- | --- | --- |
| react, react-dom | 19.3.1 | MIT |
| react-router | 8.5.4 | MIT |
| radix-ui | 1.8.4 | MIT |
| get-nonce | 1.0.1 | MIT (pinned directly, verification S9) |
| lucide-react | 1.92.0 | ISC |
| class-variance-authority | 0.7.1 | Apache-2.0 |
| clsx | 2.1.1 | MIT |
| tailwind-merge | 3.7.3 | MIT |
| @fontsource-variable/geist | 5.3.1 | OFL-1.1 |
| @fontsource/pixelify-sans | 5.3.1 | OFL-1.1 |

OpenMono (titles): SIL OFL 1.1, from `https://github.com/sst/opencode` commit `31b127dd40c3da048cd38a00fa5fdc536f85b154`, `packages/data/app/src/asset/fonts/` (`openmono-regular-latin.woff2`, `openmono-bold-latin.woff2`), with `OpenMono-OFL.txt`, all in `workers/api/app/src/fonts/`. Dev tools (not shipped): vite 8.4.4, @vitejs/plugin-react, tailwindcss and @tailwindcss/vite 4.3.5, shadcn 4.24.1, tw-animate-css, eslint 10.17.0, @babel/core and @babel/eslint-parser 8.1.8, TypeScript types for React.

Lockfile: regenerated with `npm install --ignore-scripts`; 473 packages added, none removed; existing ones that moved: vite 8.4.1 to 8.4.4, rolldown 1.3.4 to 1.5.0, postcss 8.5.34 to 8.5.35, @oxc-project/types 0.160.0 to 0.162.0.

## Measured contrast (real computed colours in Chromium; all at least 4.5:1)

| Pair | Light | Dark |
| --- | --- | --- |
| Heading | 16.21 | 16.55 |
| Subtitle | 6.67 | 8.22 |
| Card title | 17.18 | 15.12 |
| Card meta | 7.07 | 7.51 |
| "1 open" badge, Archived badge | 9.73 | 13.63 |
| Removed badge | 6.38 | 8.01 |
| Placeholder | 5.92 | 6.77 |
| Tab active (Normal / Arcade) | 16.21 / 13.86 | 9.69 / 13.63 |
| Tab inactive | 5.92 | 6.77 |
| Nav active | 14.40 | 13.63 |
| Nav Access | 6.67 | 8.23 |
| Menu item, menu label | 17.18 | 15.12 |
| Dialog title, description | 16.21, 6.67 | 16.55, 8.22 |
| Dialog Archive button | 6.38 | 4.92 |
| Dialog Cancel | 16.21 | 11.76 |

Token pairs: primary button text 6.96 / 9.00; destructive on background 6.01 / 8.77; accent focus 14.79 / 11.79. One failure was found and fixed: the inactive tab in Arcade light was 4.29, now fixed by a muted-foreground override.

## Deviations and decisions

- **Lint.** `typescript-eslint` cannot load because the repo's TypeScript is 7 (no JS API), so ESLint uses Babel's parser (`.ts` with the `typescript` plugin, `.tsx` with `jsx` and `typescript`). R-0018's `no-restricted-imports` with `importNames` also refuses `import * as React`, which every shadcn file has, so it is replaced by `no-restricted-syntax` selectors (named imports from any package, member access including string-literal computed access, destructuring, calls, `dangerouslySetInnerHTML`) plus `no-restricted-globals` and `no-restricted-properties` for timers. Known gap: fully dynamic access such as `R["use" + "Effect"]` is not caught.
- **Assets and build order.** The Worker imports the build's manifest, so the app must be built before type-check, tests and deploy: CI builds first, and the test global setup builds if missing.
- The server-side rendered `/pages`, `/keys`, `/account` are untouched.

## Could not be verified

- The deploy workflow change cannot be tested short of production; the guard and its 552 cases and the smoke harness test its shape.
- The production smoke runs as `e2e` with no session, so it sees only the no-session answers and one built file. A signed-in screen in production is seen only by the founder (checks below).
- A flash of the wrong mode is possible before the script applies a stored mode (no inline script is allowed).
- `app-dist/index.html` and `.vite/manifest.json` are uploaded as assets but unreachable (the Worker serves only `/_app/assets/<name>`).
- The OFL text is not copied into the build output; it is in the source folder.
- `@eslint/js` is listed in the app's dev dependencies and unused.
- Vite warns about a chunk over 500 KB (485 KB raw, one bundle on purpose).
- Cards show only the placeholder picture (screenshots are a later step, B2). No regression tests exist for "Make a key", which is unchanged.

## Proposed text for AGENTS.md (not applied)

Code map row: `workers/api/app/` | The React management app (Vite, React Router, shadcn/ui), built by `npm run build:app` into `app-dist/`; `workers/api/src/app-react.ts` serves its shell, `/_app/assets/` and the session-only `/_api/` routes.

Test table rows: "What the React app shows and does" | `workers/view/browser-test/app-react.test.mjs` | `npm run test:browser`; "The app's adapter" | `workers/api/test/app-react.test.ts` | `npx vitest run --project workers`. Note: run `npm run build:app` before type-checking or testing if `workers/api/app-dist/` is missing (the test setup does it for tests). The FDN-027 lint is `npm run lint:react`.
