---
task: T-0269
author: worker
---

## Summary

The home of a connected domain is now a grid of cards drawn as the app's Pages screen. What it lists is unchanged: the domain owner's public, live pages with a short name.

- **Data.** `viewSite` gives each page `{name, title, date, hasPicture}`. No id of any kind reaches the viewer. `hasPicture` uses the rule the preview answers by (the current version's screenshot, or an earlier version's for 24 hours after a revise, T-0126).
- **Picture address:** `/i/<name>/preview.jpg`, not the contract's example `/<name>/preview.jpg`. The home's policy loads pictures only from `/i/` and `/_sdk/` (and `data:`, `blob:`), so both `/<name>/preview.jpg` and `/a/<linkId>/preview.jpg` would be blocked by the browser. Under `/i/` no header or policy line changes, and the home names no link id. It is a new RPC method, `siteNamedPreview`, over the existing `viewSitePreview`.
- **Cache headers:** the home and the picture carry `Cache-Control: no-store, no-transform`, as every viewer answer does, so a take-down removes both at the next request.
- **Look (founder's direction, received during the task: "basically look exactly like our main app page").** The app's values are written as plain CSS in the page. The app's three Latin font files are inline `data:` fonts (`workers/view/src/site-fonts.ts`), which the policy already allows. Measured in Chromium at 1280 and 390 wide, card position and width, picture box, radius, border, shadow, fonts, colours and page margins equal the app's.
- **Name dialog:** one added line, "A page appears on the domain's home once it is public and has a short name."

Differences from the app's screen, on purpose: no navigation, subtitle, search, tabs, folders, menus, tick boxes, version or visibility marks, comment counts or short addresses; titles clamp at two lines (the contract) where the app cuts at one, so cards are a little different in height; dates are computed on the server and shown in UTC.

## Acceptance criteria

1. Three listed pages, one with a screenshot: `workers/view/test/sites.test.mjs`, "shows a card for each listed page"; in Chromium under the real policy, `workers/view/browser-test/sites.test.mjs`.
2. Unlisted, restricted, archived or taken down, and other owners' pages: same file, "says nothing of a page that is not listed" and "drops the card and its picture at the next request". The capability: `workers/api/test/sites.test.ts`, "what the home's cards are given".
3. `header-constants.ts` and `security-headers.ts` are untouched; the header assertions pass unchanged and `scripts/deploy-guard` passes.
4. `shots/` (untracked): `home-{phone,wide}-{light,dark}.png`, and `app-*.png`, the app's Pages screen with the same made-up pages at the same widths.
5. Run in a scratch clone of the worktree with `npm ci` (the shared `node_modules` is stale), all exit 0: `npm run check`; `--project view` 521, `--project workers` 2044, `--project smoke` 55 tests; `npm run lint:react`; `scripts/deploy-guard`; the browser files `sites`, `short-names-react`, `domain-react` (4 tests).

Existing assertions changed, both in `workers/view/test/sites.test.mjs`, "lists the owner's named public pages": the `<li>` list markup is now read as cards; and the "no `Hidden`, `<b>` or `<script>`" search now leaves out the `<style>` element and `aria-hidden`, which say "hidden". The empty text is now "No pages here yet." (it was "No pages yet.", with no assertion on it).

## How to verify

```bash
npm ci && npm run build:app && npm run check
npx vitest run --project view && npx vitest run --project workers && npx vitest run --project smoke
npx vitest run --config vitest.browser.config.ts workers/view/browser-test/sites.test.mjs
```

## Limitations and follow-ups

- The look is copied by hand: a later change to the app's style does not reach the home by itself.
- The inline fonts add about 118 KB to each home answer, which is never cached. Without them the titles fall back to the system's monospace font.
- A card for a page with no screenshot says "Preview not ready yet", as the app's does.
- A missing `/i/<name>/preview.jpg` is not counted by the guessing limit, the same as `/<name>`.
- `scripts/smoke` has no step for the home: production smoke has no connected domain.
- A browser may show its own broken-picture mark if a stored screenshot file were erased by hand; the placeholder stays behind it.

## Proposals

none
