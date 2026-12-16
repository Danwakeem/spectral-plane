# T-0125 result: the in-between pages show a skeleton of the app

## What was built
- **The skeleton** (`workers/api/src/skeleton.ts`, `SKELETON_CSS` in `workers/api/src/app-style.ts`). `waitingPage` (the page after sign-in, the hop, the `/authorize` hop) now shows the app's frame as grey shapes that pulse by CSS: the top bar at the app's height (3.5rem, 72rem column, same padding, the planet logo and "Spectral Plane" in place, shapes for the two nav links and the two icons on a wide screen, the hamburger layout under 48rem) and below it a content skeleton. Sizes are the app's own, in rem, from `top-bar.tsx` and `routes/pages.tsx`; colours are the app's soft theme, light and dark from `prefers-color-scheme`. No spinner, no spinning planet; the planet is only the logo. The pulse is still under `prefers-reduced-motion`.
- **Which content skeleton**, from the target's path alone and a fixed list (`skeletonKind`): `/` and `/pages` (query ignored) get the Pages screen (heading, subtitle, search, tabs, six cards, three on a phone, each with the preview block on top); any other target a neutral one (heading, subtitle, three blocks); `/authorize` the **Allow card** (narrow card, a title, two lines, two buttons, no app bar), because that hop leads to the server-rendered Allow screen, which has no bar and uses the neutral grey palette of `/app.css`, not the app's purple one. Nothing from the request is written into the page: a test puts markup in the query and gets the same bytes as without it.
- **Kept from T-0123**: no script, no timer, no outside resource, no heading text; the Continue link is in the HTML, focusable, shown after about three seconds by a CSS delay (now fixed at the bottom of the screen so it does not move the shapes); `aria-busy="true"` and a visually hidden "Loading"; the shapes are `aria-hidden`. Headers, cookies and refresh target are untouched (the tests that compare them with the home page and the literal policy still pass; the browser test checks the policy string).
- **Removed**: the planet spinner CSS (`.planet`, `planet-spin`, `planet-wobble`) and its markup. `planet.ts` stays, for the logo.
- **The other cause of the flicker** (see below), fixed in the React app and the shell: the shell carries the same skeleton markup and sheet in its root (`app-react.ts`, a `<style>` under the shell's own nonce; no policy change), and the app's loading state (`HydrateFallback`, `app/src/components/skeleton.tsx`) draws the same shapes in Tailwind until its first answers come. No effect hook, no timer.
- **Docs**: the hop bullet of `workers/api/README.md`.
- **Tests**: `workers/api/test/stay-signed-in.test.ts` (skeleton markup, fixed list, nothing of the request, `/access` gets the plain one, CSS stills the pulse, no planet), `allow.test.ts`, `app-react.test.ts` (the shell's one `<style>` carries the nonce and the skeleton is in the root), the smoke step in `scripts/smoke` and its failing cases in `workers/api/smoke-test/smoke.test.mjs`, and `workers/view/browser-test/stay-signed-in.test.mjs` (below).

## What caused the flicker (looked at in Chromium before building)
The page the app replaced was not the only jump. With the planet page held, then released, three things showed:
1. **The planet page and the app have different looks.** Neutral grey tokens and a centred planet against the app's purple palette, bar and grid: the whole screen changed. This is what the skeleton fixes.
2. **A blank frame in between.** The shell is HTML with an empty `<div id="root">`; until its 600 kB script runs and `/_api/session` and the page list come back, the screen was the app's background colour and nothing else (the router's loading state printed only a hidden word). So the skeleton showed, vanished, and then came back as data. Now the shell has the skeleton in its root from the first byte and the router's loading state draws the same shapes, so the skeleton stays until the real screen replaces it.
3. **A dark device painted light first.** The app puts a `dark` class on `<html>` from its script; before that its CSS is light only, so on a dark device the shell painted a light page and then switched. The skeleton in the shell follows `prefers-color-scheme` itself, so the shell is dark from its first paint.

## Evidence (Chromium against the real Workers, `stay-signed-in.test.mjs`)
For the page that waits (held, with its refresh tag taken out), the shell before its script has run (the script request held), the app's own loading state (the session request held) and the app, at 1280 px wide and 390 px phone, in light and in dark:
- **The top bar's box is identical in all four** (x, y, width, height, to a tenth of a pixel): wide 0, 0, 1280 x 56; phone 0, 0, 390 x 56.
- The search field, the first card and the heading have the same x, and the field and cards the same width, as in the app; field and first card the same y (the heading's shape is 28 px inside the app's 36 px line, within 4 px). The first nav shape starts within 1 px of the app's "Pages" link on a wide screen, whichever font the brand has (the brand text has a minimum width, 7.75rem, in the skeleton and in the app, so a late or missing Pixelify font cannot move the links).
- No heading, button, script or image in the page; "Loading" is visually hidden; the pulse is `sk-pulse` and `none` with reduced motion; the dark background is `rgb(16, 15, 37)`, the light one `rgb(250, 247, 255)`, the app's own.

Screenshots (scratch folder `/tmp/spectral-plane/T-0125/`, `$TMPDIR` is `/tmp` here), each as `waiting-` (the in-between page), `shell-`, `loading-` and `app-` (the real `/pages`) plus `{wide,phone}-{light,dark}.png`, for example:
- `/tmp/spectral-plane/T-0125/waiting-wide-light.png` and `app-wide-light.png`
- `/tmp/spectral-plane/T-0125/waiting-wide-dark.png` and `app-wide-dark.png`
- `/tmp/spectral-plane/T-0125/waiting-phone-light.png`, `waiting-phone-dark.png` and `app-phone-light.png`, `app-phone-dark.png`
I looked at them: the bar, the search, the tabs and the card grid line up with the app's; what differs is only what a skeleton leaves out (the text, the picture, the icons' drawings).

## Flicker that remains, and what would remove it
- **The arcade theme, or a mode chosen in the app that differs from the device** (for example Light chosen on a dark phone). The in-between page has no script and the choice is in `localStorage`, so it follows the device and the soft theme; the shell's skeleton too, until the app's script applies the choice. Removing it needs the choice where the server can see it before the page is written: a cookie the app sets when the choice changes (the page then picks the colours, and the theme, from it), or a script in the page. The contract forbids both here; a follow-up task could add the cookie (and the header/cookie review that goes with it).
- **The brand's font.** The page that waits cannot load Pixelify Sans (its policy has no `font-src`, and I did not change a policy), so "Spectral Plane" is in the system font there and in Pixelify once the app's styles have loaded. The box is the same width, so nothing moves, but the letters change. Allowing `font-src 'self'` on these pages would remove it; I did not.
- **The pulse restarts** when one skeleton gives way to the next (the page, the shell, the loading state are three documents or trees). It is a change of opacity between 1 and 0.5, not of shape.
- **The skeleton is not the screen's exact content**: the card shapes, a folder section or a notice banner the real screen shows add or remove height below the first row, so what is under the first row can still shift when the data arrives. A person with no pages sees the empty-state card replace the grid.
- **A classic scrollbar** (Windows, not Mac or phones): if the skeleton is taller than the window and the real screen is not, the column moves by half a scrollbar (about 7 px). Playwright's headless Chromium hides scrollbars, so this was not measured.
- Safari and Firefox were not looked at; the skeleton uses `:has()` for the page background (older engines fall back to the neutral page colour behind it).

## Checks
- `npm run check`: clean. `npm run lint:react`: clean.
- `npx vitest run --project workers`: 44 files, 1245 tests passed (1244 before, plus the new fixed-list test; two T-0123 tests changed to the skeleton).
- `npx vitest run --project smoke`: 1 file, 196 passed (the T-0123 hop step and its failing cases now look for the skeleton).
- `npm run test:browser`: 30 files, 331 passed, 3 skipped (not this task's); the 5 tests of `stay-signed-in.test.mjs` that changed or are new (skeleton, neutral and Allow kinds, four box comparisons) pass.
- `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
- `scripts/work-check lint`: 120 tasks ok.

## The founder's step
Sign out, sign in with Google, and you should see the app's bar (the planet and "Spectral Plane", grey shapes where the links are) and a grey Pages skeleton in your device's light or dark colours, and then the Pages screen with its bar in the same place, with no blank screen between. Then open the app from a link elsewhere (a chat or a mail, for example `https://app.speck.page/pages`): the same. If your device is dark but the app is set to Light (or Arcade), you will still see the device's colours first; that is the remaining flicker above.

## Founder proof

2026-12-16, the founder, after the deploy: "The skeleton shows up when signing in".
