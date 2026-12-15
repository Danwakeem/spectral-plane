---
id: T-0113
title: The React screens become the app's main routes, /next goes away, and the app gets the planet favicon
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Build task B5 of `docs/research/R-0018-app-in-react.md` (§13 item 5; §6, §6.1). Founder, 2026-12-15, after using the screens: "Next routes looks great I think we should make those the main route and get rid of next." and "We should also add a favicon for the site that is the planet from our logo." After this task the founder opens `/pages`, `/access` and `/account` on `app.speck.page` and gets the React screens; `/next/…` is gone except as a redirect; the browser tab shows the planet.

Read first: `AGENTS.md`; R-0018 §1.1, §5 (all), §6, §6.1, §10, §12, §13 item 5; `DESIGN.md`; `workers/api/README.md`; the result and verification files of T-0107, T-0111 and T-0110; every browser and workerd test of the old `/pages`, `/keys`, `/account` screens, which define behaviour that must survive on the new ones.

## Scope
- **Routes.** `/pages`, `/access` and `/account` serve the React shell (with a session; without one, the signed-out answer as today). `/keys` (GET) redirects to `/access`; `/next/pages`, `/next/access`, `/next/account` (and any `/next/*`) redirect to the main address, keeping the query (`?q=`). Sign-in lands where it lands today, on the new screen. Every link in the app, the server-rendered pages, emails or tool words that named `/next/…`, `/keys` or the old screens points to the main addresses.
- **Kept server-rendered, with today's script-less policy string, byte for byte** (D8, D9): home and sign-in, callbacks, the join question, Allow and its answers, the shown-once key page (`POST /keys` and what it renders), `POST /account/add/<provider>`, `POST /auth/sign-out`, the picture route, Refused / Not found / Something went wrong.
- **Deleted** (R-0018 §13 item 5): the server-rendered Pages, Keys-and-agents and Account screens and the HTML-answering handlers the `/_api/` routes replaced, and what only they used (`app-style.ts`/`/app.css` only if no remaining server page needs it: the remaining server pages must still look right; follow §6.1's smaller step if moving them to a built `server.css` is too much for this task, and say which you chose). Delete tests only of deleted screens, and only after showing the same behaviour is covered on the new screens; list each deleted test with the test that now covers it. Do not delete a behaviour.
- **Favicon for the app:** the planet from `docs/brand/prism-orbit.svg` (the planet only, as in the top bar), as an SVG icon plus a `/favicon.ico` fallback, on the React shell and on every server-rendered app page, served from the app's own origin under the existing policy (`img-src 'self'` or what the server pages have; no directive gets looser). T-0112 adds the same planet on `speck.page`: do not touch `workers/view/`.
- **The smoke** (`scripts/smoke`, production as house key `e2e`, no session; a failure rolls the deploy back): steps follow the moved addresses, with passing and failing harness cases. `scripts/deploy-guard` and its test if they name the routes.
- Docs: `workers/api/README.md`, `DESIGN.md`. Proposed `AGENTS.md` text in the result only.
- No feature flag (FDN-063). No new binding or charge.
- Never change a file in another task's folder. Stage files by name. Do not modify `AGENTS.md`, `opencode.jsonc`, `.opencode/**`. Real `npm install` in this worktree. No `useEffect` family, no timers (FDN-027). Another task (T-0112) is changing `workers/view/`, `share-metadata.ts`, `view.ts` and the MCP tool words at the same time: keep out of those.
- Out: folders, comments in the browser, the link preview, `infra/`.

## Threat model
- **Publish keys (boundary).** The shown-once key page and `POST /keys` are untouched; no key reaches JSON or script after the cut-over either. Revoke stays under the `/_api/` rules.
- **Take-down (boundary).** Archive and Restore on the main route behave exactly as on `/next/pages`; the deleted HTML handlers leave no second, weaker way to change a page.
- **Redirects** are to fixed same-origin paths only; nothing from the request chooses the target except a known path and its query string.
- **Policies:** the React routes keep T-0107's policy and nonce; server-rendered pages keep theirs, byte for byte. Deleting a handler must not turn its address into something that answers differently for a signed-out visitor than an unknown route or the signed-out answer does today (say which each old address now gives).

## Acceptance criteria
1. With a session, `/pages`, `/access`, `/account` show the React screens and everything T-0107, T-0111 and T-0110 built works there (browser tests moved to the main addresses, assertions otherwise unchanged); `/next/*` and `/keys` redirect.
2. Sign-in, Allow, the join question, the shown-once key page and the error pages are unchanged in bytes of policy and in behaviour (tests).
3. The favicon shows on the React screens and the server pages; zero CSP violations (browser test).
4. Each deleted test is listed beside the test that covers the same behaviour now; no behaviour is lost.
5. `npx tsc --noEmit -p .`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard`, `bash scripts/deploy-guard.test.sh`, `scripts/work-check lint` pass. After merge: the smoke passes and the founder uses the app at the main addresses on a laptop and a phone.

## Budget / stopping condition
About 220 tool steps. Checkpoint with a commit if near a limit (AP-023). Stop and report if a behaviour of an old screen has no home on the new ones, if a server-rendered page's policy would have to change, or if the favicon needs a looser directive.
Review rounds: 2
