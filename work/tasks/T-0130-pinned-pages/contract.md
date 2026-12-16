---
id: T-0130
title: Pin pages to a Pinned section at the top of Pages
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16: "Could we add the ability to pin pages so they are always in a pinned section at the top of the pages view?" and, choosing between three looks: "I think A but it is fine if pinned are repeated below". Look A is a "Pinned" heading with the same full cards in the same grid, above everything else.

Decided by the founder: a Pinned section of full cards at the top; pinned pages also stay in their usual place below.
Decided by the executive as defaults, for the founder to change after using it: the Pinned section shows on the top level of Pages only, holding every pinned page whatever folder it is in (not inside a folder, and not while a search is shown); no limit on the number of pins; app only, like folders (no MCP tool, no `/v1` route); most recently pinned first; no reordering by drag; a pin belongs to the person, not to the page (so when organizations arrive, each member has their own pins).

Read first: `AGENTS.md` (the code map, "To add a capability", FDN-027); `workers/api/DESIGN.md`; how folders were built (T-0118: `listMyFolders`, `moveMyItems`, migration `0020_folders.sql`, `/_api/folders…`, the Pages screen route and its card) as the model for a per-person, app-only feature.

## Scope
- **Data:** an add-only migration (the next free number; check `workers/api/migrations/` on your branch and say the number in your report, since another task in flight may also add one): a table of pins keyed by account and artifact, with when it was pinned.
- **Core:** `pinMyPage`, `unpinMyPage` (session only; the page must be one the person may see in their Pages list, else the same `not_found` as an unknown id), and `listMyPages` gains `pinned` (and the time, for the order) per page. A pin of a page that is later archived or deleted simply does not show; putting the page back shows it again. No change to what any key, tool or the viewer can do.
- **`/_api/`:** one write for pin and unpin under every existing `/_api/` rule (session cookie, form token, exact Origin, `Sec-Fetch-Site`, JSON content type, size limit, no `Authorization`). Smoke: the route refuses a request with no session.
- **App:** on the top level of Pages, when at least one page is pinned, a "Pinned" section (heading, then the full cards in the same grid) above the folders and pages; below it everything as today, pinned pages included. Each card: "Pin" / "Unpin" in its menu, and a pin button on the card (visible on hover and focus, always visible on touch and when pinned) with an accessible name and pressed state; a pinned card shows the pin mark wherever it appears. Pinning updates the screen at once and rolls back with a message if the write fails. Cards in the Pinned section keep everything a card does (open, menu, Private/Public badge, comments badge); decide whether tick boxes and dragging to a folder work from the Pinned section and say which (the simplest that cannot confuse: they work the same, since it is the same page). Wide and phone layouts; shadcn components; pointer cursor on what can be pressed.
- **Tests:** workerd for the capabilities and the route's rules (another account's page, an unknown id, no token, wrong Origin; pinned state in the list; archived page drops out). Chromium: pin from the menu and from the button, see the section appear with the card and the card still below; unpin and the section disappears when empty; reload keeps it; inside a folder and in search results there is no Pinned section; phone size.
- **Docs:** `workers/api/README.md`.
- **Out of scope:** drag to reorder, pins inside folders, a limit, agents pinning, organizations, governance files.

## Acceptance criteria
1. A person pins and unpins a page from its card; pinned pages show in a Pinned section at the top of the top-level Pages screen, most recently pinned first, and also in their usual place; the choice survives a reload and is per person. Tested in Chromium at wide and phone sizes.
2. The write obeys every `/_api/` rule; another account's or an unknown page answers the one `not_found`; no key, tool or viewer behaviour changes. Tested.
3. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh`, `shellcheck scripts/*` and `scripts/work-check lint` pass.
4. `result.md`: what was built, the migration number, screenshots' paths under the task's scratch folder (wide light, wide dark, phone), what was decided about tick boxes and dragging, and the founder's steps.

## Budget / stopping condition
About 200 tool steps. Stop and report if pins cannot be built without changing what a key or the viewer can do.
Review rounds: 1
