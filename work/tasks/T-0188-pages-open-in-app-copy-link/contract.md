---
id: T-0188
title: Every page opens in the app's page view; Copy link on the page view and in a page's menu
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Founder, 2026-12-20: "Could we have all pages open in the same in app frame regardless of public or not? Then on the in app page we should have a copy link button and same with the triple dot menu."

Today a tile's title opens a private page in the app's page view (`/pages/<id>`) but a public page in a new tab at its public address (`page.openUrl`, `workers/api/app/src/components/page-card.tsx` about line 100; the pinned strip, `components/pinned-strip.tsx`, does the same). The public address is then only reachable by opening it.

AP-009: no new rule; `openUrl` is already null from the capability for anyone who may not have it. AP-017: test what matters.

## Scope
- `page-card.tsx` and `pinned-strip.tsx`: the title of every page that can be opened (public or private, own or shared with me) links to the app's page view, in the same tab. No tile opens `speck.page` in a new tab. A page that cannot be opened today (archived, removed: whatever shows a plain title or its own behaviour now) keeps what it has.
- **Copy link**, in three places: a button in the page view's toolbar (`routes/page-comments.tsx`; on a phone it may live in the More menu only), an item in the page view's More menu, and an item in a tile's menu on the list.
  - What it copies: for a public page, its public address (`openUrl`). For a private page, the app's address of the page view (`<app origin>/pages/<id>`), which opens only for a signed-in person with access.
  - It copies inside the click with the clipboard API and says what happened in the screen's existing notice (`role="status"`), in plain words that tell the two apart, for example "Public link copied. Anyone with it can open the page." and "Link copied. It opens only for people with access to this page." If the browser refuses the copy, the notice says so and shows the link as text to select, as Copy request does.
  - Offered wherever its link exists: not for an archived or removed page; for a shared-with-me page the app address (its `openUrl` is null by the capability).
- The More menu's "Open page" (the public address in a new tab) stays.
- No `useEffect`, no timers (FDN-027): the notice is state set by the click.
- `workers/api/README.md`: the lines about what a tile opens and the page view's toolbar/menu.
- Out: any `/_api/` or capability change; the Sharing dialog; invite links (Copy link never copies one); the frame. Another worker is changing the `writing ? … : <iframe>` block of `page-comments.tsx`, and a reviewed change (T-0184) turns the tile menu's "Sharing…" item from a link into a handler: touch neither.

## Acceptance criteria
1. On the list, the title of a public page opens `/pages/<id>` in the same tab and the page is shown in the page view's frame, working as it does for a private page (comments, bubbles).
2. The same from the pinned strip.
3. The page view of a public page: Copy link puts the public address on the clipboard and the notice says so. Of a private page: the app address, and the notice says it opens only for people with access.
4. A tile's menu has Copy link with the same two behaviours, without leaving the list.
5. Archived and removed pages offer no Copy link.
6. Tests that expected a public tile to open a new tab are changed to match; the result names them. One browser test of the main path (in the file that tests the list's tiles or `page-view-react.test.mjs`): a public tile's title opens the page view; Copy link there puts the public address on the clipboard. One width, one scheme.
7. `npm run lint:react` and `npm run check` pass. `npx vitest run --project workers` passes. The app is rebuilt (`npm run build:app`) after the last source change, THEN the whole browser suite (`npx vitest run --config vitest.browser.config.ts`), and the result reports that order.

## Budget / stopping condition
About 80 tool steps. Stop and report if a public page does not work inside the app's frame as it does at its public address in a way a person would notice (for example a page that saves state): say what differs; do not paper over it.
Review rounds: 0
