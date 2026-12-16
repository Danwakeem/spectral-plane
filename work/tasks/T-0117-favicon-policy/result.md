# T-0117 result

## Reproduction (cause confirmed)

The executive's reading was right. Chromium here has two forms, and only one fetches favicons:

- Playwright's headless shell and Playwright-launched Chrome never request a favicon (as T-0112 found).
- Full Chrome 1243 (`/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`), started directly (no Playwright flags) in headed mode under Xvfb, does. The icon requests were counted at a recording proxy in front of the real viewer.

A small server that sends a page with different CSP headers, and logs what the browser asks for (scratch, not committed):

| Page header | Browser asked for `/favicon.ico`? |
| --- | --- |
| none | yes |
| `sandbox allow-scripts` only | yes |
| `default-src 'none'` | no |
| `img-src data:` | no |
| the viewer's real policy (before) | no, with or without a `<link rel="icon" href="/favicon.ico">` |
| the viewer's real policy plus `img-src ... <origin>/favicon.ico <origin>/favicon.svg` | yes |

So the refusing directive is `img-src` (`default-src 'none'` alone does too, as the fallback): a browser applies the page's `img-src` to its own request for the tab icon. With the real viewer (local workerd, both Workers) behind the proxy, before the change the browser made only `GET /a/<id>`; after it made `GET /a/<id>` and `GET /favicon.ico`. Chrome asks only for `/favicon.ico` on its own; `/favicon.svg` is reached only through a `<link>`, so it is in the policy because the contract asks for both.

## The policy, exactly

Before (every answer, `<O>` = `https://speck.page`):

`sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' <O>/_sdk/; style-src 'unsafe-inline' <O>/_sdk/; img-src data: blob: <O>/_sdk/ <O>/i/; font-src data: <O>/_sdk/; media-src data: blob:; connect-src <O>/s/; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'`

After, a live page only (`200` at `/a/<linkId>`, `GET` or `HEAD`): the same, with `img-src data: blob: <O>/_sdk/ <O>/i/ <O>/favicon.ico <O>/favicon.svg`. Every other answer (404 for an unknown or taken-down link, `preview.jpg`, `/i/`, `/s/`, favicons, `robots.txt`, 405, 500, SDK files) is byte for byte as before; no page byte changes; no other header changes.

## What changed

- `workers/view/src/header-constants.ts`: two placeholders and `PAGE_CSP` (the policy with the two addresses after `{images}`).
- `workers/view/src/security-headers.ts`: `withSecurityHeaders` unchanged in behaviour and signature; new `withPageSecurityHeaders`, sharing one function.
- `workers/view/src/index.ts`: picks the page's variant for a `200` at `/a/<id>`.
- Tests: `test/security-headers.test.mjs` (exact string; page and plain differ only in the CSP), `test/view.test.mjs`, `test/origin.test.mjs`, `test/images.test.mjs`, `test/preview.test.mjs` (pages carry the new string, images, previews, favicons and 404s the old one), new `browser-test/favicon-policy.test.mjs`.
- `scripts/smoke`: a written-out page set (`page_security_headers`) for every live page answer, the old set for everything else; the readiness gate now waits for the page policy (the previous viewer is the one with the old policy). `workers/api/smoke-test/smoke.test.mjs`: gate cases changed to the policy, new failing cases (a page that names the planet's directory, a favicon whose policy names the planet), and the old "page without `/i/`" case adjusted.
- `workers/view/README.md`: the header set and the favicon section.

## What it lets a hostile page do

It can load `/favicon.ico` and `/favicon.svg` as images. Those are the same fixed public bytes for everyone and hold nothing of anyone's, so nothing is revealed. In CSP matching a source path without a trailing slash matches that exact path, and the query is ignored, so `/favicon.ico?x=1` also matches; the viewer ignores the query and answers the same planet. Not matched (tested in Chromium, all refused with `img-src` violations and no request reaching the viewer or another site): `/a/<id>`, `/a/<id>/preview.jpg`, `/s/<id>`, `/robots.txt`, `/favicon`, `/favicon.png`, `/Favicon.ico`, `/favicon.ico/`, `/favicon.ico/x.png`, `/favicon.svg/x`, `/x/favicon.ico`, another host, another origin's picture. The viewer never redirects these paths. The test fails on a wider source: with the source changed to `/favicon.ico/` (a prefix), all three browser cases and the unit case fail.

## Commands and counts

- `npm run check`: clean.
- `npx vitest run --project view`: 15 files, 432 tests passed.
- `npx vitest run --project smoke`: 172 tests; one full run under load (three suites running at once) had 6 failures that were all 30 s timeouts (5 unrelated app cases, 1 mine that waits on the gate); rerun alone: those and the changed cases pass (6 + 7 passed on the filtered runs). One case of mine that could never pass was removed (a plain-policy page is the gate test).
- `npm run test:browser`: 29 files, 297 passed, 3 skipped (the three skipped are not this task's).
- `bash scripts/deploy-guard.test.sh`: first run 552 passed, 8 failed because the guard allows only a one-line `import { ... } from "./x";` in the header module; I put the import on one line; rerun: 560 passed, 0 failed.
- `scripts/work-check lint`: 110 tasks ok. `npm run lint:react`: clean.

## Deviations

- The contract names a "FDN-028 comment on the header set". The FDN-028 text in the code is about `robots.txt` and the preview bots, not the header set; no comment of that name needed a change. The header set is described in `workers/view/README.md` (Security headers, the favicon, and the images paragraph) and in the comments of `header-constants.ts`, and all are updated.
- The readiness gate's old "plain `no-store`" stale answer is dropped; the stale answer is now the old policy.

## Not verified

- The deployed result on `speck.page` (Cloudflare serves it; the local run is workerd with the same code).
- Safari and Firefox (Firefox is known to apply `img-src` to favicons; Safari not looked at).
- The tab itself showing the planet was shown by the browser's request reaching the viewer, not by a screenshot of the tab strip (Xvfb has no tab strip in a screenshot I could read).
- The favicon cache: a browser may keep "no icon" for a site for a while, so the founder may need a private window.

## Founder step

After the deploy, open any published page in a private window and look at the tab: the planet should show. If it shows the generic icon, tell the executive and say which browser.

## Founder proof
2026-12-15, the founder after the deploy of #161: "The favicon shows up now".
