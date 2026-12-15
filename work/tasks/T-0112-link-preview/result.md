# T-0112 result

A page with no preview picture of its own and a screenshot is now served with one fixed string of `og:image` tags right after its first `<head>` start tag, and the screenshot answers at `https://speck.page/a/<linkId>/preview.jpg`. `speck.page` also serves the planet favicon. Nothing was deployed, pushed or created; no test calls Browser Run.

## What was built

- **`versions.preview_slot`** (`workers/api/migrations/0019_preview_slot.sql`, add-only, nullable). `previewSlotOf` (`packages/core/src/preview-slot.ts`) decides it at publish, revise by `html`, and restore (decided again from the source's file), by one `HTMLRewriter` pass exactly as R-0018 §8.2: any `<meta>` anywhere whose `property` or `name`, trimmed and lower-cased (character references resolved, as share metadata does), is `og:image`, `og:image:url`, `og:image:secure_url`, `twitter:image` or `twitter:image:src` gives 0, whatever its content; no explicit `<head>` start tag or a failed parse gives 0; `twitter:card` is recorded separately (slot 1, else 2). **A page the pass would change in any other byte gets 0:** the decision runs the viewer's own transform on the page with a sample string and compares the bytes.
- **Versions saved before this task** keep `NULL`, served as 0 (as stored). A later revise or a restore decides the slot. There is no catch-up; the rule is stated in the API README.
- **The string** (`packages/core/src/preview-tags.ts`, imports nothing, exported to the viewer as `@spectral/core/preview-tags`): built from `ARTIFACT_ORIGIN`, a link id already matched, and a whole number; `previewTags` returns null unless each has its shape. `addPreviewTags` prepends it to the first `head` element.
- **Viewer** (`workers/view/src/index.ts`): adds the string only when slot is 1 or 2 and the served version has a screenshot; serves the stored bytes if the rewrite throws. `GET /a/<linkId>/preview.jpg`: `image/jpeg`, fixed header set, `?v=` ignored, unknown-link answer otherwise.
- **Take-down:** `readLinkedPage` and `readLinkedScreenshot` (`workers/api/src/store.ts`) use exactly the conditions of `readLinked` (link not revoked, owner not suspended). Capabilities `viewPage`, `viewPreview` in the core.
- **Favicon:** `/favicon.svg` and `/favicon.ico` (ICO of two PNGs, 32 and 64 pixels) in `workers/view/src/favicon.ts`, the planet only of `docs/brand/prism-orbit.svg`. Full fixed header set, with `Cache-Control: public, max-age=86400, no-transform` (`FAVICON_HEADERS` in `header-constants.ts`). Nothing is added to any page for it. No CSP directive changed.
- **Words updated:** FDN-028's comment in `share-metadata.ts`; both READMEs; the tool descriptions of `publish_artifact`, `revise_artifact`, `add_image`/`add_preview_image` ("if you write no `og:image` ... the page's screenshot is used once it has one": true for a page with no screenshot yet).
- **Smoke** (`scripts/smoke`): the no-screenshot path (`/a/<link>/preview.jpg` of the e2e page answers the unknown-link answer, byte for byte, with the header set), the take-down half (the same after the take-down), the two favicon files. 8 failing harness cases added.

## Deviations from the contract

1. **`resolve` is unchanged; the viewer calls new RPCs `resolvePage(linkId)` (bytes, version, slot, has-screenshot) and `resolvePreview(linkId)`.** The contract says `resolve` returns the slot. The API deploys first, so with a changed `resolve` the viewer in production would serve `[object Object]` for every page until the viewer deploys. `resolve` stays as the compatibility floor (README says so; the viewer no longer calls it). `workers/view/test/fixtures/api-entry.mjs` (the log-leak fixture) also overrides the two new methods, so the leak test still covers what the viewer calls.
2. **`preview_slot` is nullable with no default** (NULL served as 0) rather than `NOT NULL DEFAULT 0`: this keeps the `rollback.test.ts` rule "every later column is nullable and has no default".
3. `/a/<linkId>/preview.jpg` answers for a page whose slot is 0 too (it shows only what the link shows anyone). The contract's wording ("same rule as `resolve`") is met; this is stated in the READMEs.
4. A new core subpath export `@spectral/core/preview-tags` (package.json) so the viewer imports the string builder without the whole core.

## Existing tests changed (no assertion's meaning changed)

- `workers/api/test/rollback.test.ts`: the list of migrations gets `0019_preview_slot.sql`, and the expected columns of `versions` get `preview_slot` (nullable, no default), as T-0110 did for its columns.
- `workers/view/test/fixtures/api-entry.mjs`: a fixture, not a test: the two new RPCs are also run around the leak module.
- No assertion pinned the absence of a favicon (`robots.test.mjs` still lists `/favicon.ico` as not allowed to bots: unchanged, `robots.txt` is unchanged) or the old tool words.

## Commands (in the worktree)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npm run lint:react` | clean |
| `npm run build:app` | pass |
| `npx vitest run --project workers` | 40 files, 1185 tests pass (34 new in `preview-slot.test.ts`) |
| `npx vitest run --project view` | 15 files, 431 pass (24 new in `preview.test.mjs`) |
| `npx vitest run --project smoke` | 169 pass (8 new failing cases) |
| `npx vitest run --config vitest.browser.config.ts` | 28 files, 294 pass, 3 skipped (not mine) |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 560 pass, 0 fail (the first run failed 2: the favicon cache header was named in `index.ts`; it now lives in `header-constants.ts`) |
| `scripts/work-check lint` | ok (108 tasks) |

Mutations tried (each failed tests, then restored): `readLinkedScreenshot` without the revoked-link condition (2 take-down tests fail); the viewer adding the string without a screenshot (5 fail).

## Proof of the criteria

1. `workers/view/test/preview.test.mjs`: served bytes with the string removed equal the stored bytes (also in `preview-slot.test.ts` for BOM, CRLF, uppercase tags, attributes across lines, NUL, non-UTF-8 bytes, entities, an unclosed tag); an own tag (all five names, `property` and `name`, empty, doubled, in the body, other case), no `<head>`, a parser failure, no screenshot, a `NULL` slot: byte for byte as stored.
2. Same file: `preview.jpg` bytes, type and headers (`GET` and `HEAD`, `?v=` ignored); unknown, malformed, no-screenshot, wrong-suffix addresses are the page's unknown answer, byte for byte; owner take-down, founder take-down and suspension answer the page, the picture address and the page's `/i/` picture as an unknown link, and put-back or restore brings all back.
3. Same file ("the planet favicon"): both files, header set, cache header, HEAD, POST 405, nothing near the two paths answers, a page with its own `data:` icon is unchanged, `robots.txt`, `/_sdk/`, `/s/` still answer.

## Not verified

- **No real browser or crawler was used.** That Slack, iMessage, etc. show the screenshot rests on the tag and the address being right; the founder's paste test (criterion 5, after merge) is the check.
- **The favicon in a browser.** Headless Chromium does not fetch favicons, so no browser test of it exists. That a browser's own `/favicon.ico` request ignores the page's `img-src` is read, not tried. No directive was changed. If a browser did apply `img-src`, the only directive needed would be `img-src … <origin>/favicon.ico`, no looser for scripts, frames or connections.
- **A real screenshot of a real page** was not made (no Browser Run), so the first real link preview is the first time the whole chain (shot, stored, tag, crawler) runs.
- **Old pages** (`NULL` slot) get tags only after a revise. The founder's existing pages need one revise each to preview with a screenshot.
- `HTMLRewriter` behaviour on pages other than the ones tested is covered by the publish-time byte comparison, not by a list.

## Proposed AGENTS.md text (not applied)

Under "Code map", add a row: `packages/core/src/preview-tags.ts`, `preview-slot.ts` | The link preview's one fixed string (the only thing the platform adds to a page, FDN-061) and the publish-time decision of whether a version gets it. | and in the viewer row: "also serves `/a/<linkId>/preview.jpg`, `/favicon.svg` and `/favicon.ico`".
