---
id: T-0214
title: "Spaces: the app's Move to a space dialog, and the page view keeps its space"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
FDN-091: "You should also be able to move a page from one space to another." The route exists since T-0211 (`POST /_api/pages/move-space`; `workers/api/README.md`, Spaces section; `workers/api/test/app-spaces-move.test.ts`), the space picker since T-0212. This build adds the screen for moving, and closes three notes from T-0212's review (`work/tasks/T-0212-spaces-app-pick/verification.md`, S-2, S-3, S-4).

## Scope
1. "Move to a space…" on the Pages screen: in a page's menu and in the bulk bar (up to the route's 50 pages a request; more are sent in batches as the bulk actions already do). It is offered only where the move can succeed: in Personal for the person's own pages when the person has a space where they are Contributor or Admin; in a shared space only to its Admin. Not on archived pages, not in "Shared with me".
2. The dialog (a modal like the app's others) lists the places the person can move to: Personal (when moving out of a space) and each space where they are Contributor or Admin, without the current one; names as text. It says in one or two plain sentences what a move does: the page keeps its link and the people it is shared with; it leaves its folder; invite links not yet accepted stop working; and where relevant that a public page becomes private if the space does not allow public pages. On success the list reloads through the router and the moved pages are gone from the current space; a short notice names where they went with a link to it. The server's refusals (a limit of the target, a page put back or archived meanwhile) are shown in the server's words, per page when several were sent.
3. S-2: the page view's "Pages" link (and wherever else the page view links back to the list) returns to the page's space, not always to Personal. Find how the page view can know the page's space from what the routes already answer; if no route says it, stop and report rather than add one.
4. S-3: the Pages loader does not wait for `GET /_api/spaces` before its other requests when the address names no space; a failure of that route in Personal leaves the personal screen working with the picker showing Personal only.
5. S-4: the browser test `workers/view/browser-test/spaces-react.test.mjs` also fails if an action in a shared space leaves the space out.
6. One browser test of the move's main path, in `spaces-react.test.mjs` (extend it) or a new file: move a personal page into a space with the dialog, see it there, move it back as Admin. One width. Say the added browser time in the result; more than 15 s needs a reason.
- Out of scope: any change to capabilities or routes; moving folders; drag and drop between spaces; invites, members, the public-pages setting.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. The Pages heading row and the rows below it must stay where the loading shapes draw them (`workers/view/browser-test/stay-signed-in.test.mjs` checks it; run it).

## Acceptance criteria
1. The main path of scope item 6 works in a browser.
2. The dialog never offers a place the server would refuse by role, and the action is not offered where scope item 1 says it is not (say how you checked each role).
3. From a page in a shared space, "Pages" returns to that space.
4. Personal still loads when `GET /_api/spaces` fails (show it with a test or a described manual check).
5. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, and the browser tests `spaces-react`, `stay-signed-in`, `app-react`, `folders-react`, `pins-react`, `bulk-react`, `browse-react`, `page-view-react`, `page-invites-react` pass.

## Budget / stopping condition
About 90 tool steps. Do not use `git stash`. Never run `playwright install`, never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
