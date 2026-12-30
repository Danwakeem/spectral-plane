---
task: T-0284
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 56a34b410ded24a05ac53523859a82f99766f74d
verdict: pass
---

# T-0284 verification

## What I ran

In a scratch clone at the reviewed commit, after `npm ci` and `npm run build:app`:

| Command | Exit | Count |
| --- | --- | --- |
| `npm run check` | 0 | |
| `scripts/deploy-guard` | 0 | 2 configs |
| `npx vitest run --project workers` | 0 | |
| `npx vitest run --project smoke` | 0 | 55 tests |
| `chat-preview.test.mjs` (browser config) | 0 | 70 tests |

`scripts/smoke` did not change, so no `shellcheck`.

## What I checked

1. **Answers against main.** Through the workers test harness I recorded the raw answers of this branch and of the same clone with main's `mcp.ts` (`c16b57c`): `initialize` (`server/discover` in 2026-07-28), `tools/list`, `tools/call` (`whoami`, and a refused `get_artifact`) and `resources/list`, for 2025-11-25, 2025-06-18, 2024-11-05 and 2026-07-28. Every `initialize` and the `discover` answer name, version, title, website and icon. With the three new fields removed, all 20 answers are identical to main, byte for byte, with the same status and headers (`content-length` left out). In the three legacy versions only `initialize` changes.
2. **The icon.** 1,598 bytes; PNG signature; IHDR 128x128, 8-bit RGBA; the image data decompresses whole. I rendered `FAVICON_SVG` again by the recipe in the comment: no pixel differs. Its paths are those of `planet.ts` and `docs/brand/prism-orbit.svg`. Looked at on white and dark at 256, 64 and 32 px: the planet and its ring alone, no text or stars. It fills x 9 to 118 and y 30 to 97: centred, not cropped, corners transparent. `serverInfo` adds 2,281 bytes, far under 12,000.
3. **`websiteUrl`** is the origin of `env.APP_ORIGIN`, which is `https://app.speck.page` in `workers/api/wrangler.jsonc`; the harness answers the same.
4. **Cost.** In 2026-07-28 each result grows by 2,281 bytes (`whoami`: 315 to 2,596). I found no limit on response size it could meet: `MAX_BODY_BYTES` is for requests. Nothing logs or compares whole answers.
5. **Other readers.** The smoke script, `page-preview.html` and the OAuth pages do not read `serverInfo`. The smoke and chat-preview suites pass.
6. **The new test.** It fails when I drop the icon, change `sizes`, change the IHDR width, put an invalid character in the base64, or break the signature. It passes when part of the image data is cut out (suggestion 1).
7. **README.** The wording is right, the byte count is exact, and it says plainly that the settings tile may not change.

Not checked: a real Claude client. That needs the deploy.

## Blocking findings

None.

## Suggestions

1. The test reads only the PNG's header, so damaged image data would pass. The committed icon is sound and is a constant, so this matters only if someone makes it again.
2. The icon rides on every 2026-07-28 answer, including small, frequent ones such as `tasks/get` while waiting for state. Harmless now. If it ever matters, a smaller PNG is the easy saving: my render of the same pixels came out at 1,046 bytes instead of 1,598.
