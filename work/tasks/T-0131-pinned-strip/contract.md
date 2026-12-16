---
id: T-0131
title: Pinned pages as a compact strip, shown inside folders too
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
T-0130 built pinned pages as a section of full cards on the top level only. The founder, 2026-12-16, after using the preview: "For the pins I like variant B, they should stay in place below the pins, yes we should see pins even in folders, no limit, agents don't need to pin".

Variant B in the preview is a compact strip: under the "Pinned" heading (pin icon, count) one row of small tiles that scrolls sideways, each tile a 16:9 preview picture, the title on one line, the "In <folder>" note for a page that lives in a folder, and a pin button to unpin. The pages keep their full cards in their usual place below, with the pin mark.

Decided by the founder: the compact strip; pinned pages stay in place below; the strip shows inside folders too; no limit; nothing for agents.
Decided by the executive as defaults: the strip is the same everywhere (every published pinned page, most recently pinned first, whatever folder is open); it does not show while a search is shown or on the Archived tab; a tile opens the page as a card's picture does; a tile has no tick box and is not draggable (the page's own card below is where it is selected and moved), which also removes the second draggable T-0130 added.

Read first: `AGENTS.md` (FDN-027); `workers/api/DESIGN.md`; `work/tasks/T-0130-pinned-pages/result.md` and `verification.md` (the transition fix on the pin success path must stay); the Pages route `workers/api/app/src/routes/pages.tsx` and `components/page-card.tsx`; the prototype of the look, if it is still there, at `/tmp/claude-0/s/723811970401/scratchpad/pins/index.html` (the `.strip` and `.tile` rules, and `variant-B-1440-light.png`, `variant-B-390-light.png` beside it). The app's own components and `DESIGN.md` win over the prototype.

## Scope
- **App only.** No change to the migration, the capabilities, the `/_api/` routes, the smoke, or anything a key, a tool or the viewer does.
- Replace the Pinned section of full cards with the strip of tiles described above, in the app's shadcn look (Normal and Arcade themes, light and dark), with a pointer cursor on what can be pressed. The strip scrolls sideways when the tiles do not fit, by touch, trackpad and keyboard focus; the page itself never scrolls sideways. A tile's picture is the page's preview picture or the same "Preview not ready yet" stand-in a card uses. A private page's tile shows that it is private in a small way (the lock icon or the badge).
- Show the strip on the top level and inside every folder, above the folders and pages. Not while a search is shown, not on the Archived tab, not when nothing is pinned.
- Cards below are unchanged from T-0130: Pin/Unpin in the menu, the pin button, the pin mark, the instant update and rollback.
- **Tests:** update `workers/view/browser-test/pins-react.test.mjs` for the strip (tiles and their order, open from a tile, unpin from a tile, the card still below with its mark, the strip inside a folder, none in search or Archived, many pins scroll sideways without the page scrolling sideways, phone size). Tests that asserted the top-level-only rule or ticking and dragging from the Pinned copy change to match; say which.
- **Docs:** the "Pinned pages" section of `workers/api/README.md` and the note in `workers/api/DESIGN.md`.
- **Out of scope:** drag to reorder, a limit, agents pinning, organizations, governance files.

## Acceptance criteria
1. With pages pinned, a compact strip of tiles shows at the top of Pages on the top level and inside any folder, most recently pinned first; pinned pages keep their full cards in their usual place; a tile opens its page and unpins from its button. Tested in Chromium at wide and phone sizes.
2. No file outside the app's source, its browser tests, the two documents and this task's folder changes; in particular no migration, capability, route, smoke or viewer file.
3. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `npm run test:browser`, `scripts/deploy-guard .`, `shellcheck scripts/*` and `scripts/work-check lint` pass.
4. `result.md`: what was built, what tests changed and why, screenshots' paths under the task's scratch folder (wide light, wide dark, phone, inside a folder, many pins), and the founder's steps.

## Budget / stopping condition
About 150 tool steps. Stop and report if the strip cannot be built without a timer, an effect hook or a change outside the app.
Review rounds: 1
