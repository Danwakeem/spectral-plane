# T-0284 result

## What changed

- `workers/api/src/mcp.ts`: `serverInfo` keeps `name` and `version` and gains `title: "Spectral Plane"`, `websiteUrl` (the origin of `env.APP_ORIGIN`; left out where it is unset) and one icon (`image/png`, `128x128`).
- `workers/api/src/favicon.ts`: `SERVER_ICON`, the planet as a `data:image/png;base64,…` constant, with a comment saying how to make it again. Rendered once from `FAVICON_SVG` with the installed Chromium; the script stayed in scratch.
- `workers/api/test/server-info.test.ts`: new.
- `workers/api/README.md`: "What the server says it is (T-0284)".

No new route, dependency or build step. `scripts/smoke` and no existing test compares `serverInfo`, so none changed.

## Sizes

- PNG: **1,598 bytes** (128x128, 8-bit RGBA), 2,132 characters in base64.
- `serverInfo` as JSON: **2,322 characters** (limits: 12,000 in the task, about 16,000 in Claude's rule).
- Per response: in revision 2026-07-28 the SDK (`@modelcontextprotocol/server` 2.4.0, `stampServerInfoMeta`) puts the whole `serverInfo` in the `_meta` of **every** result, not only where asked (seen on `server/discover`, `tools/list`, `tools/call`, `resources/list`). The new fields add **2,281 bytes** to each. Name and version were already sent this way. In the legacy revisions it is in `initialize` only (`tools/list` checked: absent).

## Acceptance criteria

1. Met. `server-info.test.ts`: the `initialize` answer equals name, version, title, website and the one icon, and `server/discover` of 2026-07-28 carries the same object in `_meta["io.modelcontextprotocol/serverInfo"]`.
2. Met. The same test reads the PNG signature and the IHDR (128x128), under 10 KB, JSON under 12,000. Looked at on white and dark at 128, 64, 32 and 20 px: the planet and its ring alone, no wordmark or stars, centred, not cropped, about 9 px clear at the sides and more above and below, transparent background, readable on both (at 20 px it is only a small ringed blob).
3. Met. The only change to MCP answers is `serverInfo` (which, as above, rides on every 2026-07-28 result).

## Checks

In a scratch clone at `731cd59` (the code commit), after `npm ci` and `npm run build:app`. Later commits change only the README's wording and this task's records.

| Command | Exit | Count |
| --- | --- | --- |
| `npm run check` | 0 | |
| `scripts/deploy-guard` | 0 | 2 wrangler configs |
| `npx vitest run --project workers` | 0 | 84 files, 2076 tests |
| `npx vitest run --project smoke` | 0 | 1 file, 55 tests |
| `scripts/work-check lint` (worktree, final) | 0 | |

## Known limit and not done

- This may **not** change the letter "S" on Claude's connector settings tile: user reports say the tile comes from a favicon lookup on the domain, not from `serverInfo`. That needs a founder decision on `robots.txt` and is not in this task.
- Not tried in a real Claude client (needs the deploy and the founder's screen).
