---
id: T-0226
title: "Page view menu: Move to a space sits under Organize"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-21, told that "Move to a space…" is under Organize in the page card's menu (T-0223) and under Access in the page view's menu (T-0218): "Move to a space should sit under organize. Its okay there is some overlap with access". The executive reads this as: both menus put it under Organize.

## Scope
1. `workers/api/app/src/routes/page-comments.tsx`, the page view's ⋯ menu: "Move to a space…" leaves the Access group and sits in a group labelled "Organize", placed before Access (the card's order: Organize, then Access). Its condition, icon, wording and handler are unchanged. The Organize group and its separator are drawn only when it has an item; the Access group and its separator only when it still has one. No other item moves.
2. T-0223's note S-1, `workers/api/app/src/components/ui/dropdown-menu.tsx`: `DropdownMenuGroup` sets `aria-labelledby` only when the group has a `DropdownMenuLabel` (today an unlabelled group names an id that is not on the page). Take the simplest way that covers every use in the app (the label is always a direct child); no effects.
- Out of scope: the card's menu, wording, any route or capability, new automated tests of appearance.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. Existing tests pass; if a test reaches "Move to a space…" in the page view by its group, adapt only that and list it.

## Acceptance criteria
1. Screenshots (2x) of the open page view menu at 390 px wide for a page its owner can move (a shared space exists) and for one where Move is not offered, saved to `/tmp/claude-0/s/646247094658/scratchpad/t0226-*.png`; no empty group, no doubled separator.
2. In the open menus of the page view and of a page card, every `aria-labelledby` on a group names an element that exists, and unlabelled groups have none (show the check's output).
3. `npm run check`, `npm run lint:react`, `npm run build:app` and the browser tests `page-view-react`, `spaces-react`, `app-comments-react`, `app-react`, `no-sideways-scroll-react` pass.

## Budget / stopping condition
About 40 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Scratch files only under `/tmp/spectral-plane/T-0226/`. Commit on this branch; do not push. Write `result.md` next to this contract and set `status: in-review`.
Review rounds: 0
