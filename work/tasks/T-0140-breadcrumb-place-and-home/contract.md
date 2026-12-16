---
id: T-0140
title: Pages: the folder path sits under the tabs, and its first step is "Home"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16: "On the management page, could we put the breadcrumbs below the published and archived tabs and above pinned? Also, could we have the pages in the breadcrumb be home instead?"

Read first: `AGENTS.md` (FDN-027); `workers/api/app/src/routes/pages.tsx` (the `Crumb` component, `<nav aria-label="Folder path">` at about line 451, the `TabsList` at about 469, `PinnedStrip` at about 488); `workers/api/DESIGN.md` where it describes the folder path.

## Scope
- **Place.** On Pages, the folder path (`nav aria-label="Folder path"`) is drawn below the Published / Archived tabs and above the Pinned strip. Where the Pinned strip is not shown (no pins, the Archived tab, a search), the path keeps the same place: under the tabs, above the folders and pages. It stays visible wherever it is visible today (including the Archived tab and a search, if it shows there now); do not change when it shows, only where. Keep sensible spacing at phone and desktop widths in both themes (Normal and Arcade).
- **Name.** The first step of the path reads "Home" instead of "Pages". It still links to the top level (`/pages`) and is still a drop target for dragging a page or folder to the top level. Only this crumb changes: the nav item "Pages", the page heading, the document title and the address stay as they are. Any accessible name or notice that names that step ("Moved to Pages", a drop target's label, the Move dialog's top level) is checked: where the words mean this top level of the folder tree, use "Home" consistently; list in `result.md` each string changed and each left alone, with why.
- **Tests.** Update the browser tests that find the first crumb by its name; add one assertion of the order on the page (tabs, then the path, then the Pinned strip) at desktop and phone width. The no-sideways-scroll test must still pass.
- Update `workers/api/DESIGN.md`.
- No `useEffect`, no timers.

## Acceptance criteria
1. On Pages the path is under the tabs and above Pinned; with no pins it is under the tabs and above the folders and pages.
2. The first step reads "Home", opens the top level, and accepts a drop.
3. Folders, dragging, bulk actions, pins and the sticky bar work as before.
4. `npm run lint:react`, `npm run check`, `npm run test:browser`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 45 tool steps.
Review rounds: 1
