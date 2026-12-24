---
id: T-0271
title: "Custom domains: the logo beside the home page's title"
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0271: the brand on a domain's home page

## Objective

The founder (2026-12-24), asked whether the home page of a connected domain should show the logo beside its title "Spectral Plane": "Yes logo please".

## Scope

In `workers/view/src/site-home.ts`: the heading is the app's brand, as `Brand` in `workers/api/app/src/components/top-bar.tsx` draws it: the planet (the inline SVG of `components/planet.tsx`, decorative, `aria-hidden`) and the words "Spectral Plane" in the brand's typeface (Pixelify Sans 600, Latin, SIL OFL 1.1, from `@fontsource/pixelify-sans`, inline as a `data:` font in `workers/view/src/site-fonts.ts` like the other two; about 11 KB more). The heading's text stays exactly "Spectral Plane" for a screen reader; the domain subtitle and everything else stay. No script, no header or policy change, nothing loaded from another address.

## Acceptance criteria

1. The home's `<h1>` holds the planet SVG and the text "Spectral Plane"; its text content is exactly "Spectral Plane".
2. `npx vitest run --project view` passes; the only assertion that changes is the one on the heading's markup.
3. The planet and the brand typeface show in Chromium under the viewer's real policy (the existing browser test still passes; a render is attached as a screenshot for the founder).

## Budget / stopping condition

Stop if this needs a header or policy change.

Review rounds: 1
