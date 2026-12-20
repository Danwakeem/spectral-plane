---
task: T-0194
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: d4613d1ffe2cb1147f26dc4f51b79e71644ab6fd
verdict: pass
---

# T-0194 independent review, round 2

Reviewed `d4613d1` (rebased onto `origin/main` `57f17ca`, which includes T-0185's still copy of the frame).

## What I ran
- `ls -la node_modules/@spectral`: `api`, `core` and `view` are symlinks into this worktree.
- `npm run check`: passes. `npm run lint:react`: passes, with 0 warnings.
- `npx vitest run --project workers`: 58 files, 1525 tests, all pass.
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts` on `app-react`, `app-comment-write-react` and `stay-signed-in`: 3 files, 37 tests, all pass on the first run.
- A real-browser probe in scratch (`$TMPDIR/spectral-plane/T-0194/probe2/p.mjs`, local stack with the GitHub stand-in, Chromium, **light** device). A person signed in and chose Dark and then Arcade in the Appearance menu, so the browser held `spectral-look=dark.arcade`. They published two private pages that link the house look: A begins `<!DOCTYPE html><html lang="en">`, and B begins with exactly the app's own prefix `<!doctype html>\n<html lang="en">`. For each page the probe opened the commenting view, pressed Comment, and clicked a part, which shows the still copy.

## The blocker, re-tested
- **The live frame, A and B:** the root has no class, no `data-mode` and no `data-theme`. The body is `oklch(1 0 0)` (light).
- **The still copy (`?v=1&still=1`), A and B:** it is the same, and light. In the screenshot the app around the frame is dark Arcade, and the page inside it is light.
- **The public viewer, the same page made public, on a light device:** it is identical, `oklch(1 0 0)`. The viewer's bytes are the same with and without the cookie, and it sends no `Vary`.
- **Raw answers:** the probe fetched `/_frame/pages/<id>?v=1` and `?v=1&still=1` with the frame's own `Sec-Fetch-*` headers and the session, with no look cookie and then with `dark.arcade`, `dark.normal` and `light.normal`. For A and B and both addresses, the bodies are byte-identical and the headers are identical (apart from `Date`). No `Vary` is added, and the CSP (`sandbox allow-scripts; …` for the live frame, `sandbox; … script-src 'none'` for the still copy) is unchanged.
- **Why it holds:** `withLook` returns early for any path under `/_frame/`. `frameRoute` answers only the exact `FRAME_ROUTE` pattern, and both parse the same `URL`, so no other spelling reaches the frame. B shows that the prefix check alone would not have protected the frame; the path check does.
- **Other routes that return a person's page content:** I found none that `withLook` reaches. The `text/html` answers on the app's host are `html()` (the app's own pages), the shell (`app-react.ts:147`), the frame and its still copy (skipped), and the hop page (answered before `withLook`). The page's HTML for the chat preview is JSON under `/_api/` (`app-react.ts:357`). `page-preview.html` and screenshots go through MCP and the API and never through `handleApp`. The OAuth metadata and token endpoints are handled before `handleApp`.

## Round 1's points after the rebase
- **First paint with script off, light device, `dark.arcade`:** `/pages`, `/account` and `/keys` have the root `class="dark" data-mode="dark" data-theme="arcade"` and the dark skeleton (`rgb(16, 15, 37)`). The 404 page and the signed-out `/` are dark (`rgb(10, 10, 10)`). All of them are `no-store`, with `Vary: Cookie`.
- **A hostile value** (`"><b>x`): the root stays `<!doctype html>\n<html lang="en">`, and the value is not echoed. The workers test still covers markup, a long value, case, extra segments and a duplicate cookie.
- **The rewrite is narrower than in round 1:** it changes only the anchored prefix, so it can touch nothing past the app's own root tag. Status and headers are copied, so the bodies of the key shown once, the Allow screen, redirects and error pages are as round 1 found them. Those pages are still `no-store`.
- **Sign-in, the session and `/_api/`:** untouched. Round 2's diff changes only `look.ts`, the README and one test, and the workers project passes.
- **The public viewer:** `workers/view` is not in the diff.

## Criteria
1 to 7 are met, as in round 1, and the out-of-scope frame is now left alone.

## README
The hop paragraph now says the hop page follows the device only, because it is answered before the look cookie is read. That is correct (round 1's suggestion 1).

## Blocking findings
None.

## Suggestions (not blocking)
1. Round 1's suggestions 2 and 3 still stand: a `__Host-` cookie name, and Arcade's border and radius on the HTML skeleton.
2. The new frame test covers only `?v=1`. The same check for `?v=1&still=1` would pin the still copy too. The path check already covers it, and I verified it above.

---

# Round 1 (history)

Round 1 reviewed `da7038e938a716fb729257529e70f76c4dabb2d7`, verdict: fail.

# T-0194 independent review

## What I ran
- `ls -la node_modules/@spectral`: `api`, `core` and `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0194/...`.
- `npm run check`: passes. `npm run lint:react`: passes, with 0 warnings.
- `npx vitest run --project workers`: 58 files, 1523 tests, all pass.
- `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts` on `app-react`, `stay-signed-in`, `access-account-react` and `folders-react`: 4 files, 55 tests, all pass.
- A real-browser probe in scratch (`$TMPDIR/spectral-plane/T-0194/probe/probe.mjs`). It started the local stack with the GitHub stand-in and Chromium. A person signed in and chose Dark and Arcade through the Appearance menu. Then new contexts on a **light** device, **with JavaScript disabled**, loaded each document, and the probe read computed styles and took screenshots. A second part published a page as that person and opened its commenting view. It also opened the same page, made public, on the viewer.

## Acceptance criteria
1. **Met.** With script disabled, `/pages` and `/account` with `dark.normal` start with `<html lang="en" class="dark" data-mode="dark" data-theme="normal">`. The body background is `rgb(16, 15, 37)` and `color-scheme` is dark, and the screenshot is the dark skeleton. Signed out, `/` with `dark.arcade` has the dark body `rgb(10, 10, 10)`. With no cookie, the same pages are light (`rgb(250, 247, 255)`).
2. **Met for colours, with a note.** With `dark.arcade`, the first frame is dark and carries `data-theme="arcade"`. Arcade's palette is the same as Normal's; it changes only radius, outlines, shadows, `--border` and the sky. The HTML skeleton keeps its own `.sk-shell` tokens, so in the instant before the app draws, its shapes have Normal's radius and border (see suggestion 3). The contract lets the server-rendered pages follow the mode only when Arcade would need a restyle, and the result says so. That matches the contract's wording, so no criterion fails here.
3. **Met.** With `system.normal`, the root has no class and the page follows the device: light on a light device; with no cookie on a dark device, dark `rgb(10,10,10)`. Light chosen on a dark device paints light (`rgb(250, 250, 250)`). The app deletes the cookie (`Max-Age=0`) when the choice is System and Normal.
4. **Met.** In the browser, `%22%3E%3Cb%3Ex` left the root as `<html lang="en">`, with no `Vary`. The workers test covers markup, 5000 characters, upper case, extra segments, a bare mode, a `;`-joined value and a repeated cookie. `VALUE` is an anchored closed list, and only fixed words are written, never the value.
5. **Met.** The diff touches no sign-in, session or `/_api/` code; in `app.ts` it changes only the `handleApp` line. The full workers project passes. Sign-in works in the probe, and the session cookie stays `__Host-session; HttpOnly; Secure; SameSite=Strict`.
6. **Met.** The workers test is in `app-react.test.ts`. There is one browser assertion in the existing appearance test and no new test file.
7. **Met.** See above. The README has "The look cookie (T-0194)".

## Attacks and results
- **Cookie attributes, as the browser stored them:** `spectral-look=dark.arcade`, `Secure`, `SameSite=Lax`, `Path=/`, host-only, not `HttpOnly` (the app writes it from script, as the README explains), expiring in 365 days. Nothing reads it but `withLook`; it decides nothing about access.
- **Hostile or ambiguous values:** none is echoed. `cookieOf` returns null for a repeated name, so a duplicate or tossed cookie can only turn the look off.
- **Rewriting responses:** only `text/html` answers are rewritten; JSON, CSS, assets, pictures and redirects (`text/plain`) pass through untouched. `new Response(body, response)` keeps the status and every header: I checked that two `Set-Cookie` headers survive the copy. `Content-Length` is dropped, which is correct after a rewrite. A HEAD or empty body becomes `""` with the same status. No app answer is a null-body status (204 or 304) with `text/html`. `.replace` changes only the first `<html lang="en">`, which comes before any data on the app's own pages, so the key shown once and the Allow screen keep their bodies. CSP, `no-store`, `Referrer-Policy` and the session cookie are unchanged. The shell's CSP is byte-identical (also asserted in the test), and no inline script was added.
- **Caching:** every affected answer was already `no-store`; `Vary: Cookie` only adds to that. The hop page is returned before `withLook`, so it stays the same bytes for everyone.
- **The public viewer (`speck.page`):** unchanged. `workers/view` is not in the diff. A viewer response fetched with `Cookie: spectral-look=dark.arcade` has no `data-mode` and no `Vary`, and the viewer renders the page light on a light device.
- **The page's frame: changed (blocker below).**
- **FDN-027:** no `useEffect` and no timers. The cookie is written at module load and in `setMode`/`setTheme`, so a choice made before this task, kept only in `localStorage`, gets its cookie on the next load. Choosing a mode and a theme still works and persists (the appearance browser test passes).

## Blocking findings
1. **`withLook` rewrites the owner's page inside the commenting frame, `/_frame/pages/<id>`, which the contract puts out of scope.** `frameRoute` answers `text/html` through `handleApp`, so `withLook` runs on it. `compose` writes the page's own HTML after its prefix. Most pages begin with `<html lang="en">`, so the first one gets `class="dark" data-mode=… data-theme=…`. The HTML parser merges a later `<html>` tag's attributes onto the root, so the page's root becomes `.dark`. The house look (`look.css`, `:root.dark`) treats that class as "pin dark".

   Reproduced in Chromium: the person chose Dark on a light device and published a page with the default look. In the commenting view, the frame's root is `class="dark" data-mode="dark" data-theme="arcade"` and the page is drawn dark. The same page on the viewer is light (`oklch(1 0 0)`). Before this change the frame followed the device, as the viewer does.

   So the owner no longer sees their page as readers see it, and the server alters a published document based on an app setting. The first match of that string anywhere in the page is rewritten, including text inside a `<script>` or a `<textarea>`. This is existing behaviour that breaks in real use, on a surface the contract excludes ("Out: … the page's frame").

   Fix: leave `/_frame/` answers alone. For example, skip `withLook` for that path, or rewrite only answers whose body begins with the app's own `<!doctype html>\n<html lang="en">`. Add one assertion to the workers test that a frame answer is byte-identical with and without the cookie.

## Suggestions (not blocking)
1. The README's hop paragraph now says the hop skeleton's colours come "from the mode in the look cookie". The hop page is returned before `withLook`, so it follows the device only, which is correct because it must be the same bytes for everyone. Correct the sentence.
2. A sibling host on the same site can toss a `spectral-look` cookie with `Domain=`. The worst effect is a duplicate, so the look is off; it is harmless. A `__Host-` name would close that gap if it ever matters.
3. For Arcade, the HTML skeleton could pick up `--border` (and radius) under `:root[data-theme="arcade"] .sk-shell`, so its shapes match the app's skeleton exactly. The colours already match.
4. `.replace` matches the first `<html lang="en">` anywhere in the body. Anchoring it to the start of the document would make the rewrite unable to touch anything but the app's own root tag. That would also fix the blocker.
