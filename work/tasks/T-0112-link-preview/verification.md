---
task: T-0112
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: c3a55b38afa4921c2b60eeac8e53727394c93c25
verdict: pass-with-notes
---

# T-0112 verification

Round 1. HEAD c3a55b3 is one commit on origin/main (dd8e8f7). The risk is `boundary`, so I probed it adversarially. I read the contract before `result.md`. I also read R-0018 §8 (all of it), the whole diff (`git diff origin/main HEAD`), `deploy.yml` and `scripts/deploy-rollback`. I ran every suite myself in this worktree and wrote my own hostile pages. Nothing blocks. The notes below are suggestions.

## 1. Checks on this head (run by me)

| Command | Result |
| --- | --- |
| `npm run build:app` | built (only Vite's usual chunk-size warning) |
| `npx tsc --noEmit -p .` | exit 0 |
| `npm run lint:react` | clean |
| `npx vitest run --project workers` | 40 files, 1185 passed |
| `npx vitest run --project view` | 15 files, 431 passed |
| `npx vitest run --project smoke` | 1 file, 169 passed |
| `npm run test:browser` | 28 files, 294 passed, 3 skipped |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `scripts/work-check lint` | 109 tasks ok |
| `shellcheck scripts/*` | clean |

`node_modules` is a real directory, and `node_modules/@spectral/core` resolves to this worktree's `packages/core`.

**These suites run this worktree's code.** I made each change below, ran the tests, and restored the file with `cp` from a copy in `$TMPDIR/spectral-plane/T-0112-review/`. `git status` was clean after each one.
- `workers/view/src/index.ts`: added the tags without checking `hasScreenshot`, and removed the suspended-owner condition from `readLinkedScreenshot` (`workers/api/src/store.ts`). In `preview.test.mjs`, 6 tests failed, including "a suspended owner". After restoring the files, 24 of 24 passed.
- `index.ts`: gave `preview.jpg` a different not-found body. The smoke failed with "preview: a page with no screenshot: the answer differs from an unknown link's", and 143 harness tests failed.
- `packages/core/src/preview-slot.ts`: ignored the page's own tag. In `preview-slot.test.ts`, 11 tests failed. After restoring the file, 34 of 34 passed.

## 2. Acceptance criteria

1. **Pass.** Byte equality is asserted in `workers/view/test/preview.test.mjs` through both real Workers: own tag (all five names, empty, doubled, in the body), no `<head>`, parser failure, no screenshot, and a `NULL` slot. I also ran 28 hostile pages of my own (§4). In every case the served bytes, with the one string removed, equal the stored bytes.
2. **Pass.** The tests assert `preview.jpg`'s bytes, `image/jpeg`, and the full header set for GET and HEAD, with `?v=` ignored. After an owner take-down, a founder take-down and a suspension, the page, its `preview.jpg` and its `/i/` picture all answer exactly as an unknown link does (`toEqual`: status, headers and bytes). Put-back, and restoring the account, give back the same answers as before. The store queries use exactly the conditions of `readLinked`: `revoked_at IS NULL AND NOT suspended`, checked against `store.ts:1196`.
3. **Pass.** `/favicon.svg` and `/favicon.ico` serve the planet. Nearby paths answer 404. `/a/`, `/i/`, `/s/`, `/_sdk/` and `robots.txt` still answer. A page with its own `data:` icon is served unchanged.
4. **Pass.** The only existing assertion changed is in `workers/api/test/rollback.test.ts`: the new migration is added to the migration list and to the column list. It is the same kind of extension T-0110 made. The fixture `api-entry.mjs` wraps the two new RPCs so that the log-leak test still covers them.
5. **Pass**, for everything that can be checked before merge (§1). The post-merge smoke and the founder's paste test remain.

## 3. Boundaries

- **The fixed string.** `previewTags` takes only `ARTIFACT_ORIGIN` (checked against `^https://[a-z0-9.-]+$`), a link id matching `LINK_ID`, and a safe integer. The link id has already been matched by its hash in `resolvePage`. Nothing from the page reaches the string. `HTMLRewriter` inserts it only after a parsed start tag, never inside text or an attribute; §4 shows this for `<head>` inside a comment, script, CDATA, title, textarea, style, xmp, iframe, noscript, noembed and an attribute value.
- **Take-down.** Covered above. The smoke now also checks the take-down half against production (`scripts/smoke`, after the existing take-down step).
- **Header set.** `security-headers.ts` is unchanged, and no CSP directive changed. `preview.jpg` carries the page's set (`no-store, no-transform`, the CSP, no CORS, no cookie). Only the favicon replaces `Cache-Control`, with `public, max-age=86400, no-transform`. The contract allows "a sensible cache header", and `deploy-guard` passes.
- **Publish keys.** None are involved. Every new route and RPC is keyed by link id alone.
- **Someone else's screenshot.** `readLinkedScreenshot` reads the screenshot of the version served by the link's own artifact (pinned version, else current), so no link can reach another page's screenshot. The `e2e` key's pages have no screenshot, and their `preview.jpg` is the unknown answer (smoke).
- **Migration.** `0019_preview_slot.sql` is a single `ALTER TABLE versions ADD COLUMN preview_slot INTEGER`, nullable with no default. Older code never names the column, so it inserts NULL, which is served as slot 0.

## 4. Hostile pages (my own, through both real Workers)

I published each page with a non-`e2e` key, stored a screenshot, and fetched `/a/<link>`. The test file is `$TMPDIR/spectral-plane/T-0112-review/hostile.test.mjs`, run with `npx vitest run --config $TMPDIR/spectral-plane/T-0112-review/vitest.config.mjs`: 28 cases passed. In every case the served bytes, minus the one string, equal the stored bytes.

| Page | Slot | String placed after |
| --- | --- | --- |
| `<head>` in a comment, script, CDATA, `<title>`, `<textarea>`, `<style>`, `<xmp>`, `<iframe>`, `<noscript>`, `<noembed>`, or an attribute value, before the real one | 2 | the real `<head>` |
| `<HEAD data-x="a>b" lang='<head>'>` | 2 | that start tag |
| `<head/>` | 2 | `<head/>` |
| two `<head>` tags | 2 | the first |
| no `<head>` | 0 | none |
| og:image in the body, in `<template>`, in `<svg>`, written `og&#58;image`, unquoted | 0 | none |
| `content='"><meta property="og:image" …>'` (a tag inside an attribute value) | 2 | `<head>`: correctly not read as a tag |
| BOM and CRLF; `<meta charset="windows-1252">`; `<plaintext>` after the head | 2 | `<head>` |
| a 920 KB page with 40,000 `<!-- <head> -->` comments | 2 | the real `<head>` (no slowness seen) |
| `<svg><head></head></svg><head>` | 2 | the `<head>` inside the SVG (S2) |
| og:image inside `<noscript>` in `<head>` | **2** | `<head>` (S1) |

## 5. Deviations in `result.md`

1. **New RPCs `resolvePage` and `resolvePreview`, with `resolve` unchanged.** Sound, and safer than changing what `resolve` returns. The deploy sequence is migration, API, viewer, smoke. While the new API runs beside the old viewer, the old viewer calls `resolve`, which still exists. On failure, `deploy-rollback` rolls back the viewer first, then the API (`deploy.yml:105`), so both rolled-back states work. See S3 for the one remaining case.
2. **A nullable `preview_slot`.** Sound. It keeps the rule in `rollback.test.ts`, and NULL is served as 0 both in the store (`readLinkedPage`) and in the viewer.
3. **`preview.jpg` also answers for slot-0 pages.** Acceptable. It shows only what the link already shows anyone, is reachable only with the link id, and follows the same take-down rule. It is documented in both READMEs.
4. **The `@spectral/core/preview-tags` subpath.** Fine. The module imports nothing.

## 6. Blocking findings

None.

## 7. Suggestions (non-blocking)

- **S1. An og:image inside `<noscript>` in `<head>` is not counted as the page's own.** `HTMLRewriter` parses with scripting on, so it reads `<noscript>` content as text. A crawler without scripting reads that `<meta>` as a real tag. It then sees our og:image first and the page's after, so the page's choice can lose. To reproduce: publish `<head>…<noscript><meta property="og:image" content="x"></noscript></head>` and look up its row with `SELECT preview_slot FROM versions`: the slot is 2. No agent is known to write this; it does not open a boundary, since the added string is still fixed. A possible fix in `preview-slot.ts`: count an og:image-like name inside `<noscript>` as the page's own, for example with a cheap text check limited to `<noscript>`, or slot 0 whenever the head has a `<noscript>`.
- **S2. `<head>` inside `<svg>` or `<math>` before the real head gets the string.** The browser's parser breaks out of foreign content at `<head>` and `<meta>`, so the tags still end up as plain `<meta>` elements. This is harmless; noted only for completeness.
- **S3. Rollback floor.** If the viewer's rollback ever fails while the API's succeeds, or someone rolls back the API by hand without the viewer, the new viewer calls `resolvePage` on an API that lacks it, and every page answers 500. The API README states this floor. Consider having `deploy-rollback` stop before rolling back the API when the viewer's rollback fails.
- **S4. The favicon in a real browser has not been tried.** Headless Chromium does not fetch favicons. That a browser's default favicon request ignores the page's `img-src` is read, not tested; `result.md` says so. A one-off manual look after deploy would settle it.
- **S5. Old pages stay at slot NULL (served as 0) until they are revised.** This is stated in the API README. The founder's existing pages need one revise each to get a preview.

## 8. Not verified

- The end-to-end crawler path (Slack or iMessage showing the picture) and the production smoke: both come after merge.
- A real screenshot from Browser Run: no test calls it (no charges, AP-025). Screenshots in the tests were written directly to R2 and D1, as the existing tests do.
- That `HTMLRewriter` behaves the same in the deployed API and viewer runtimes as in local workerd. Only the local runtime was used.
