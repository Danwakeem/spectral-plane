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
