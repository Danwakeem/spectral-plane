---
id: T-0141
title: Bulk bar on a phone: one Actions menu instead of three rows of buttons
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
T-0135 put every one-page action in the bar that shows when pages are ticked. On a phone (390 wide) the bar wraps to three rows, about 160 px tall, and covers part of a card. The founder, 2026-12-16: "We should have the bulk bar have a popover menu for all actions."

Read first: `AGENTS.md` (FDN-027); `workers/api/app/src/routes/pages.tsx` (the bar: `role="region" aria-label="Selected items"`, `runBulk`, the More menu); `workers/api/app/src/components/bulk-dialog.tsx`; `workers/view/browser-test/bulk-react.test.mjs`; `workers/api/DESIGN.md` where the bar is described.

## Scope
- **On a phone-width screen** (below the app's `md` breakpoint) the bar is one row: "N selected", one **Actions** button, and Clear. Actions opens a menu (the shadcn DropdownMenu already used for More) holding every action the bar offers in that view, in this order with separators between groups: Move to…; Make public…, Make private; Pin, Unpin; Archive… (destructive style). In the Archived tab: Restore, and whatever else the bar offers there today. An action that would change nothing is shown disabled, as its button is today. Choosing an action does exactly what its button does (the same confirmation dialogs for Make public and Archive, the same Move dialog).
- **On wider screens** the bar stays as it is today (buttons in a row, Pin and Unpin under More).
- One source for the list of actions, so the phone menu and the wide-screen buttons cannot drift apart (which actions exist, their labels, when each is disabled, what each runs). Switch between the two layouts with CSS (Tailwind breakpoint classes), not by measuring the window in script.
- The menu must be usable by touch (items at least 40 px tall on a phone, as the app's other phone menus are), by keyboard, and announced properly (the button has a name; the bar's "N selected" stays a status).
- The bar stays sticky and one row tall at 390 wide with a long count ("12 selected"); nothing overflows sideways (the no-sideways-scroll test still passes).
- **Tests:** in `bulk-react.test.mjs`, at phone width: the bar is one row (its height is under 70 px), Actions lists the actions for the tab, Make public through the menu opens the confirmation and makes the pages public, Archive through the menu archives, a no-op action is disabled; at desktop width the existing tests pass unchanged.
- Update `workers/api/DESIGN.md` and `workers/api/README.md` where they describe the bar.
- No `useEffect`, no timers.

## Acceptance criteria
1. At 390 wide, with pages ticked, the bar is one row with "N selected", Actions and Clear; every bulk action is reachable from Actions and behaves as before.
2. At desktop width the bar is as before.
3. `npm run lint:react`, `npm run check`, `npm run test:browser`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 50 tool steps.
Review rounds: 1
