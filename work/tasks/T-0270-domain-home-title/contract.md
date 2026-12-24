---
id: T-0270
title: "Custom domains: the home page is titled Spectral Plane, with the domain under it"
status: in-review
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0270: say where the visitor is

## Objective

The founder (2026-12-24): "Could we have the title of the custom domain public page to be Spectral Plane with a subtitle of their domain name so that people know where they're at?"

## Scope

In `workers/view/src/site-home.ts`: the heading of a connected domain's home page is **Spectral Plane**; the domain's name is a subtitle under it, in the app's subtitle style (small, muted). The browser tab's title is `<domain> · Spectral Plane`. Nothing else changes: what is listed, the cards, headers, policy, no script. The one assertion on the old heading in `workers/view/test/sites.test.mjs` follows; `workers/view/README.md` if it describes the heading.

## Acceptance criteria

1. The home's HTML has `<h1>Spectral Plane</h1>` and the stored host name in a subtitle, escaped; the tab title names both.
2. `npx vitest run --project view` passes; no other assertion changes.

## Budget / stopping condition

Stop if this needs anything but markup and a style rule.

Review rounds: 1
