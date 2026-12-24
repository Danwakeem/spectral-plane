# T-0271 result

- `workers/view/src/site-home.ts`: the heading is the app's brand: the planet (the inline SVG of the app's `Planet`, `aria-hidden`) and "Spectral Plane" in Pixelify Sans 600. The heading's text is still exactly "Spectral Plane".
- `workers/view/src/site-fonts.ts`: Pixelify Sans 600, Latin (SIL OFL 1.1, from `@fontsource/pixelify-sans`), as a third inline `data:` font (about 11 KB as base64).
- `workers/view/test/sites.test.mjs`: the heading assertion reads the new markup.
- `workers/view/README.md`: says the same.

Checked in a clean clone with `npm ci`: `npm run check` exit 0; `npx vitest run --project view` 521 passed, exit 0; rendered in Chromium at 390 and 1280 wide, light and dark: the heading's text is "Spectral Plane" and the brand typeface is loaded. No header or policy change; no script.

Made by the executive (markup, a style rule and a font at the founder's request).
