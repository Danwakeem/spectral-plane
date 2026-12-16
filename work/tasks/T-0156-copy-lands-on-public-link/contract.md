---
id: T-0156
title: A public copy from Browse opens its public link, not the in-app view
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009]
risk: standard
---

## Objective
After "Make my copy" on the Browse tab (T-0152), the person lands on `/pages/<id>`, the app's own view of the page. The founder tried it in production on 2026-12-16: "even though I made it public, it opened up in the in-app viewer, which isn't necessarily a bad thing, but it's confusing because I don't know how to get there on a page that's public after I leave that page. So we either need to redirect to the public page or make the in-app viewing page accessible for any kind of site". A public page's card on Pages opens its public link, and the in-app view is only reached from the card's menu ("Comments"), so the landing place is one the person cannot find again. It is also the one place where the board shows no live cards. Land a public copy on its public link, which is where its card leads.

## Scope
- `workers/api/app/src/routes/browse.tsx`: after a successful copy of a **public** page, navigate this tab to the page's public link (the view address the copy route answers with; if the answer lacks it, add it to `copyTemplate`'s answer the same way other answers carry a page's view address). A copy that is not public (none can be made today; the code path exists) still lands on `/pages/<id>`.
- The address navigated to must be the one the server answered with for that copy, on the viewer's origin; never one built from anything the person typed.
- Update the browser test `workers/view/browser-test/browse-react.test.mjs` to follow the new landing place (it already opens the copy's public link; keep it one main-path test, and it may now watch the console for the whole run if the in-app view is no longer visited, which removes the narrowing T-0152 needed). Update `workers/api/README.md` and `workers/api/DESIGN.md` where they describe the landing place, and `packages/core/src/templates/board.ts` only if its text mentions the landing place.
- Out of scope: changing how cards open; the in-app view itself; the app's state view; private boards.

## Acceptance criteria
1. In the browser test, pressing "Make my copy" with Public chosen ends on the copy's public link (the viewer's origin, `/a/<link>`), where the board loads its live cards; going back to the app, the new page's card on Pages opens that same address.
2. The workers tests for the copy route pass and assert the answer carries the page's view address.
3. `npm run build:app`, `npm run check`, `npm run lint:react`, `npx vitest run --project workers workers/api/test/app-templates.test.ts`, the browse browser test and `scripts/work-check lint` pass.
4. No new timer or effect (FDN-027); no change to any security header.

## Budget / stopping condition
About 30 tool steps. This adds no browser or smoke time.
Review rounds: 1
