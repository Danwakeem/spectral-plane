---
task: T-0090
author: worker
---

## Summary
The app's pages now use Lucide icons and the brands' own sign-in marks, all from one module, `workers/api/src/icons.ts`. No hand-drawn SVG remains in `workers/api/src`. `SECURITY_HEADERS`, routes, forms, cookies and checks are untouched.

- Lucide **1.91.0** (npm `lucide-static`, ISC), shapes copied unchanged (checked by script against the package's `icons/*.svg`), wrapped by `icon(name)` with Lucide's own attributes (24 box, `currentColor`, stroke 2, round) and `aria-hidden`. Icons: `external-link` (Open), `eye-off` (Take down), `undo-2` (Put back), `key-round` (Make a key, no-keys note), `ban` (Revoke), `log-out` (Sign out), `circle-check` / `circle-alert` (every alert), `bot` (empty states: no pages, no agents). Licence notices (ISC, and MIT for the Feather-derived `external-link` and `log-out`) are in the module header. Not a dependency, no build step.
- Buttons keep their words and variants (Take down stays `destructive-outline`); there is no icon-only button.
- Both sign-in buttons say "Continue with GitHub" and "Continue with Google".
- `DESIGN.md` has a new section "Icons and logos" with the rule and how to add one; `README.md` wording updated.

## Brand marks: where from, which rules
- **Google "G"**: Google's HTML button configurator on https://developers.google.com/identity/branding-guidelines ("Generate HTML Button Element", fetched 2026-12-15). Its four paths in the standard colours (#EA4335, #4285F4, #FBBC05, #34A853) and invisible frame are in `GOOGLE_G`, byte-identical (checked by script); only `style="display: block;"` is dropped (a class does it; no `style=` allowed). The downloadable button SVGs (`signin-assets.zip`) were not usable: they are Figma exports with `foreignObject`, masks and inline styles. The G in `app.ts` from T-0089 turned out identical to this file, so the shape did not change, but it is now sourced. Rules applied: standard-colour G, never monochrome, not resized by stretching (20 px square, as the configurator's CSS); text "Continue with Google" (an allowed wording); Light theme colours (fill #FFFFFF, stroke #747775 1px, text #1F1F1F) and Dark theme colours (fill #131314, stroke #8E918F, text #E3E3E3) switching with the scheme; 40 px tall; padding 12 px left, 10 px after the G, 12 px right; 4 px corners (Square shape); same size and weight as the GitHub button (equal prominence).
- **GitHub Invertocat**: `GitHub_Invertocat_White.svg` and `GitHub_Invertocat_Black.svg` from https://brand.github.com/GitHub_Logos.zip (linked from https://brand.github.com/foundations/logo; github.com/logos answered 403 to this session). The one path is identical to both files (checked); the `<g clip-path>` wrapper (a clip to the file's own box, no effect) is not kept because it needs an id. Rules applied: only white or black; highest contrast (white on the dark button in light mode, black on the light button in dark mode); no effects, tint or distortion; clear space: GitHub's Clearspace files give one sixth of the mark's width (about 3.3 px at 20 px), the button gives at least 8 px; the mark is used only on GitHub's button.

## Acceptance criteria
1. No hand-drawn icon or logo: `grep '<svg' workers/api/src` finds only `icons.ts`; `test/app-design.test.ts` checks every `<svg>` on every page is one of the closed set (each icon, `GOOGLE_G`, the two Invertocat colours). Each entry names its source in the module.
2. Signed-out home shows both buttons with their marks (screenshots `home-*`, stand-in flag on). Both flows pass in `browser-test/sign-in.test.mjs`, `google-sign-in.test.mjs` (134 browser tests pass).
3. Headers: `SECURITY_HEADERS` not in the diff; `app-design.test.ts` still asserts all four headers on every page, and its no-style/no-script/no-event checks run over the pages with icons. New cases: no `<use>`, `<image>`, `<foreignObject>`, `<style>`, `<script>`, other `<link>`; every `<svg>` is `aria-hidden`; the home shows both marks and the card/top-bar/alert icons are present (the test turns on Google config and flag).
4. Icons use `currentColor` (the brand marks keep their colours). `browser-test/app-design.test.mjs` (buttons at least 40 px tall at 390 px wide, nothing scrolling sideways) passes; the screenshot script also found no sideways scroll on any of the pages shot.
5. Run in the worktree: `npx tsc --noEmit -p .` clean; `npx vitest run --project workers` 1046 passed; `--project smoke` 122 passed; `npm run test:browser` 134 passed; `shellcheck scripts/*` clean; `scripts/work-check lint` ok (87 tasks); `scripts/deploy-guard` ok. Screenshots in `work/tasks/T-0090-app-icons/screenshots/`: `home-*`, `pages-*` (with an alert, a taken-down card), `pages-empty-*`, `keys-and-agents-*`, each `light`/`dark` and `phone` (390)/`desktop` (1280), scale 2. After merge: the deploy smoke (not yet run).

## Moved assertions (old wording or markup)
- `workers/api/test/google-sign-in.test.ts`: `toContain("Sign in with GitHub")` became `"Continue with GitHub"`; `toContain('<a class="button outline" href="/auth/google">')` became `'<a class="button google" href="/auth/google">'` (the Google button has its own colours).
- `workers/api/test/allow.test.ts`: `toContain('href="/auth/github">Sign in with GitHub</a>')` became a regex that allows the mark between `>` and the new words: `href="/auth/github"><svg class="mark …>…</svg>Continue with GitHub</a>`.
- Browser tests, `getByRole("link", { name: "Sign in with GitHub" })` became `"Continue with GitHub"` in `my-pages`, `keys`, `allow` (two), `google-sign-in` (two), `app-design`, `sign-in` (three), `agents`.
- `scripts/smoke` (two places: the wait loop and the "no sign-in link" check): `Sign in with GitHub` became `Continue with GitHub`. The smoke-test fixtures do not read the button wording, so no case changed; 122 pass.
- Exact-markup assertions that an icon now sits inside, each now strips `<svg…</svg>` first and then asserts the same string: `agents.test.ts` (Make a key button), `my-keys.test.ts` (Make a key link), `my-pages.test.ts` (Open link; and the "only tags in the page are ours" list, which is unchanged, with the drawings checked by `app-design.test.ts` instead).

## Not verified / limits
- After-merge deploy smoke; the real Google and GitHub buttons on production (the flag `sign-in-google` stays off; I did not touch PostHog).
- Google asks for Google Sans Medium; no font file may load under the policy, so the system stack is used. A reviewer may judge this a deviation.
- The Google button uses 4 px corners and GitHub's keeps the app's 8 px, so their corners differ slightly.
- Screenshots show the empty "Agents you allowed" note, not an allowed agent row (the stack cannot make one cheaply); Revoke is shown on a key.
- Lucide shapes are checked against the package by a one-off script, not by a committed test.
- `npm run test:browser` runs `playwright install` as part of its script; it ran without needing a download here.
