# T-0113 result

## What was built

- **The React screens are the app.** `/pages`, `/access`, `/account` serve the shell. With no session each answers `303 /` with the server-rendered header set, as the old screens did. The router's `/next` base path is gone, so every link inside the app is a main address.
- **Old addresses redirect** (`app-react.ts`, fixed paths only, query kept): signed in, `/keys` goes to `/access`, `/next/pages|access|account` go to the same screen without `/next` (so `?q=` survives), and any other `/next/...` goes to `/pages`. Signed out: `303 /`. POST `/keys` is not touched.
- **The app icon.** The planet of `docs/brand/prism-orbit.svg` (`src/favicon.ts`): `/favicon.svg` and `/favicon.ico` (16, 32 and 48 px PNGs in one file). Served from the app's own origin with `Content-Security-Policy: default-src 'none'`, `Cross-Origin-Resource-Policy: same-origin`, `Cache-Control: public, max-age=86400`, no cookie. `<link rel="icon">` pair on the shell and in `html()` (every server-rendered page). No policy string changed, no directive loosened.
- **Deleted:** the server-rendered Pages, Keys-and-agents and Account screens and their handlers (`pages`, `keys` GET, `account` GET, `changePage`, `revokeKey`, `revokeAgent`, the profile, name, picture, matching, dismiss and remove-way handlers, their result-word tables and helpers), the unused icons, and the CSS only they used (the smaller step of R-0018 §6.1: `/app.css` stays, trimmed; `app-style.ts` is not deleted because the comments interface copies its tokens and three icons, which `comments-look.test.ts` checks).
- **Kept server-rendered, policy string byte for byte:** home and sign-in, the callbacks, the join question and its answer, Allow and its answers, the shown-once key page (`POST /keys`), `POST /account/add/<provider>`, `POST /auth/sign-out`, `GET /account/picture/<id>`, the Refused, Not found and Something went wrong pages. Their redirects now name the main addresses (`/access?done=held|full|name`, `/account?done=...&p=...`, `/pages?joined=1`, `/pages?offer=...`).
- **Behaviour that had no home on the React screens, built (not a stop condition):** `GET /_api/landing` returns `{notice, joined, offer}` (the A5 way notice, the "now signs in here too" words after a Yes, and the offer to make two accounts one, only when real). `components/notices.tsx` shows them on Pages and Access, and the three loaders turn `?done=` into the old words (`accountResult`, `accessResult`). The offer's button is a plain form post to `POST /account/add/<provider>`.
- **Smoke** (`scripts/smoke`): follows the moved addresses (Access and `/keys` signed out, the icon on the home page, `/favicon.svg` and `/favicon.ico` headers and contents, the picture routes with the other JSON routes); the old take-down and picture form steps are replaced by the JSON ones already there. 11 new failing cases in `smoke.test.mjs`. `deploy-guard` names no routes: unchanged.
- **Docs:** `workers/api/README.md` (routes table, cut-over paragraph, `/_api/landing`, every section that named a deleted route or test) and `workers/api/DESIGN.md` (classes and icons removed, the icon, the sheet).

## What each old address now answers

| Address | Signed in | No session |
| --- | --- | --- |
| `GET /pages`, `/access`, `/account` | React shell | `303 /` |
| `GET /keys` | `303 /access` | `303 /` |
| `GET /next/pages`, `/next/access`, `/next/account` (+ query) | `303` same screen without `/next` | `303 /` |
| other `GET /next/...` | `303 /pages` | `303 /` |
| `POST /pages/take-down`, `/pages/put-back`, `/keys/revoke`, `/keys/agents/revoke`, `/account/remove`, `/account/matching`, `/account/dismiss`, `/account/profile/...` | `404` Not found (server policy). The JSON routes of T-0107/T-0111 do the same work. | same `404` (was `403 Refused`) |
| `POST /keys`, `POST /account/add/<p>`, `POST /auth/sign-out` | unchanged | unchanged |

## Deleted or changed tests, each beside what covers it now

**Workerd** (`workers/api/test`, all pass):

- `app-react.test.ts`: first test and policy test use the main addresses; new tests for the redirects (query, no session, other methods, injection attempts), the icon files, the icon links.
- `app-access-account.test.ts`, `allow.test.ts` (link text), `comments-look.test.ts` (icons kept), `google-sign-in.test.ts`, `sign-in.test.ts`: names and form tokens read from `/_api/session`; CSP check skipped for shell and JSON answers, which `app-react.test.ts` pins byte for byte.
- `app-design.test.ts`: the page list is now the server pages only (key shown once with a hostile name, home, notes, unknown path, a 403). Deleted pages are covered by `app-react.test.ts` (shell: no data in it) and the browser tests.
- `my-pages.test.ts`, `my-keys.test.ts`, `agents.test.ts`, `profiles.test.ts`, `profile-picture.test.ts`: the same assertions through `/_api/pages`, `/_api/keys`, `/_api/agents`, `/_api/account/*`. Statuses differ where the old form said 400 (404 or 503 now). HTML-only assertions became JSON-state ones.
  - Deleted: "header on /pages and /keys" and "Make a key link on empty Pages" (React: `app-react.test.mjs` top bar, `access-account-react.test.mjs` empty Access); "keys page title is Keys and agents" (the heading is Access now); "refused page keeps typed text escaped" (the screen keeps the typed text: `access-account-react.test.mjs`, name refused with its words); "title escaped in the page HTML" (JSON holds the raw title; the shell holds none; `app-react.test.mjs` MARKUP test shows it as text).
- `account-page.test.ts` and `ask-before-joining.test.ts`: the add-a-way, absorb and join flows are unchanged; assertions on the Account and Pages HTML now read `/_api/account`, `/_api/landing`, `/_api/session`; remove, matching and dismiss go through their JSON routes with a helper that maps the answer to the old `?done=` word, so the 100+ outcome assertions stay as they were. Deleted: the assertions that the page says "your other sessions were ended", "stays off", "cannot remove another way yet", "Another account here has the same address..." and similar words. They are now the React screen's words (`notices.tsx`, `routes/account.tsx`); the browser tests `account.test.mjs`, `google-sign-in.test.mjs` and `access-account-react.test.mjs` check the ones a person sees.

**Browser** (`workers/view/browser-test`, all pass):

- Deleted `keys.test.mjs` (covered by `access-account-react.test.mjs`: make a key, shown once and never again, publishes, revoke, five-key limit), `agents.test.mjs` (same file: agent listed, revoked, token refused), `my-pages.test.mjs` (`app-react.test.mjs`: cards, Open, archive, restore, another site refused; the house account's list: `my-pages.test.ts`), `profile-picture-account.test.mjs` (`access-account-react.test.mjs`: the picture loads from our address; policy `img-src 'self'` pinned in `app-react.test.ts`).
- Changed: `app-react`, `access-account-react` (`/next/...` to main addresses; new test of the old addresses and the icon), `screenshots`, `sign-in`, `google-sign-in`, `allow`, `account` (the add, absorb, refuse, remove and attacker flows through the React Account screen), `app-design` (home at 390 px, React Pages at 390 px with the 200-character title, the shown-once key on a phone). Deleted from `app-design`: the grid and card-per-page tests (React cards: `app-react.test.mjs`).

## Commands

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` and `npm run check` | clean |
| `npm run lint:react` | clean |
| `npm run build:app` | builds |
| `npx vitest run --project workers` | 40 files, 1187 tests pass |
| `npx vitest run --project view` | 15 files, 431 pass |
| `npx vitest run --project smoke` | 1 file, 177 pass |
| `npx vitest run --config vitest.browser.config.ts` | 24 files, 278 pass, 3 skipped (as before) |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/work-check lint` | 110 tasks ok |

## Deviations

1. The contract lists "the old screens' behaviour has a home" as a stop condition. Four behaviours had none on the React screens (the `?joined=1` and `?offer=` words, the A5 notice on Pages and Access, the `?done=` words after Add a way and Make a key). I built them (above); each is a thin read of an existing capability. Say if you wanted it handled differently.
2. A signed-out POST to a deleted route is `404` (was `403 Refused`). Nothing changes either way.
3. An unknown `/next/...` path signed in goes to `/pages` (was `404`).
4. The favicon's `Cache-Control` is `public, max-age=86400`; the smoke's forbidden-header check exempts the two icon paths (as it does for `/_app/assets/`) and the icon step checks the headers itself.

## Unverified

- Not run against production: the post-deploy smoke on speck.page. The `.ico` was rendered and looked at locally only (16, 32 and 48 px).
- Browsers other than Chromium; the tab icon was proved by the SVG decoding in the page and no policy violation, not by looking at a tab.

## CSS option chosen

The smaller step of R-0018 §6.1: `/app.css` kept and trimmed. Reason: `page-preview.html` copies the tokens and three icons from it and a test enforces that.

## Proposed AGENTS.md text (not applied)

In the code map, replace the `workers/api/src/http.ts`, `mcp.ts` row's neighbour with one row: "`workers/api/src/app-react.ts`, `workers/api/app/`: the app's screens (`/pages`, `/access`, `/account`) and their JSON routes (`/_api/`), React; `workers/api/src/app.ts` is only sign-in, Allow, the shown-once key and the Add-a-way post. A screen is tested in `workers/api/test/app-*.test.ts` and `workers/view/browser-test/*-react.test.mjs`." And in "Where tests go": "A React screen: `workers/view/browser-test/`, with the JSON route in `workers/api/test/`."

## Screenshots

`work/tasks/T-0113-cut-over/screenshots/`: Pages, Access and Account at their main addresses (`pages-*.png`, `access-*.png`, `account-*.png`, phone and laptop, light, dark, Arcade), taken by the browser tests.

## Rebuilt on T-0112

Applied on `t-0112-clean` (branch `t-0113-on-0112`) with `git apply --3way`; no textual conflicts. Two things needed care:

- **Favicon names.** T-0112 added the viewer's `favicon: svg|ico` steps (`/favicon.svg`, `/favicon.ico` on speck.page); mine are `app icon: ...` on the app host. Labels, harness cases and `smoke: ok:` lines differ, so nothing collides. My exemption in `forbidden_headers` (the icon's `Cross-Origin-Resource-Policy`) would also have applied to the viewer's icon, so it now holds only while the app-icon step runs (`app_icon=yes`); the viewer's icon keeps the full check.
- **README.** T-0112's and my paragraphs sit in different sections and both stay. Fixed the stale lines the review found: `POST /keys/agents/revoke` (now `/_api/agents/revoke`), `/keys?done=held` (now `/access?done=held`), "agent on /keys ... Your pages", and the top-bar names.
- Added a policy-violation check on the server-rendered home page to the cut-over browser test.
