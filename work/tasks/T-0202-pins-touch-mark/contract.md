---
id: T-0202
title: Pinned pages: a mark that is clear on touch screens
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
On a touch screen there is no hover, so a pinned page's tile on the pages list is hard to tell from an unpinned one. Find how a pinned tile is marked today in `workers/api/app/src/routes/pages.tsx` (and its components) and why it is weak without hover (read the T-0179/T-0193 records if they say).

## Scope
1. A pinned tile shows a pin mark that is always visible on devices without hover (`@media (hover: none)` or the app's existing equivalent), in the soft theme and in Arcade (boxy there, as tags are), light and dark. With hover (desktop) nothing changes unless today's mark is also invisible there; say what you found.
2. The mark has an accessible name or sits inside one ("Pinned"), and does not take a tap away from the tile or its menu.
- CSS and markup only: no `useEffect`, no timers, no new dependency. This branch sits on the open pull request for T-0196 (`pages.tsx`); leave the rest of it alone.

## Acceptance criteria
1. In a touch-emulating browser context (`hasTouch`, no hover) at phone width, a pinned tile shows the mark and an unpinned one does not.
2. No sideways scroll is introduced (the existing `no-sideways-scroll-react` file passes).
3. One assertion added to an existing pins browser test (`pins-react.test.mjs`); no new file. Appearance is not otherwise tested.
4. `npm run lint:react`, `npm run check` pass; `npm run build:app` after the last source change, THEN `pins-react`, `no-sideways-scroll-react`, `app-react` browser files pass.
5. The result includes two screenshots (soft and Arcade, phone width, touch) saved under the task's scratch folder, with their paths.

## Budget / stopping condition
About 50 tool steps.
Review rounds: 0
