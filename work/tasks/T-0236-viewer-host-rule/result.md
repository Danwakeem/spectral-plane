# T-0236 result

## What was built
The viewer can serve a connected domain. It is inert: **it serves nothing on a domain until a `domains` row is `live` and a route sends that host to `spectral-view`**. No capability writes either table (only tests do), and the build adds no route. So in production the only new behaviour is that a host that is not the viewer's own gets `404`, and only its own two hosts reach it today.

| File | What |
| --- | --- |
| `workers/api/migrations/0029_domains.sql` | New, add-only: `domains`, `page_names`. One row per owner that is not `removing`; one per hostname among rows past the DNS check (`held = 1`, or `issuing`/`live`) |
| `packages/core/src/site-names.ts` | New: `normalHost`, `isPageName`, the reserved names. One definition each |
| `packages/core/src/capabilities.ts`, `index.ts` | `viewSiteHost`, `viewSite`, `viewSitePage`, `viewSitePreview`, `viewSiteImage`, `viewSiteState`, `writeSiteState`. `viewState`/`writeState` now share their bodies with the site versions; same behaviour |
| `packages/core/src/store.ts` | `readLiveDomain`, `readNamedLink`, `listSitePages`; an optional `onSite` owner on the public reads and the guest write |
| `workers/api/src/store.ts` | The public-read rule is now one SQL fragment, `servable`, used by `readLinked`, `readLinkedPage`, `readLinkedScreenshot`, the name lookup and the list. A domain read adds the owner (`onSiteSql`) in the same statement, the guest write included. No second copy of the conditions |
| `workers/api/src/view.ts` | RPC: `findSite`, `siteHome`, `sitePage`, `sitePreview`, `siteImage`, `siteReadState`, `siteWriteState`. New methods, not new arguments: an API that does not know domains fails them rather than answering without a limit. The owner id is not sent to the viewer |
| `workers/view/src/host.ts` | New: `isOwnHost` (as T-0235): `ARTIFACT_ORIGIN`, `VIEW_ORIGIN`, `DEV_HOSTS`; `request.url` only; trailing dot dropped; port compared |
| `workers/view/src/index.ts` | The host rule first, before the SDK files; `siteRoute`; custom `robots.txt`; the `Site` header functions for domain answers |
| `workers/view/src/site-home.ts` | New: the home list's HTML (escaped, no script) |
| `workers/view/src/security-headers.ts` | `withSiteSecurityHeaders`, `withSitePageSecurityHeaders`: each source names `ARTIFACT_ORIGIN` and `https://<stored host>`. The two old functions give the same bytes as before. `header-constants.ts` is unchanged |
| `workers/view/wrangler.jsonc` | `VIEW_ORIGIN=https://spectral-view.spectral-plane.workers.dev` (the subdomain `infra/MANUAL.md` records). No route, binding or resource |
| `scripts/deploy-guard`, `.test.sh` | See below |
| READMEs | `workers/view` (hosts, connected domain, config, tests), `workers/api` (the reads). `infra/MANUAL.md` untouched (D4) |

Choices to check:
- A host with a port is not looked up: `404`, `speck.page:8443` included (before, the viewer ignored the host). This is T-0235's port rule.
- `viewSite` returns the owner and the list as the contract says; the viewer uses the cheaper `viewSiteHost` on every domain request.
- A name with several live links shows the oldest one. A publish makes one link.
- The house's pages have no `owner`, so no house page can be on a domain. D2/D3 should know this if the founder expects their key-published pages there.

## `deploy-guard`
`header-constants.ts` and `CSP`/`PAGE_CSP` are unchanged. In `check_page_policy`:
- The five expansion lines now read `sources("/…")`, and the `sources` line itself is pinned and must be defined once. Without a site origin it is `artifactOrigin + path`.
- Added: the two `Site` functions' `return` lines; `index.ts`'s import (four functions), the three lines of the `secured` choice, `namedPage`, the host rule's `if (!own && !site) response = notFound();`, and the one place `site` is set, from `found.hostname`.
- `deploy-guard.test.sh`: the expansion cases follow the new lines; three cases added (the `sources` line, origin from the request, host rule removed); `EXPECTED_CHECKS` 587 → 590.

## Changed existing assertions
| Test | Change | Reason |
| --- | --- | --- |
| `view.test.mjs`, bare-root redirect and "takes the CSP origin from configuration" | No longer send `Host: evil.example`; `X-Forwarded-Host` and `Origin` stay | Such a `Host` is now another host and gets `404`, as the contract requires. `sites.test.mjs` tests that |
| `view.test.mjs`, "both hosts" take-down | That instance names `speck.page` in the viewer's `DEV_HOSTS` | The local viewer's artifact origin is not `speck.page`. Assertions unchanged |
| `view.test.mjs`, the viewer's config | `vars` holds `VIEW_ORIGIN` | New var |
| `rollback.test.ts`, migration list | Adds `0029_domains.sql` | New migration |

Harness only: `workers.mjs` gives the viewer `VIEW_ORIGIN` and `DEV_HOSTS` (option `viewDevHosts`); `stack.mjs` gives its viewer `DEV_HOSTS`. `origin.test.mjs` gains a test of the deployed `VIEW_ORIGIN` and no `DEV_HOSTS`.

## How each threat is tested
`api` = `workers/api/test/sites.test.ts`; `view` = `workers/view/test/sites.test.mjs`.

| Threat | Test |
| --- | --- |
| Space A's page on B's domain | api: by name, link, preview, picture, state read and write, and the write's own statement. view: each route answers byte for byte as an unknown one |
| Not public | api: restricted, taken down, moved, renamed, unnamed, reserved name, suspended owner and space creator, restricted picture (still served by `viewImage`, not on a domain). view: restricted and suspended |
| Host confusion | api: `normalHost` table; look-alikes, case, dot, port; each non-live state; unique indexes. view: ten other hosts, every path, GET and POST; `X-Forwarded-Host` and `Forwarded` |
| Headers | view: exact header sets; upper-case address still names the stored host; `sandbox` on every answer; a cookie neither set nor logged. `deploy-guard` cases |
| speck.page unchanged | The existing view tests (changes above); view: own hosts give no names or list, one origin, preview tags, as before |
| Listing | api: only named public pages, pinned version's title, 100 newest. view: title escaped, no script |
| Rollback / inert | No writer, no route (above) |

`browser-test/sites.test.mjs`: from the home list to `/roadmap` in Chromium, with the look stylesheet, a picture and a state change, no CSP violation. The browser loads `https://pages.example.com`; Playwright intercepts each request and the real viewer answers it at that address, so no DNS or certificate is needed.

## Shown to fail without the change
Each was run with the change taken out, then restored:
- Viewer `index.ts` and `security-headers.ts` as before: `view` 20 of 24 fail; the browser test times out.
- SDK files before the host rule: 11 fail. Policy origin from the request: 1. Any port looked up: 1. No page policy for a short name: 3.
- Store: no owner in `onSiteSql`: 5 of 43 `api` fail; any domain state served: 4; no creator suspension: 1; list without `servable`: 1; no picture owner: 1. `normalHost` without the character refusal: 5.
- Removing `a.owner = n.owner` from the name lookup alone fails nothing: the read that follows limits the owner too, so it is a second guard.
- The 4 `view` cases that pass on the old viewer check what must not change.

## Commands and results
- `npm run check`: pass. `npm run lint:react`: pass. `scripts/deploy-guard`: ok. `bash scripts/deploy-guard.test.sh`: 590 passed.
- `npx vitest run --project workers`: 69 files, 1783 passed.
- `npx vitest run --project view`: 17 files, 471 passed.
- `npx vitest run --project smoke` (alone): 55 passed.
- `npx vitest run --config vitest.browser.config.ts sites state.test images sdk.test old-address isolation look.test log-guard no-key stack-stranger screenshots sizing restricted`: 13 files, 106 passed.

Added browser time is about 3 s.

## Not done, not verified
- The other browser test files were not run (CI runs them).
- Nothing was run against Cloudflare. Not verified: that a route with a custom hostname gives the Worker that name in `request.url`; that the deployed `workers.dev` host equals `VIEW_ORIGIN`.
- `http://` on a connected domain is served with a policy naming `https://`, so relative resources would be blocked. D3/D4 should settle redirecting to HTTPS.
- A viewer rolled forward over an older API would answer `500` on a domain (not on its own hosts).
- Out of scope, as the contract says: naming a page, connecting a domain, routes, the board template, `linkIdIn`, smoke.
