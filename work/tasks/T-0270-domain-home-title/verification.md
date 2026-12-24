---
task: T-0270
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 81bac9f39205fe54179783846a1d41edd4820632
verdict: pass
---

# T-0270 verification

No blocking finding, and no suggestions.

## Acceptance criteria

1. **Met.** The home has `<h1>Spectral Plane</h1>`, then `<p class="host">` with the stored host name (`home.hostname` from `siteHome`), escaped;
   the tab title is `<domain> · Spectral Plane`.
2. **Met.** `--project view` passes. In `sites.test.mjs` only the old heading's assertion changed (now two lines: heading with subtitle, and tab title).

## What I checked

- **Nothing else changed.** I built the page before and after with the same input and compared the HTML: only the tab title, the `h1` rule, the new
  `.host` rule, and the heading with its subtitle differ. The branch does not touch the code for headers, policy or routes, and the exact header
  assertion on the home passes unchanged.
- **Escaping.** A host name made of `</title></p></style><script>…`, an `onerror` image, quotes and `&` stays text in the subtitle and the tab title
  in Chromium: no script element, no image, nothing ran. A stored name is validated, so this is a second line of defence.
- **Long name.** 253 characters with 63-letter labels wraps at 320 and 1280 wide with no sideways scroll (scroll width equals client width).
  A usual name takes one line.
- **README.** The route table matches the code.

## Runs (scratch clone at `reviewed_head`, `npm ci`, Node 22)

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `npx vitest run --project view` | 521 passed, exit 0 |
| `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/sites.test.mjs` | 1 passed, exit 0 |
| Own Chromium render, three host names at 320 and 1280 wide (scratch only) | exit 0 |
| `scripts/work-check lint` (worktree) | exit 0 |

## Not checked

Production, a real domain, Safari or Firefox. My render used the page's HTML directly, not through the Worker; the view and browser tests cover that path.
