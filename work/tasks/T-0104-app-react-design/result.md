---
task: T-0104
author: architect
---

## Summary
`docs/research/R-0018-app-in-react.md` designs the management app as a small React app with shadcn/ui, and one screenshot per page that serves both the Pages card and the page's link preview. No product code. A throwaway prototype is in `prototype/` (sources only; no `node_modules`, no build output).

- **Recommendation:** Vite (a plain static build), React Router loaders and actions (no effects), Tailwind 4 and shadcn/ui with Radix, served as Static Assets from the existing `spectral-api` Worker under `/_app/`. New session-only JSON routes under `/_api/` with the same cookie, form-token and exact-Origin checks, calling the same capabilities. Sign-in, its callbacks and errors, the join question, Allow and the key shown once stay server-rendered under today's policy.
- **The founder's nine decisions of 2026-12-15 are recorded as decided (§2):** Archive is a word only (take-down unchanged); a screenshot if free; never override an agent's own tag; the screenshot is the `og:image`; added at serve time; a taken-down page serves nothing; one 1200×630 render cropped by CSS; sign-in, Allow and the join question stay server-rendered.
- **Security (§5):** the exact policies per route. The React shell's: `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-…'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`. The style nonce is needed because Radix's scroll lock adds a `<style>` element. A table shows how each thing the script-less pages protected stays protected, and how each of the three boundaries is kept.
- **Screenshots (§7.5):** Browser Run's Free plan gives 10 minutes a day and refuses more with `429`. We cap at 40 shots and 6 minutes a day, take one per published version after publish (catch-up in the existing nightly cron, no timers), store in the existing R2, and show the agent's own picture or a placeholder until then. The page is rendered from its public `speck.page` address, under the viewer's own policy, with no credentials and a 10-second deadline.
- **The og:image (§8):** decided at publish by a real `HTMLRewriter` parse (any `og:image`/`twitter:image` meta of the page's own, even empty or doubled, means we add nothing; no `<head>` or a failed parse also means nothing). Stored as `versions.preview_slot` and `screenshot_key`, which `resolve` already reads. The viewer prepends fixed tags after the first `<head>` and serves the screenshot at `speck.page/a/<linkId>/preview.jpg?v=<version>`, which answers only while `/a/<linkId>` does. Take-down: both answer "Not found"; put-back restores both.
- **Decisions A1–A9** with a reply line (§14). **Build tasks B1–B5** in order with risk, acceptance and founder steps (§13); what is deleted at the end is in B5.

## Acceptance criteria
1. **Every scope bullet is covered:** what exists §1; shape §3; served and cost §4; security §5; server rendering §6; the card and its picture §7; og:image §8; Archive §9; navigation §10; look, `DESIGN.md` text and the chat view §11; tests and the lint §12; migration §13; decisions §14. Code is cited by path and line at `106f715`; outside facts by address with the date read (§15). Claims are tagged read, tried or inferred.
2. **Security and cost:** §5.1 states the exact policies; §5.5 maps each protection of the script-less pages to how it stays. Cost is $0 for the app (static assets free and unlimited); for screenshots $0 on the Free plan by Cloudflare's refusal and on Paid by our cap, **conditional on a founder check of the Workers plan**, which is a founder step of task B2 (§7.5).
3. **Decisions and tasks:** A1–A9 numbered with options, a recommendation and the reply line; B1–B5 ordered with risk, acceptance and founder steps.
4. **What could not be verified:** §16. The founder's decisions are marked as decided; nothing else is presented as a decision.
5. **Lint:** `scripts/work-check lint` passes (below). Only `docs/research/R-0018-app-in-react.md` and this task's folder changed.

## Evidence (tried)
- **Prototype:** Vite 8.4.4, React 19.3.1, `radix-ui` 1.8.4, React Router 8.5.4, Tailwind 4.3.5. Build: JS 410,900 bytes (131,370 gzipped), CSS 11,310 bytes. 122 packages installed, 83 at run time.
- **Policy check in Chromium** (`prototype/csp-check.mjs`): with `style-src 'self'`, opening the Sheet and the menu gave two violations (Radix's scroll-lock `<style>`). With `get-nonce` reading a nonce from a meta tag and `'nonce-…'` in `style-src`: no violation. React's and Radix's style props set through the DOM raised none. A title `<img src=x onerror=…>` showed as text. The built bundle has no `eval(` or `new Function`.

## Not verified
- **The Workers plan of the account**, and that a Free account is never billed for Browser Run (the pages state a `429`, not "never billed").
- **Screenshot time and size**, the endpoint's real navigation limit, and whether `X-Browser-Ms-Used` comes back on the binding.
- **`HTMLRewriter` byte-exactness**, crawler behaviour (X's fallback, caching), TypeScript 7 with React and ESLint, Tailwind `@source` for the server templates, the CI install under `--ignore-scripts` with Node 26.

## Proposals
- **`DESIGN.md`** text is proposed in R-0018 §11.2, for task B1 to apply.
- **Suggestion, not blocking:** build the front end in a deploy job without the `production` environment, so build-time package code never runs beside the Cloudflare token (§3.3).
