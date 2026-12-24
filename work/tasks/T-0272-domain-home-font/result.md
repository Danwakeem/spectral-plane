# T-0272 result

- `workers/view/src/site-fonts.ts`: `OPEN_MONO_BOLD` removed (the file goes from 129,504 to 90,382 bytes).
- `workers/view/src/site-home.ts`: its import and `@font-face` removed. Three `@font-face` rules remain: Geist, OpenMono 400, Pixelify Sans 600.
- `workers/view/README.md`: the stated size is now about 90 KB.

Checked in a clean clone with `npm ci`: `npm run check` exit 0; `npx vitest run --project view` 521 passed, exit 0, no assertion changed. Rendered in Chromium: all three remaining fonts report `loaded`; a home answer with one card is 94,620 bytes.

Made by the executive (a removal at the founder's request).
