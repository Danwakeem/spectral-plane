---
id: T-0184
title: Sharing… in a page's menu opens the Sharing dialog on the pages list, not on the page
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Founder, 2026-12-20: "When you click the share button in the menu it links to the page itself but I think we should stay on the page tile page instead of redirecting."

Today the "Sharing…" item in a page tile's menu (`workers/api/app/src/components/page-card.tsx`) is a link to `/pages/<id>?sharing=1`, so the person leaves the list and loses their place (tab, folder, search, scroll). The dialog (`workers/api/app/src/components/sharing.tsx`) should open over the list instead, as the other dialogs of that menu do.

AP-009: no new rule in the app; the dialog still calls the same `/_api/` routes over the same capabilities. AP-017: test what matters.

## Scope
- `workers/api/app/src/routes/pages.tsx` and `components/page-card.tsx`: "Sharing…" in a page's menu opens `SharingDialog` over the list. The list stays as it was behind it: same tab, folder, search text and ticks; closing the dialog (Done, the close button, Escape) leaves the person where they were.
- The access list is read only when the dialog is asked for, and only for a page the person manages, as the page view does now. How it is asked for (an address parameter read by the loader, as `?sharing=1` on the page view, or a fetcher) is the worker's call; no `useEffect`, no timers (FDN-027). If an address parameter is used, the other parameters of the list's address are kept, and closing removes only that one.
- Removing a person and revoking a link work from the list's dialog (today these are the `remove-person` and `revoke-invite` intents of the page view's action; the list needs the same, without copying the wording twice if a shared helper is simple).
- A new invite link is still held only in the dialog's component state (FDN-087): never in router data, the address, history or storage. `sharing.tsx` keeps that property; say in the result how you checked.
- The page view's own Sharing (its More menu, `?sharing=1` there) keeps working unchanged.
- Out: any change to `/_api/` routes, capabilities, the server-rendered pages, the dialog's content or wording, the menu's other items.

## Acceptance criteria
1. On the pages list, a page's menu, "Sharing…": the Sharing dialog opens and the address is still the list's (path `/` or the list's path, not `/pages/<id>`), with the tab, folder and search it had.
2. In that dialog an invite link can be made and copied, a live link revoked and a person removed; the lists in the dialog refresh after each.
3. Closing the dialog returns to the same list state. Reopening it shows no link made earlier.
4. The item is offered exactly where it is offered now (the owner of the page; not on "Shared with me" tiles, not on archived pages, whatever the rule is today).
5. A public page's dialog still shows the "This page is public…" sentence instead of the invite form.
6. One browser test of the main path, in `workers/view/browser-test/page-invites-react.test.mjs` (or the file where the menu's Sharing item is tested today, changed to match): open the menu on the list, press Sharing…, the dialog is shown and the path has not changed, make a link, close. One width, one scheme.
7. `npm run lint:react` passes. `npx vitest run --project workers` passes. The app is rebuilt (`npm run build:app`) after the last source change, THEN the whole browser suite is run (`npx vitest run --config vitest.browser.config.ts`), and the result reports that order. Known here: the phone case of `app-comment-write-react` sometimes fails in this session's older Chromium on main too.

## Budget / stopping condition
About 80 tool steps. Stop and report if this needs a new `/_api/` route, a capability change, or an effect or timer.
Review rounds: 0
