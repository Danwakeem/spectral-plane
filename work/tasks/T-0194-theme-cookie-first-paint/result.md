# T-0194 result

## Files changed
- `workers/api/src/look.ts` (new): reads the cookie; `withLook` puts the look on `<html>` of any HTML answer.
- `workers/api/src/app.ts`: `handleApp` runs the answer through `withLook`; `app-style.ts`: skeleton and server-page sheet follow `data-mode`.
- `workers/api/app/src/lib/appearance.ts`: writes the cookie (on a choice, and once on first load); sets `data-mode` on `<html>`.
- Tests: `workers/api/test/app-react.test.ts` (new test), `comments-look.test.ts` (token lookup string follows the new selector), `workers/view/browser-test/app-react.test.mjs` (one assertion in the appearance test).
- `workers/api/README.md`: "The look cookie (T-0194)".

## The cookie
`spectral-look=<mode>.<theme>`, mode `system|light|dark`, theme `normal|arcade` (e.g. `dark.arcade`); `Path=/; SameSite=Lax; Secure; Max-Age=31536000`, host-only. Removed (Max-Age=0) when both are the defaults. Not HttpOnly: the app writes it from script, as the choice happens in the browser (no server route was added, so no session/`/_api/` code is touched). Not a secret, not a sign-in signal. Server accepts only an exact match of `^(system|light|dark)\.(normal|arcade)$`; a repeated cookie counts as none; nothing of the value is echoed (only fixed words are written).

## Criteria
1. dark: HTML carries `class="dark" data-mode="dark"`; skeleton CSS forces dark vars on `:root[data-mode="dark"]` (workers test; browser test fetches the document without script after choosing Dark).
2. Arcade: `data-theme="arcade"` is in the HTML; `app.css` (linked in the shell) keys on it (workers test).
3. system: `data-mode="system"`, no class; skeleton/server pages follow `prefers-color-scheme`; the app removes the cookie on System+Normal. Light on a dark device forces light (`data-mode="light"` disables the media rules).
4. Hostile values (markup, 5000 chars, case change, extra segments, double cookie): `<html lang="en">` unchanged, text absent (workers test, shell and `/`).
5. Session, sign-in, `/_api/` untouched; full workers project passes.
6. Workers test for 1-4; one browser assertion in the existing appearance test.
7. See commands.

## Server-rendered pages
Follow the **mode** (light/dark/device) via `data-mode`; they do not follow Arcade (would need a restyle); they carry `data-theme` only. Cache: all these answers are `no-store`; `Vary: Cookie` added when the cookie changed the HTML. CSP of the shell unchanged; no inline script.

## Commands
- `npm run lint:react`: clean. `npm run check`: clean.
- `npx vitest run --project workers`: 58 files, 1523 tests pass (after fixing `comments-look.test.ts`'s exact-string lookup of the dark block).
- `npm run build:app` after the last source change, then `vitest run --config vitest.browser.config.ts` for `app-react.test.mjs` and `stay-signed-in.test.mjs`: 2 files, 24 tests pass.

## Not done
- Arcade is not painted in the skeleton's own tokens (only the app's stylesheet keys on it); not run: the other browser files that touch arcade (unchanged by this task).

## Round 2

Fixes the review's blocker: the look cookie rewrote the commenting frame's answer, so a person's own page that began with `<html lang="en">` was painted dark in the commenting view while the viewer showed it light.

**What changed**
- `workers/api/src/look.ts`: `withLook` now returns the answer untouched when the request path starts with `/_frame/` (the frame, whatever its query), when the answer is not `text/html`, or when the body does not begin with the app's own exact start, `<!doctype html>\n<html lang="en">`. This is the start of both documents the app builds itself (the React shell and the server-rendered pages). The rewrite replaces that prefix only, so it can no longer touch anything later in a body. Nothing else in `handleApp` returns page content: previews and comments are JSON under `/_api/`.
- `workers/api/README.md`: the hop paragraph now says the hop page follows the device only, because it is answered before the look is applied and is the same bytes for everyone.
- Test: `workers/api/test/app-comment-view.test.ts`, one new test. A page that begins with `<html lang="en">` gets a frame answer that is byte-identical with and without the cookie (`dark.arcade`, `light.normal`, `system.normal`), with identical headers and no `Vary`. The branch has no `?still=1` copy of the frame, so only the frame address is tested; the path-prefix check would cover a copy as well.

**Tests**
- `npm run check` and `npm run lint:react`: pass.
- `npx vitest run --project workers`: 58 files, 1524 tests, all pass. This is one more test than round 1.
- `npm run build:app` ran after the last source change. Browser `app-react` and `app-comment-write-react`: 2 files, 23 tests, all pass.

**Not done** (suggestions left alone, as asked): the `__Host-` cookie name, and the Arcade tokens on the HTML skeleton.
