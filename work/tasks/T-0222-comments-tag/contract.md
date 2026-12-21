---
id: T-0222
title: "Page view: the Comments tag looks like the Public tag"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-21, with a phone screenshot of the page view bar: "Could we have the comments tag match the style and size of the publics tag?" Today the Comments tag (`#comments-toggle` in `workers/api/app/src/routes/page-comments.tsx`, T-0218) is an outlined pill that is 40 px tall on a phone, next to the smaller filled Public tag. This also closes T-0218's note S-6.

## Scope
1. The Comments tag has the same height, padding, text size, corner shape, fill and icon size as the visibility tag beside it (Public or Private), at every width and in both themes (the arcade theme is boxy; follow what the visibility tag does there). It still shows the count, still opens and closes the comments, and still shows that it is pressed (`aria-expanded`) and focused in a way a person can see.
2. On a phone it stays easy to tap: keep a touch area of at least 40 px high without making the tag look taller (for example an invisible area around it). The bar stays one row and nothing else in it moves or changes size.
3. If the version tag or the "Can edit"/"Can view and comment" tag in the same group differ in height from the visibility tag, say so in the result but do not change them.
- Out of scope: the ⋯ menu, the sheet and popover, wording, any route or capability.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. No new automated test for appearance (AGENTS.md); existing tests must pass unchanged.

## Acceptance criteria
1. Screenshots (2x) of the bar at 390 px and 1280 px wide, in the default theme and at 390 px in the arcade theme, saved to `/tmp/claude-0/s/646247094658/scratchpad/t0222-*.png`, on a public page with comments: the two tags have the same height (measure both with `getBoundingClientRect` and give the numbers).
2. `npm run check`, `npm run lint:react`, `npm run build:app` and the browser tests `page-view-react`, `app-comments-react`, `app-comment-write-react`, `no-sideways-scroll-react` pass.

## Budget / stopping condition
About 40 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
