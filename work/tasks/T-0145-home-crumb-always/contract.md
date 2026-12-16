---
id: T-0145
title: Pages: the folder path always shows, with "Home" alone at the top level
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16, after trying T-0140: "Folder path and home breadcrumb looks good, although I think when we're on the home page, we should show the breadcrumb. When you navigate to a folder, the breadcrumb appearing causes the whole page to shift down. So I think we should just always show home at the top."

Read first: `AGENTS.md` (FDN-027); `workers/api/app/src/routes/pages.tsx` (the `Crumb` component and `<nav aria-label="Folder path">`, at about line 455, and the condition that hides it at the top level); `workers/api/DESIGN.md` where it describes the folder path; the T-0140 tests in `workers/view/browser-test/folders-react.test.mjs` and `pins-react.test.mjs`.

## Scope
- **Always there.** On Pages the folder path is drawn at the top level too, as the single step "Home", in the same place (under the tabs, above Pinned) and at the same height as inside a folder, so going into a folder and back does not move what is below it. At the top level "Home" is the current step: mark it as the current page the way the last step of a path is marked inside a folder, and it is still a drop target (a drop on it when already at the top level does what it does today for a folder dropped on its own current place: nothing harmful).
- Keep it where the path shows today in other states (Archived tab, a search): show the path in those states at the top level only if it shows there inside a folder today; say in `result.md` what each state does.
- The skeleton or loading state of Pages, if it reserves room for the list, should not cause a new shift: check it and report; change it only if the path's row now makes the page jump when loading ends.
- **Tests.** One browser test: at the top level the path shows "Home"; the top of the first thing under the path (the Pinned strip or the list) is at the same vertical place at the top level and inside a folder, at desktop and phone width (allow 1 px). Update any test that expects no path at the top level. The no-sideways-scroll test must still pass.
- **The logo goes home (added by the founder the same day: "could we have the spectral plane logo at the top of the page when clicked take you to the home page on the Pages tab?").** In `workers/api/app/src/components/top-bar.tsx` the brand (the planet and the words "Spectral Plane") is one link to `/pages` (the top level, Published tab, no folder and no search), with the accessible name "Spectral Plane, home". It keeps its size and place exactly (the T-0144 fixed width and the skeleton match in `stay-signed-in.test.mjs` must still pass), shows the pointer and a visible focus ring, and has no underline. One browser test: from inside a folder, and from Access, a click on the brand lands on `/pages` at the top level.
- Update `workers/api/DESIGN.md`.
- No `useEffect`, no timers.

## Acceptance criteria
1. At the top level of Pages the path shows "Home" under the tabs.
2. Going into a folder and back does not shift the content below the path (within 1 px), at desktop and phone width.
3. A click on the brand in the top bar opens `/pages` at the top level; the bar's layout is unchanged.
4. Folders, dragging to "Home", bulk actions, pins and the sticky bar work as before.
5. `npm run lint:react`, `npm run check`, `npm run test:browser`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 40 tool steps. Stop and report if keeping the height the same needs a change outside `pages.tsx`, `top-bar.tsx`, their tests and `DESIGN.md`.
Review rounds: 1
