# T-0076 experiment: a placeholder default look

Local and free: no network, no account, no cloud resource. Not product code, and not the final look. It supports `docs/research/R-0013-default-look.md`.

| File | What it is |
| --- | --- |
| `look.css` | A placeholder look in one stylesheet: the tokens (part 1, what a new look replaces) and the rules that style plain HTML from them (part 2), inside a cascade layer. |
| `sample.html` | A page with no class names and no style of its own, only the one `<link>` line. |
| `check.mjs` | Sizes, the contrast of the colour pairs in light and dark, and that the stylesheet loads nothing else. `node experiments/T-0076/check.mjs` |
| `browser.mjs` | Serves the sample with the viewer's real policy and the look with the `/_sdk/` headers, and opens it in Chrome at 360 and 1280 pixels, light and dark. `node experiments/T-0076/browser.mjs [SCREENSHOT_DIR]` (needs `npm ci` and a Chrome or Chromium) |
| `results.txt` | What both printed on 2026-12-13. |

Screenshots are not committed. To see them, give `browser.mjs` a directory under `$TMPDIR/spectral-plane/T-0076/`.
