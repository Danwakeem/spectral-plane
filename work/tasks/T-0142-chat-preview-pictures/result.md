# T-0142 result

## Cause (checked first)
Confirmed. With the new browser test written first and the old `compose` in place, a host that allows the viewer's origin for images but refuses the frame's `<base>` (its policy has `resourceDomains` and no `baseUriDomains`) left `<img src="/i/<id>">` unloaded (`img.decode()` failed with "The source image cannot be decoded"); the same page drew its picture when the host allowed the base. The frame's `<base>` is refused, so `/i/…` resolved against the chat app's own address.

## What changed
- `workers/api/src/page-comments-lib.js`: new `ownPictures(html, base)`, called by `compose` on the page's html (after our `<base>`, policy, bridge script and look styles, before nothing else changes). It writes `/i/<imageId>` out as `<viewer origin>/i/<imageId>` in `img src`, `img srcset` and `source srcset` (a `srcset` is handled per candidate, descriptors `1x`/`100w` kept). `compose` is the one function both callers use (the chat view and `app-react.ts`'s `composed`), so both behave the same.
- `workers/view/browser-test/chat-preview.test.mjs`: `draw` gets `blockBase` (a host that refuses `<base>` but keeps the viewer's `resourceDomains`); new tests in both host shapes (proxy, direct).
- `workers/api/README.md`: the preview section (T-0096 paragraph) describes the change and what is not covered.

## Why it is safe
- Anchors: only attribute values inside start tags are replaced. No text, element, tag name, or element order changes, so paths (id plus `tag[n]` steps) and text-based anchors computed from the stored html are the same. The stored html is not touched; only the composed frame document differs, and the in-frame code (`pathOf` etc.) never reads `src`. The test asserts the composed document equals the page's html once the viewer origin is turned back into the path.
- Closed shape: a value is rewritten only if it fully matches `^/i/[0-9a-hjkmnp-tv-z]{26}$` (the id alphabet and length `newLinkId` makes and `viewImage` accepts) in `img src`, or each `srcset` candidate matches `/i/<id>` with an optional `1x`/`100w` descriptor. The target is the `base` the server put in, itself checked against `^https?://host/$` with no quote, `<`, `>`, `&` or space, so nothing can break out of the attribute. Nothing the page writes picks the origin. Other shapes (`/i/` + other id, longer id, trailing slash, query, `/a/…`, `//evil.example/…`) are left exactly as written (test).
- The scan skips comments, doctypes/bogus comments and the text of `script`, `style`, `textarea`, `title`, `noscript`, `xmp`, `iframe`, `noembed`, `noframes`, `plaintext`, so page text is never edited (test: a comment, a script string and a textarea holding the same markup stay byte for byte).
- Threat model: the rewritten address is one the frame's policy already limited pictures to (`<viewer>/i/`); a page could already write that address in full. The policy, the sandbox (`allow-scripts` only) and `_meta.ui.csp` are unchanged. No timers.

## Tests
- `npm run build:app` fails in this worktree (the React workspace's dependencies `@tailwindcss/vite`, `@vitejs/plugin-react` are not installed in the shared `node_modules`). To start the Workers I put a stub `workers/api/app-dist/.vite/manifest.json` (untracked, not committed). Consequences: the React-shell tests cannot be judged here.
- `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/chat-preview.test.mjs`: 42 passed (38 existing + 4 new: 2 in each of 2 shapes). Before the fix, the new "shows a picture" tests failed (2) and the "allowed base" tests passed.
- `npx vitest run --project workers`: 1318 passed, 3 failed. Two are `app-react.test.ts` (my stub manifest, environmental) and one is `images.test.ts` "101st picture" (5 s timeout under load; passes alone: `images.test.ts` + `chat-preview.test.ts` 96 passed).
- `comment-library`, `comments`, `save-comment` browser tests: 3 files, 58 passed, 3 skipped (skips are the files' own).
- `npm run check`: only errors in `workers/api/app/` from the missing React dependencies (none outside it).

## Not covered
- CSS `url(/i/…)` in `style` attributes or `<style>`, SVG `<image href>`, Open Graph tags (out of scope; a rewrite in CSS text would change page text/needs a CSS tokenizer).
- A chat app that blocks every request to the viewer still shows no pictures (its policy stops them).
- Values with spaces around the address (`src=" /i/<id>"`) are not rewritten.
- `npm run test:browser` in full, `npm run lint:react` and `npm run check` could not run clean here for the missing React dependencies; CI has them.

## After review (executive)
- The worktree had no installed dependencies when the worker ran, which is why the app would not build above. After `npm ci` (and with the stub `app-dist` removed): `npm run check` passes, `npm run lint:react` passes, and the React browser tests pass (64 tests in 3 files). The three failures listed under Tests were this worktree's set-up, not the change.
- Taken from the review: the comment-opening literal in `ownPictures` is written `"<!" + "--"`, so the library's own text never holds a comment opening when it is inlined in a page.

## Founder proof (2026-12-16)
- The founder checked the chat preview: "The picture shows up in the Claude app preview now".
