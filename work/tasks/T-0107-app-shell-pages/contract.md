---
id: T-0107
title: The management app in React, first step, the shell and the Pages screen at /next/pages
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
risk: boundary
---

## Objective
Build task B1 of `docs/research/R-0018-app-in-react.md` (§13), with the founder's decisions of 2026-12-15: FDN-060 (the app becomes React with shadcn/ui), D1 to D9 (R-0018 §2), "A1–A8 a, A9 b" (FDN-061), and the look the founder approved on a clickable prototype ("Everything looks great let's start building", FDN-062). After this task the founder signs in, opens `/next/pages`, and sees their pages as cards in the approved look. The old `/pages`, `/keys` and `/account` are untouched.

Read first: `AGENTS.md` (all of it; "Effects and timers" binds every line of React here), R-0018 §3, §4, §5, §7.1 to §7.4, §9, §10, §11, §12 and §13 item 1, and `work/tasks/T-0104-app-react-design/verification.md` (suggestions S6, S7, S9). Read the code R-0018 cites before changing it. The approved prototype's sources are in this task's `prototype/` folder (a visual and behavioural reference only: it used made-up data, Base UI primitives and no router; do not copy its structure where R-0018 says otherwise, and do not import from it).

## Scope
**Tooling and serving (R-0018 §3, §4; A1, A2, A3, A6)**
- A new workspace for the app (place and name per R-0018 §3.1): plain Vite, React, React Router with loaders and actions, Tailwind, shadcn/ui components added with its CLI and kept unedited where possible. Versions pinned exactly; `npm ci --ignore-scripts` must work in CI.
- Built files are served as Static Assets by the existing `spectral-api` Worker under the path R-0018 §4 names. No new Worker, binding, product or charge (AP-025). `deploy.yml` builds the app before the deploy; `scripts/deploy-guard` is taught the asset setting. Rollback takes code and assets together (§4.6).
- The shell: served by the Worker for `/next/*` with the policy of R-0018 §5.1 for React routes, with a per-response style nonce, and the rest of today's header set (§5.2). Server-rendered pages keep today's policy string byte for byte. Align `font-src` and any other directive the real build needs (verification S9), each one justified in the result; no `unsafe-inline`, no `unsafe-eval`, nothing from another origin.
- **FDN-027 lint:** ESLint with the fixed rule set of R-0018 §12.1 plus an import-specifier rule for effect hooks imported by name from any package (verification S6), `--no-inline-config`, as a step in `.github/workflows/work-check.yml` (or the workflow R-0018 names), outside tests. No `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout` or `setInterval` in our code. If a shadcn component we need fails the lint, pick another or report; never suppress.

**No flag (amended 2026-12-15, FDN-063):** the founder decided to take feature flags out of the product, so `/next/…`, `/_api/…` and the built files are simply served; nothing reads a flag `spectral-app-react`. Every `/next/…` and `/_api/…` answer needs a session. This replaces decision A4's flag; the `/next/` addresses stay until the cut-over task.

**API (R-0018 §5.3):** session-only JSON routes under `/_api/`: the session (name, picture address, the form token), the caller's pages (title, version, times, live or archived, open-comment count, and whatever the card needs; never a publish key, never another account's page), take-down and put-back. Each state-changing route checks the strict session cookie, the form token, an exact `Origin`, exact `application/json` and a size bound, never reads `Authorization`, and sends no CORS headers. They call the same capabilities as today's handlers (AP-009): no validation or authorization in the adapter. Take-down behaviour is unchanged (D1); only the word shown is "Archive".

**The Pages screen, in the approved look (see `prototype/` and its three `look-*.png`)**
- Top bar with no divider under it: the planet from `docs/brand/prism-orbit.svg` (planet only, crisp pixels) beside "Spectral Plane" in the pixel font (Pixelify Sans, OFL, self-hosted from its npm fontsource package); links **Pages** and **Access** (Access goes to today's `/keys` until B4); an appearance menu (palette icon) with **Mode: System / Light / Dark** (System is the default and follows the device live through `matchMedia` and `useSyncExternalStore`) and **Theme: Normal / Arcade** (Normal is the default), both remembered in `localStorage` with every storage and history call tolerant of refusal; the avatar menu with Account (today's `/account`) and Sign out (today's form post). On a phone: a hamburger on the left opening a shadcn Sheet with Pages, Access, Account, the person's name and Sign out.
- Theme by overriding shadcn's CSS variables from the planet's palette, light and dark (values in `prototype/src/index.css`); Arcade adds square corners, 2px outlines, hard offset shadows, the pixel-cut active tab and nav item, the quiet starfield behind the page title, and the planet with stars in placeholders. **Arcade must keep the normal gap between sections and cards.** Text contrast at WCAG AA; state the measured pairs.
- Titles (page heading, card titles, section, dialog and menu titles) in **OpenMono**, the font opencode.ai uses, self-hosted. Its licence: the opencode repository ships `OpenMono-OFL.txt`; fetch and read that licence text, put it next to the font files, and name the source of the font files in the result. **If you cannot read the licence text, or it is not the SIL Open Font Licence, stop and report; do not ship the font.** The two files in `prototype/fonts/` were taken from opencode.ai's site for the prototype only. Body text: the font the prototype uses (Geist, OFL, from its fontsource package) or the system font if you find a reason; say which.
- Heading "Pages" with the line "Everything your agents have published as you."; tabs **Published n / Archived n** (A9 b).
- A card per page: a picture area on top showing the **placeholder** ("Preview not ready yet"; screenshots are task B2), the title, version, published time, and an "n open" comments badge when there are open comments. **No Open button: the whole card is one link that opens the page in a new tab** (R-0018 §7.2: one link, one menu, keyboard and screen reader). A "…" menu with **Archive** (asks for confirmation) on a published page and **Restore** (at once) on an archived one, through React Router actions; the list updates without a reload. An archived card is not a link. Empty states for both tabs.
- A page removed by the founder key (not by its owner) shows as R-0018 §9 says and offers no Restore.
- No search box yet (T-0106's search is a separate task still in review; the box comes next).

**Tests, smoke, docs**
- Browser tests (`workers/view/browser-test/` or where R-0018 §12.3 puts them; waits on locators and events only): sign in, open `/next/pages`, see cards, a card click opens the public page in a new tab, archive with confirmation moves the card to Archived and the public page answers as a taken-down page does today, restore brings it back; the phone menu; mode and theme switching including System following an emulated device change; **zero CSP violations** on every screen and menu; with no session, `/next/pages` and each `/_api/` route give the signed-out answer.
- workerd tests for the `/_api/` routes: each refusal (no session, wrong or missing token, wrong Origin, wrong content type, too large, an `Authorization` header alone, another account's page id), and that answers never contain a key or another account's data.
- `scripts/smoke` steps per R-0018 §12.4, with a passing and a failing harness case. The production smoke runs as the house key `e2e` with no session. A smoke failure rolls the deploy back, so prove each step against the harness case that mirrors production.
- `workers/api/README.md`; `DESIGN.md` per R-0018 §11.2 amended for the approved look (if `DESIGN.md` is a governance file under `AGENTS.md`'s list it is not; edit it). Screenshots of the result in this task's folder: Pages desktop and phone, light and dark, Normal and Arcade, the card menu, the phone menu.
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name. Do not modify `AGENTS.md`, `opencode.jsonc` or `.opencode/**`; if `AGENTS.md`'s code map or test table should mention the app, write the proposed text in the result.
- Out: Access and Account in React (B4), screenshots (B2), og:image (B3), the cut-over (B5), search, the Comments page, the public viewer, `infra/`.

## Threat model
- **A new way to take a page down and put it back.** A page on `speck.page`, or any other site, must not be able to trigger it with the founder's cookie: strict cookie, form token, exact Origin, JSON content type, no CORS. The token is given only to the same-origin shell's session route. Test each refusal.
- **Script on the app's origin for the first time.** The policy allows only our own built files; no inline script; the style nonce admits only `<style>`. Untrusted text (page titles, names) is drawn as text by React, never as markup; no `dangerouslySetInnerHTML`. Dependencies are pinned and installed without scripts; list every runtime dependency and its licence in the result.
- **Publish keys:** no route added here returns, accepts or logs a key. **What the public viewer serves:** unchanged; `workers/view` is not touched.
- **Static Assets must not shadow or expose anything:** only the built app's files are served, under their own path; the Worker still answers every existing route first; `run_worker_first` or its equivalent is set so no existing address changes. Source maps are not served.
- Sign-in, the Allow screen, the join question, callbacks, error pages and the "shown once" key page stay server-rendered with today's script-less policy (D8, D9).

## Acceptance criteria
1. With a session: `/next/pages` shows the caller's pages as cards in the approved look; clicking a card opens the page in a new tab; Archive (confirmed) and Restore work from the menu and take effect on the public page exactly as today's take-down and put-back; tabs and counts are right; on a phone the hamburger menu works; Mode and Theme work as described (browser tests).
2. Zero CSP violations; the server-rendered pages' policy string is unchanged; the `/_api/` refusals each hold; no answer carries a key or another account's data (tests).
3. Every existing test passes with no assertion changed (amended 2026-12-15: no flag cases); old `/pages`, `/keys`, `/account` behave as before; with no session the new routes give the signed-out answer.
4. The FDN-027 lint runs in CI and fails on a planted `useEffect`, a planted effect hook imported by name from another package, and a planted `setTimeout` (show each failing, then remove the plants).
5. `npx tsc --noEmit -p .`, the app's own type check and build, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass. After merge: the deploy's smoke passes, and the founder, with the flag on, uses the screen on a laptop and a phone in light and dark.

## Budget / stopping condition
About 220 tool steps. Checkpoint with a commit if you are near a limit (AP-023). Stop and report, without working around it, if: Static Assets cannot be added without a new resource or any possible charge; a needed component cannot pass the FDN-027 lint; the policy needs `unsafe-inline` or another origin; the OpenMono licence cannot be read; or the deploy workflow change cannot be tested short of production.
Review rounds: 2
