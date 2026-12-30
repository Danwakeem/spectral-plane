---
id: T-0284
title: "The connector says its name and carries the planet as its icon"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

# T-0284: the planet as the connector's icon

## Objective

In Claude's connector settings Spectral Plane shows a letter "S" instead of a picture (the founder's screenshot, 2026-12-30). The founder asked: "Could we make sure that we include our planet logo as the image? No text, just the planet." Our MCP server says nothing about itself beyond `{ name: "spectral-api", version: "0.1.0" }`. The MCP specification (2025-11-25) lets a server declare `title`, `websiteUrl` and `icons` in `serverInfo`. Claude's documented rules for the icon it shows on an MCP App's surfaces (side panel and full-screen title bar): an inline `data:` PNG or JPEG (it fetches no URL and drops SVG), 64 to 128 px, under 10 KB, and the whole `serverInfo` under about 16,000 characters or all of it is dropped. Declare them.

Known limit, to state in the README and `result.md`: user reports say Claude's connector *settings tile* comes from a favicon lookup on the domain, not from `serverInfo`, so this may not change that tile. That part needs a founder decision on `robots.txt` and is not in this task.

## Scope

- `serverInfo` gains `title: "Spectral Plane"`, `websiteUrl` (the app's origin, from the same configuration the code already uses for it, not a literal), and `icons` with one entry: the planet alone (no wordmark, no stars, transparent background), PNG, 128x128, as a `data:image/png;base64,…` URI, `mimeType: "image/png"`, `sizes: ["128x128"]`. `name` and `version` stay.
- The PNG is rendered once from the planet's existing drawing (`workers/api/src/favicon.ts` / `planet.ts`, `docs/brand/prism-orbit.svg`), committed as a constant beside the favicon's (with a comment saying how it was made, so it can be made again), under 10 KB. No build step, no new dependency, no new route.
- The whole `serverInfo` stays under 12,000 characters when written as JSON; a workers test asserts this, the PNG signature, its 128x128 size (read from the IHDR), and the fields.
- If `scripts/smoke` or a test compares `serverInfo` exactly, update it with its test.
- Docs: `workers/api/README.md`.

Out of scope: icons on tools; a PNG route; `robots.txt`; the viewer.

## Acceptance criteria

1. `initialize` (legacy) and whatever the current protocol revision uses to carry server information both answer `serverInfo` with the name, version, title, website and the one icon.
2. The icon decodes to a 128x128 PNG of the planet alone on a transparent background (look at it), under 10 KB; `serverInfo` as JSON is under 12,000 characters.
3. Nothing else in any MCP answer changes. `npm run check`, `scripts/deploy-guard`, the workers and smoke projects pass.

## Budget / stopping condition

If the planet cannot be rendered to a PNG under 10 KB at 128 px with what the machine already has (Chromium through the installed Playwright is allowed for the one-off render; nothing is installed), use the existing 64 px frame from `workers/view/src/favicon.ts` (`sizes: ["64x64"]`) and say so.

Review rounds: 0
