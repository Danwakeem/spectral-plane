---
task: T-0104
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 021c4984f50b3810df57f05d90d00029f89095f7
verdict: pass-with-notes
---

# Round 1 (at 021c498, the only round)

## Verdict

**pass-with-notes.** `docs/research/R-0018-app-in-react.md` meets all five acceptance criteria. The founder's nine decisions are recorded as decided and not reopened. Following the design opens none of the three boundaries. I checked the cost claims the $0 conclusion depends on against Cloudflare's current pages, and they hold. The one open question, which Workers plan the account is on, is put to the founder as a step of task B2. Nothing blocks. The notes below are suggestions for the build contracts.

## Checks

| Check | Result |
| --- | --- |
| `git diff --stat origin/main HEAD` (`origin/main` = `9ceaf8d`, one commit on top) | 10 files: `docs/research/R-0018-app-in-react.md` and `work/tasks/T-0104-app-react-design/` (`contract.md`, `result.md`, seven prototype sources). No `node_modules` or build output. |
| `scripts/work-check lint` | `work-check: 100 task(s) ok` |
| Prototype sources | No `useEffect`, `setTimeout` or `setInterval`. `csp-check.mjs` matches what §5.1 says was tried. |

## Acceptance criteria

1. **Met.** Every scope bullet has a section (the map in `result.md` is accurate): what exists §1, shape §3, serving and cost §4, security §5, server rendering §6, the card §7, og:image §8, Archive §9, navigation §10, look, `DESIGN.md` text and the chat view §11, tests and lint §12, migration §13, decisions §14. Code is cited by path and line at `106f715`. Outside facts carry addresses, and §15 gives the date read. Claims are tagged read, tried or inferred.
2. **Met.** §5.1 gives exact policies, one per kind of route. The React shell gets `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-…'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`. The server-rendered pages keep today's string unchanged. §5.5 maps each protection the script-less pages had to how it is kept. The cost is $0 for the app. For screenshots it is $0 on Free (Cloudflare refuses use past the limit) and on Paid (our cap keeps use under the included hours). The plan check is a founder step of B2 (§7.5, §13).
3. **Met.** §14 lists A1 to A9, each with options and a recommendation, and the reply line is at line 43. §13 orders B1 to B5, each with risk, acceptance and founder steps. B1 (a new adapter that calls take-down), B3 (what the viewer serves) and B4 (revoking keys) are marked `risk: boundary`. What is deleted at the end is listed in B5.
4. **Met.** §16 lists what could not be verified. The only things labelled decided are D1 to D9 (§2, and the `[decided]` tag in §9). Everything else is a recommendation or an A-decision.
5. **Met.** See Checks.

## The founder's nine decisions (all recorded correctly)

| | Recorded as | Where it is carried through |
| --- | --- | --- |
| D1 | Take-down's behaviour, capability, HTTP route and MCP tool unchanged; only the word becomes Archive | §2, §5.6, §9 (`[decided]`), A8 covers only the wording |
| D2 | Screenshot only if free | §7.5: conditional on the plan check, a founder step of B2 |
| D3 | Never override the agent's own tag | §8.2: any `og:image`/`twitter:image` meta, even empty or doubled, means we add nothing |
| D4 | og:image is the preview screenshot | §8 |
| D5 | Added at serve time; the stored html is never rewritten | §8.3: `prepend` at serve time; `preview_slot` decided at publish |
| D6 | A taken-down page serves nothing, the screenshot and tags included | §8.5: `resolvePreview` follows the same rule as `resolve`; B3's acceptance tests take-down, put-back and the founder's take-down |
| D7 | One render cropped for both sizes | §7.3: one render at 1200×630, cropped by CSS `object-fit` |
| D8 | Sign-in and Allow stay server-rendered | §6, under today's policy |
| D9 | The join question stays server-rendered | §6; the callbacks and error pages follow it, stated as following, not as a separate decision |

None of these is reopened. §2's "Your words" column puts the decisions in quotation marks, but this task's records do not hold the founder's messages, so I could not check that the quotes are verbatim. The meaning of each matches the decisions as given to me (see S1).

## Security boundaries

- **Publish keys: held.**
  - `/_api/` is session-only and on the app host only. A request that carries `Authorization` is refused.
  - A5 a keeps making a key as today's server-rendered page that shows the key once, so no key ever appears in JSON or in script memory.
  - "Session only" stays decided in the core by `principal.via`.
  - `/v1` and `/mcp` are unchanged.
- **CSRF on the JSON routes: sound.** Each route checks:
  - the `SameSite=Strict` `__Host-` cookie;
  - the form token, checked in the core;
  - `Origin` exactly `APP_ORIGIN` (as `formOf`, `app.ts:387-392`, which I read);
  - `Content-Type: application/json` exactly, which forces a preflight that never succeeds, because no CORS headers are ever sent;
  - a size bound, and `Sec-Fetch-Site` when present.

  A page on `speck.page` (same site, so the cookie is sent) is still stopped, by Origin and by the viewer's `connect-src {state}`. The token comes from `GET /_api/session`, which another origin cannot read without CORS.
- **Policies: no weakening.**
  - The server-rendered pages keep today's string. It matches `app.ts:76` exactly.
  - The shell adds `script-src 'self'` with no inline script and no eval, and a style nonce. The nonce admits only `<style>` elements, not `style=` attributes and not script. The prototype supports both claims.
  - `script-src 'self'` is safe because every answer on the app host carries `nosniff`, and Vite's module scripts require a JavaScript MIME type.
- **Take-down: held.** The new routes call `takeDownMyPage`/`putBackMyPage`, which call the same `takeDownArtifact`/`putBackArtifact` (`capabilities.ts:722`, `746`, `2481`, `2488`, read). `/a/<linkId>/preview.jpg` follows `resolve`'s rule. Nothing is deleted on take-down, and put-back restores the page and its picture.
  - The owner still sees an archived page's screenshot in the app. This matches today, because an owner can still read a taken-down page (`capabilities.ts:1124`).
- **What the public viewer serves: changed only as D4 and D5 decide, in its own boundary task (B3).**
  - The inserted text is fixed. Its only variable parts are the link id, already matched by `resolve`, and an integer version.
  - Page content decides only whether the tag is added (at publish, by the same `HTMLRewriter` pass as `share-metadata.ts`). It never decides what the tag says.
  - The worst a hostile page can do is make our tag land somewhere crawlers ignore, or make the publish parse and a crawler disagree. Neither touches a boundary.
  - The response already declares `charset=utf-8` in its header, so shifting the page's own `<meta charset>` changes nothing.
- **Rendering a hostile page in a headless browser: no path to anything private.**
  - The browser loads the public `https://speck.page/a/<linkId>` under the viewer's own policy (`header-constants.ts:11-27`, read). It gets no cookies, headers or credentials, and it runs on Cloudflare, not in our Worker.
  - The Worker passes only a URL built from the link id and receives image bytes.
  - The page can see nothing a visitor could not. Notes S4 and S5 are about accuracy, not boundaries.

## Cost claims (AP-025, $15)

**Verified today (2026-12-15) against Cloudflare's pages:**

- **Static Assets** (developers.cloudflare.com/workers/static-assets/billing-and-limitations/, dateModified 2026-11-12):
  - "Requests to static assets are free and unlimited."
  - "There is no additional cost for storing Assets."
  - With `run_worker_first`, requests invoke the Worker. On Free, past the limit they get `429` instead of the asset.

  This matches §4.3.
- **Browser Run pricing** (developers.cloudflare.com/browser-rendering/pricing/, dateModified 2026-11-20):
  - Free: 10 minutes a day.
  - Paid: 10 hours a month, then $0.09 an hour.
  - Concurrent browsers $2.00 each past 10, for Browser Sessions only.
  - Rounding at 1,800 seconds.
  - A `waitForTimeout` failure is not charged.
  - `X-Browser-Ms-Used` is returned on all Quick Actions responses.

  This matches §7.5.
- **Browser Run limits** (developers.cloudflare.com/browser-rendering/limits/, dateModified 2026-12-10, a page the study cites without a date):
  - Free: 10 minutes a day, 3 concurrent browsers, Quick Actions one every 10 seconds.
  - Past the limit: `429` "Browser time limit exceeded for today" until the next UTC day.

  This matches §7.5.
- **The binding** (changelog 2026-05-28; browser-run/get-started): `env.BROWSER.quickAction("screenshot", {url})` with a `browser` binding and a compatibility date of `2026-03-24` or later, and no API token. Ours is `2026-11-01` (`workers/api/wrangler.jsonc:5`).
- **Screenshot options** (browser-run/quick-actions/screenshot-endpoint/): `gotoOptions`, `viewport`, `cookies`, `setExtraHTTPHeaders` and `authenticate` exist. The page's prose says 4,500 ms and its example uses 45,000 ms, as the study says.

**Not verified (as the study says too):**

- which Workers plan the account is on;
- that a Free account is never billed (the pages state the `429` and give no Free overage rate, but do not say "never billed");
- whether the binding needs a dashboard step or a deploy-token permission;
- real time and size per shot.

**Paths to a charge, all with the founder:**

- On Workers Paid, a broken cap could bill $0.09 an hour past 10 hours. The study makes the plan check a founder step before B2 merges, and requires B2's tests to show the cap holds.
- Merges are agent-run (`merge_policy=agent`, no owner paths), so the founder step must hold the merge, or a flag must hold the feature (see S2).

## FDN-027

- The design loads data through React Router loaders and actions, and changes data through actions with revalidation. No component fetches.
- The scroll lock gets a nonce from `get-nonce`, read once before the first render.
- Catch-up runs in the existing daily cron, and the shot after publish runs in `waitUntil`.
- No effect or timer is needed in our code.
- B1, the first React change, adds the ESLint step to `work-check.yml`, with the rule set in §12.1 and `--no-inline-config`. Tests are excluded, as AGENTS.md allows.

## Claims checked against the code (all true, or off by a line)

- **Policy and headers.** `SECURITY_HEADERS`, `app.ts:75-80`, exactly the quoted string. `SAME_ORIGIN_POSTS`, line 91. `esc`, line 73. The "same site is not" comment in `signOutRequest`, line 558. `handleApp` at 755.
- **App code.**
  - `formOf` is at 387 (cited 386-392). It checks exact Origin, a form content type and 2,048 bytes.
  - `pageRow` at 203. `changePage` at 394.
- **Capabilities.**
  - `readSession` 1886 and `readFormSession` 1903.
  - `takeDownArtifact` 722, `putBackArtifact` 746, `listMyPages` 2449, `takeDownMyPage` 2481, `putBackMyPage` 2488.
  - `MAX_HTML_BYTES` at line 12.
  - `openUrl` is built only from a `LINK_ID`-checked link (2471).
  - `export { addImage as addPreviewImage }` at 1467.
- **Viewer.**
  - Viewer policy: `workers/view/src/header-constants.ts`.
  - `robots.txt`: `Allow: /a/`, which covers `/a/<linkId>/preview.jpg`.
  - `/i/` accepts only `image/png` and `image/jpeg`.
  - `resolve` returns the bytes (`workers/api/src/view.ts:15`), so B3 changes its return shape, as the study says.
- **Share metadata.** `share-metadata.ts:1-6` says "The platform injects nothing into artifacts", and that `HTMLRewriter` skips comments and raw text.
- **Deploy tooling.**
  - `deploy-guard`: `STEPS` at line 25, `check_wrangler_config` 295, `check_assets_setting` 564 (cited 563), `check_view_assets` 578.
  - The smoke's `app_headers_are` at 1532.
  - `npm ci --ignore-scripts` is in both workflows.
  - The cron is `17 3 * * *`.
- **Tool words.** `mcp.ts:175-185` tells agents to write their own `og:image` and says "1200×630 previews well".
- **Small inaccuracy.** §4.5 says the new `build` step goes "after `install` and before `record`". `deploy.yml` has a `checks` step between them (`STEPS='… install checks record …'`). B1 should name the exact place.

## Suggestions (do not block)

- **S1. §2 quotes.** If the "Your words" column paraphrases the founder's decisions rather than quoting them, say so, or record the verbatim words in the executive log. A paraphrase in quotation marks reads as a record.
- **S2. Screenshots behind a fail-closed flag, as for Images.** `infra/MANUAL.md` keeps `spectral-image-shrink` off until the founder's plan check is done. B2 relies only on "the founder confirms before B2 merges", and agents merge. A flag such as `spectral-screenshots`, off by default, would let B2 merge before the check without any call to Browser Run.
- **S3. The catch-up and the Free rate limit.**
  - The limits table says Quick Actions are "one request every 10 seconds" on Free, but the nightly catch-up (§7.5) shoots several pages in one run. It cannot wait between calls without a timer (FDN-027).
  - B2 should state what happens: for example, stop the run on the first `429`, or take at most a few shots a run. It should also state that a non-live page, and a result that is not a JPEG, are never stored. Otherwise a page taken down before its shot could store a picture of the "Not found" text, which would then show after put-back.
- **S4. Top-level navigation by the rendered page.**
  - The viewer's policy stops requests, not navigation. A page with script can set `location` (or use a meta refresh) and send the headless browser to another site before the shot. That picture then becomes our `og:image`.
  - It reaches nothing private: no credentials, and the browser runs on Cloudflare. But §7.5's "no request to any other site" overstates the protection.
  - The screenshot page names no option to block other hosts. B2's threat model should name navigation and say why it is accepted, or how it is limited.
- **S5. "Screenshots never write" (§7.5)** is true of our call, but a page whose script writes `/s/` state on load will write once when it is shot, as it would for any visitor. Reword.
- **S6. The ESLint rule set.**
  - It catches `useEffect` imported from `react` and member access to it. It does not catch an effect hook imported by name from another package, such as `@radix-ui/react-use-layout-effect`, or `useInterval`-style hooks.
  - An `ImportSpecifier[imported.name=/^use(Layout|Insertion)?Effect$/]` selector would close the first gap.
  - Also pin the ESLint major. The flat-config lookup from the repository root differs between ESLint 9 and 10; either way it fails closed, not open.
- **S7. B1 is large.** It covers the workspace, the toolchain, `deploy.yml`, `deploy-guard`, the asset setting, the shell and its policy, four `/_api/` routes, the card, the menu, the Sheet, the lint, the flag, the smoke, the README and `DESIGN.md`. Consider splitting out the build and guard plumbing (tooling only, no product change) so that the boundary review of the adapter and policy stays small.
- **S8. B2's risk.** B2 adds a new product binding with a possible charge, fetches untrusted public pages from the API Worker, and adds an owner-only picture route. `risk: boundary` with a threat model (S3, S4) would fit better than `standard`.
- **S9. Prototype details.**
  - `csp-check.mjs`'s policy adds `font-src 'self'; manifest-src 'self'`, which §5.1 omits. It is harmless, but align them so B1's test checks the policy that ships.
  - The prototype imports `get-nonce` without listing it. B1 should pin it directly.
- **S10.** §15 gives no modified date for `/browser-rendering/limits/` (it is 2026-12-10).
