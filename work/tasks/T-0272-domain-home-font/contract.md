---
id: T-0272
title: "Custom domains: drop the font the home page no longer uses"
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0272: one font fewer on a domain's home page

## Objective

Since T-0271 the heading of a connected domain's home page is the brand's wordmark, so nothing on the page is set in bold OpenMono any more (the T-0271 review found the browser never loads it). It is still sent inline with every answer, about 39 KB. The founder (2026-12-24): "Drop the unused font from the domain home page".

## Scope

Remove `OPEN_MONO_BOLD` from `workers/view/src/site-fonts.ts` and its `@font-face` and import from `workers/view/src/site-home.ts`. Update the size stated in `workers/view/README.md`. Nothing else.

## Acceptance criteria

1. The home's HTML has three `@font-face` rules (Geist, OpenMono 400, Pixelify Sans 600) and renders the same as before in Chromium: same fonts in use for the heading, the card titles and the text.
2. `npm run check` and `npx vitest run --project view` pass with no assertion changed.

## Budget / stopping condition

Stop if any text on the page turns out to use the bold face.

Review rounds: 1
