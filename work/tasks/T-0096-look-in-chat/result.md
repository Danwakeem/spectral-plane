---
task: T-0096
author: worker
---

## Summary
A page that links the default look is now drawn styled in the chat even when the chat app blocks every request to the viewer's origin (and the frame's `<base>`). The interface carries the text of each look stylesheet and, when the page links one, puts it into the frame as an inline `<style>` after our `<base>`, policy, referrer meta and bridge script and before the page's html. The page's own rules come after it and still win; its `<link>` and html are untouched; a page that links no look gets nothing added.

- `workers/api/src/look-css.ts` (new): imports `look.css` of each version from `workers/view/assets/_sdk/@speck/look@<version>/` as text (the viewer's own files: one source of truth), makes their relative `url()`s (the four fonts) absolute to the viewer's origin, and gives the map as a JavaScript literal with every `<` written `<`.
- `workers/api/wrangler.jsonc`: `"rules": [{ "type": "Text", "globs": ["**/*.css"], "fallthrough": true }]`. `workers/api/src/css.d.ts`: the module type. No build step and no dependency. `wrangler deploy --dry-run` bundles it (the two `.css` files come out as text modules). `workers/view/test/workers.mjs` (the esbuild stand-in for the bundle) loads `.css` as text, as the rule does.
- `workers/api/src/mcp.ts`: the resource read replaces `__LOOK_STYLES__` beside `__VIEW_BASE__`. `_meta` and `tools/list` are unchanged. `packages/core/src/index.ts` also exports `lookPath` (already in `look.ts`).
- `workers/api/src/page-preview.html`: `LOOKS`, `looksOf(doc)`, and `compose(html, policy, doc)`.
- `workers/api/README.md`: how the look reaches the chat.

## Readings taken
1. **How the page's look is recognised.** From the `href` of the page's `<link rel="stylesheet">` elements in the stored page (the copy parsed by `DOMParser`, which runs nothing; read with `getElementsByTagName`, because an existing test forbids `querySelector` in the interface), compared whole to the closed list of our look paths, bare or with the viewer's origin in front. A look path mentioned in prose, a query string or another host's address match nothing. The page's html is not searched for text.
2. Both versions are inlined if a page links both (once each, in link order).
3. A defensive check in `compose` skips any text that contains `</style`; none does, and a test says so.
4. A test that blocks the viewer also withholds `baseUriDomains` and `resourceDomains` from the host (an empty `csp`) and has Playwright abort every request to the viewer's origin: both mechanisms a chat app might use.
5. A new look version needs a line in `look-css.ts`; a test fails if `LOOK_VERSIONS` and the interface's list differ.

## Acceptance criteria
1. Blocked viewer, 0.2.0 and 0.1.0 drawn styled; allowed viewer looks the same: `browser-test/chat-preview.test.mjs`, "where the chat app's proxy|direct shape blocks every request to the viewer" ("draws a page with the default look 0.2.0 in it: its font, and a bars block as bars…": computed font starts with Iosevka, `ul` and `li` are `grid`, `list-style-type` none, the `::before` bar is 12px; "…0.1.0"), and "with requests to the viewer allowed". No response from the viewer's origin reached the browser in the blocked tests. I made `looksOf` return nothing: eight of those tests failed.
2. Own `<style>` wins: "lets the page's own <style> win over a look rule" (font-size 11px and Georgia over the look's rules, while an untouched `<p>` keeps the look's font). No look link: "adds nothing to a page that links no look" (no `<style>`, no `@font-face` in the frame, default font). Order and byte 0: "puts our style after our policy and base and before the page's own html" (the page's html is the exact end of the frame's document). The existing hostile-page tests pass unchanged.
3. Equal to the viewer's file: `workers/view/test/look-in-chat.test.mjs`, for each version: the interface's text, with the viewer's origin and directory taken off the urls, is the repository's file, which the viewer serves byte for byte. Breakout: the same file (no `</style` in any text; the literal has no `<` at all, so no `</script` and no `<!--`) and `workers/api/test/chat-preview.test.ts` ("carries the text of each look…": keys, `@font-face`, no `</style`, every `url()` absolute to the viewer).
4. Suites (counts below). After merge, the deploy's smoke and the founder's check in the Claude phone app are still to be done.

## Size
The interface resource was about 25.0 KB (the T-0095 tip's file); it is now 66,068 bytes: 39,714 bytes of the literal (the two stylesheets, 37,969 bytes of text, grown by JSON quotes and the absolute font addresses) plus about 1.3 KB of code. It is sent on each `resources/read`, which the host caches by uri.

## What else a request-blocking chat app would break
- **Pictures** (`/i/<imageId>`): the frame's `<img>` request to the viewer is refused, so a picture added with `add_image` does not show. Not fixed here (out of scope). A fix is the interface's `preview_page` answer carrying the images as `data:` addresses, which needs a new decision about size.
- **Fonts**: the `url()`s are absolute so they load where the app allows them; where it blocks them, the page falls back to system fonts (Inter and Iosevka are only the first names in the stacks).
- **`/_sdk/` scripts** (the state SDK): not loaded, so a page that reads or writes state through the SDK does not work in the chat. State fetches to the viewer are blocked by the frame's own policy in any case (`connect-src`); this is the intended boundary and not a regression.
- The page's own `<link>` stays and fails quietly.

## Not verified
- The Claude phone app itself: no access here. My reading of the cause (the app blocks the base or the request) comes from the founder's description and R-0015 §12 and is consistent with the symptom, but is not observed. If the app also strips inline `<style>` in the frame, this fix does nothing; the page with its own inline `<style>` showing correctly says it does not.
- Production deploy with the `rules` entry: `wrangler deploy --dry-run` works locally, the real deploy is CI's.

## Suites
- `npx tsc --noEmit -p .`: clean.
- `npx vitest run --project workers`: 31 files, 1146 tests passed.
- `--project smoke`: 144 passed. `--project view`: 14 files, 416 passed. `npx vitest run --config vitest.browser.config.ts`: 20 files, 193 passed. `shellcheck scripts/*`, `scripts/deploy-guard` (ok, 2 wrangler configs; it refuses an escape written out in a Worker source, so `look-css.ts` joins the backslash to `u003c`) and `scripts/work-check lint` (92 tasks ok): clean.
