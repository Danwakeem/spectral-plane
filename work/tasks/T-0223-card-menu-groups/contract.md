---
id: T-0223
title: "Pages: the page card's menu is grouped like the page view's"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-21, with a phone screenshot of a page card's ⋯ menu on Pages (Comments, Unpin, Move to…, Make private…, Sharing…, Copy link, Let visitors change data…, Archive in one flat list): "Could we add the same menu organization here? I know that there's different items in the list, but could we organize it in a similar way so it's less confusing?" The page view's ⋯ menu was grouped in T-0218 (`workers/api/app/src/routes/page-comments.tsx`: `DropdownMenuGroup`, `DropdownMenuLabel`, `DropdownMenuSeparator`).

## Scope
1. The page card's menu (`workers/api/app/src/components/page-card.tsx`) keeps every item it has today, with the same wording, icons, conditions and behaviour, in this order and grouping, built the same way as the page view's menu:
   - On top, no label: Copy link. The founder, the same day, after seeing this plan: "we should get rid of the comments menu item, because simply clicking on the tile brings you to a place where you can add comments." So Comments is removed from the menu wherever the card's tile opens the page view, and kept only on a card whose tile does not (an archived or removed page). Tests that opened the comments through that item click the tile instead and keep what they assert.
   - A group labelled "Organize": Pin or Unpin, Move to… (a folder), Move to a space….
   - A group labelled "Access": Sharing…, Make private… or Make public…, Let visitors change data… (or its other wording).
   - Last, after a separator, no label: the state actions as today (Archive, and the others the card shows for an archived or removed page).
   A group whose items are all absent for this page and person is not drawn (no empty label, no doubled or leading or trailing separator).
2. The same order and labels wherever else the card's menu is drawn (grid and list, "Shared with me", archived tab, a shared space for each role): check each and say what the menu shows there.
3. The page view's menu uses the same label for the same group ("Access"); do not change the page view's menu.
4. Screen readers: each labelled group is announced with its label (`aria-labelledby` on the group pointing at the label, or what the component offers). If this is one small change in the shared dropdown component that also fixes the page view's groups (T-0218 note S-2), make it there and say so; otherwise only in the card.
- Out of scope: new items, wording changes of items, the bulk bar, the page view's menu content, any route or capability.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. No new automated test for appearance or order (AGENTS.md); existing tests must pass, and a test that presses a menu item by its name must not need to change. If one does, say which and why.

## Acceptance criteria
1. Screenshots (2x) of the open menu on a phone width (390 px) for: an own public pinned page in Personal, an own private page, and a page in a shared space as Admin, saved to `/tmp/claude-0/s/646247094658/scratchpad/t0223-*.png`. The whole menu fits on a 390 x 844 screen or scrolls inside itself.
2. `npm run check`, `npm run lint:react`, `npm run build:app` and the browser tests `app-react`, `folders-react`, `pins-react`, `bulk-react`, `spaces-react`, `page-invites-react`, `page-view-react`, `no-sideways-scroll-react` pass.

## Budget / stopping condition
About 50 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
