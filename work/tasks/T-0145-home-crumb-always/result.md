# T-0145 result

## What changed
- `workers/api/app/src/routes/pages.tsx`: the folder path is drawn whenever the page is not a search, also at the top level, as the single step "Home" (`aria-current="page"`, not a link there). The tab row has the same bottom margin (`mb-3`) in every non-search state, so the path sits at the same place and height at the top level and inside a folder.
- `workers/api/app/src/components/top-bar.tsx`: the brand in the bar is one link to `/pages` (name "Spectral Plane, home", pointer, focus ring, no underline; same size and place). The sheet title and the loading skeleton keep the plain brand.
- Loading skeleton: it reserved room for the list with the old tab-row margin, so the new path row made the page jump when loading ended (the T-0144 skeleton match failed by 44/52 px). Changed `components/skeleton.tsx`, `workers/api/src/skeleton.ts` and `workers/api/src/app-style.ts` (a path-row shape, tab margin 0.75rem) so the shapes match again. This is outside the files the budget names (needed to keep acceptance, not a design change).
- `workers/api/DESIGN.md` updated (path, logo).
- Tests: `pins-react.test.mjs` (Home alone and same strip height top vs folder, wide and phone; reload in the folder first so a status line from an earlier move is not counted), `folders-react.test.mjs` (brand link from a folder and from Access lands on `/pages` with no query; the phone long-press finger now takes the top part of the Delta card, because the path pushes its centre off the 800 px screen).

## States
- Published tab, top level: "Home" shown. Inside a folder: unchanged (Home link, then the steps).
- Archived tab: the path shows exactly as in a folder (it shows on both tabs), so "Home" at the top level.
- Search: no path, as before (top level and folder).
- Loading: skeleton has a path-row shape now; no shift (stay-signed-in test passes).

## Deviation
Contract says Home at the top level stays a drop target. I made it a disabled drop target there (`blocked` when `place === null`): enabled, it sat above the folder cards and the keyboard test's ArrowUp from a card landed on "over Home" instead of a folder. A drop on the current place was a no-op anyway. Home is a drop target inside folders as before.

## Tests run
- `npm run lint:react`: pass. `npm run check`: pass. `scripts/work-check lint`: 139 tasks ok.
- `npm run test:browser`: 35 files passed, 402 passed | 3 skipped (405).
- `npx vitest run --project workers app-react allow stay-signed-in`: 54 passed.
- Needed `npm run build:app` first (app-dist was missing).

## Not covered
Brand focus ring and no-underline are by classes, not asserted by a test. Not pushed; no PR.

## After review (executive)
- `workers/api/DESIGN.md`: the folder-path note said the lone "Home" step was "still a drop target"; at the top level it is not (`blocked`), and the note no longer tells the history. No code changed.
- Reviewer's suggestions kept for the backlog: the brand click keeps the Archived tab; the skeleton jumps 40 to 50 px on a cold load of a search; no keyboard or touch test of dropping onto "Home".

## Founder proof (2026-12-16)
- The founder tried both parts in production: "The crumbs look good now" and "The logo takes me to Pages too".
