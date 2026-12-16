---
id: T-0153
title: A mark on each public page's card says whether visitors can change its data
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
Founder, 2026-12-16, after trying view only by link (T-0148): "I think we should let people know when something is locked via data with some sort of icon, similar to how we do the pins." Today the only way to see whether visitors can change a page's data is to open its "..." menu and read which item it offers. Show it on the card.

## Scope
- On Pages, each **public, published** page card gets a small ghost button beside the pin button, built the same way as the pin button (`.pin-button` behaviour in `app.css`, 40 px at phone width, pointer, focus ring):
  - **view only** (the default): a muted "no editing" icon (lucide `PencilOff`), accessible name "Visitors can only view <title>'s data. Let them change it…", hidden until the card is hovered or focused where there is a hover, always there on touch;
  - **visitors can change data**: the "editing" icon (lucide `Pencil`) in the primary colour with the tinted fill, always shown (as a pinned page's pin is), accessible name "Visitors can change <title>'s data. Stop them…", `aria-pressed="true"`.
  - Pressing it does exactly what the matching menu item does today (**Let visitors change data…** opens the same confirmation dialog; **Stop visitors changing data** acts at once). No new route, capability or request shape: reuse `setVisitorsCanChange` and `VisitorsDialog`.
- A private page shows no such mark (its lock before the title already says who can see it; a second lock would say two things with one picture, which is why the mark is a pencil and not a lock). Archived cards show none.
- The Pinned strip's compact tiles: a pinned public page whose data visitors can change shows a small `Pencil` mark (not a button) so the state is visible there too; nothing for view only.
- Keep the menu items as they are.
- `workers/api/DESIGN.md`: one paragraph beside the pins paragraph.
- Tests, under the rule for new tests: extend the existing `workers/view/browser-test/visitors-react.test.mjs` main-path test (one width, one scheme) so that it reads the mark's state before and after turning the setting on and uses the mark once to turn it off; no new browser file. `npm run lint:react` (no effects, no timers). `no-sideways-scroll-react` must still pass (the card gains a button).
- Out of scope: any mark on the public page itself at speck.page (a page's markup is its own), bulk actions, the commenting view.

## Acceptance criteria
1. A public page with the setting off shows the muted mark on hover/focus (always on touch); with the setting on, the primary-coloured mark is always shown; a private or archived page shows none.
2. Pressing the mark does what the menu item does, including the confirmation before turning it on.
3. `npm run build:app`, `npm run check`, `npm run lint:react`, the browser files `visitors-react`, `pins-react`, `folders-react`, `no-sideways-scroll-react`, and `scripts/work-check lint` pass.
4. Screenshots of a card in each state (view only hovered, visitors can change, private) at phone and laptop width, in light and dark, are saved for the founder under the path the brief gives.

## Budget / stopping condition
About 50 tool steps.
Review rounds: 1
