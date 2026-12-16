---
id: T-0157
title: A page shown inside the app reads and writes its saved data for its owner
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009]
risk: boundary
---

## Objective
A page reads and writes its saved data (state) only on the public viewer, with `fetch` to `/s/<linkId>`. Inside the app's page view (`/pages/<id>`, the frame served from `/_frame/pages/<id>`) every fetch is blocked by the frame's policy, so a board there shows "Open the public link to see live cards", and a restricted page has no state path at all (R-0020 open item; R-0022 "Build 3: the owner's state in the app"). The founder asked on 2026-12-16 to "make the in-app viewing page accessible for any kind of site, whether it's public or private". Give the page in the app's frame its state through the app shell, for the page's owner, at any visibility, without the frame ever holding a cookie, token or key and without loosening any policy.

## Scope
- **Capabilities** in `packages/core/src/capabilities.ts` (exported from `index.ts`): read and write a page's state for a signed-in person who owns the page (session, not a key), at any visibility, live pages only. Same slot rules, sizes and `baseSeq` conflict answers as `setState`/`readState`. A write records who made it as the owner if the stored `by` value can take a new value with an add-only migration or none; otherwise reuse the nearest existing value and say so in the result. A person who does not own the page gets the same answer as for an unknown page. Invited editors are out of scope.
- **Routes** in `workers/api/src/app-react.ts`: `GET /_api/pages/<id>/state` and `POST /_api/pages/state`, each one case over the capability, under every existing `/_api/` rule (session cookie, no `Authorization`, exact `Origin`, form token on the write, size cap, no CORS header).
- **Bridge.** The frame document (through `compose` / `page-comments-lib.js`, or a small sibling file) gets a shim so a page's own `fetch` of a state address (path `/s/<anything>`, GET, HEAD or POST, whatever host it resolves to) is answered through `postMessage` to the parent, with a `Response` of the same shape and status the viewer would give; any other fetch behaves as today (blocked). The id in the address is ignored: the app uses the id of the page it is showing. The app side (`workers/api/app/src/lib/comment-view.ts` or beside it) accepts a state message only from its own frame's `contentWindow`, calls the two routes and posts the answer back. Existing pages need no change to work in the frame.
- **Board template** (`packages/core/src/templates/board.ts`): remove the "Open the public link to see live cards" gate so the board loads through the same code in both places. This is a change to the approved board template's script only, not its look or prompt (the prompt's "(paste this page's public link here)" stays as is).
- Tests: workers tests for the capabilities and routes (owner, stranger, key alone, key beside session, no session, wrong Origin, wrong token, archived page, restricted page, conflict); one browser test of the main path: the owner opens a page with state in the app's page view, the page shows a value from state and a write from the page is stored. Docs: `workers/api/README.md` (Page state, Restricted pages), `workers/api/DESIGN.md` if it describes the page view.
- Out of scope: enabling Private for templates on Browse (next task); invited editors; live push; any change to the viewer's `/s/` rules or to `visitorsCanChange`; smoke (the frame cannot be driven from `scripts/smoke`; say so if you disagree).

## Threat model
1. **The page's script gains the owner's rights beyond this page.** The bridge carries only state reads and writes for the page the app is showing; the app never takes a page id, route or method from the frame's message; message shape is checked (key and value types, size) before any request.
2. **The frame obtains a secret.** No cookie, form token, key or session-derived value is ever posted into the frame; answers carry only what `/s/` would give. The frame keeps `sandbox allow-scripts` and `connect-src 'none'`; no header or policy changes anywhere.
3. **Another window drives the bridge.** The app accepts messages only where `event.source` is its own frame's window; the frame accepts answers only from `window.parent`.
4. **A key, an agent or a stranger uses the new routes.** Session only; any `Authorization` header refused; a non-owner and an unknown id answer alike; archived pages refuse.
5. **A restricted page leaks through state.** The viewer's `/s/` still answers a restricted page as unknown; only the owner's session reaches its state.
6. **A page's script writes as the owner without the owner acting.** Accepted for this stage and stated in the docs: opening your own page in the app lets that page's script change that page's own data, as an agent with your key already can; it can touch nothing else.
7. **Visitors' rule bypassed.** Guest writes on the public link are unchanged and still follow the owner's checkbox.

## Acceptance criteria
1. In the browser test, the owner opens a board (or a small state page) at `/pages/<id>` in the app: it shows the cards from state, not the "Open the public link" note, and a change made from the page is stored and read back.
2. The same works for a restricted page owned by the session, while its viewer address and `/s/` address still answer as unknown.
3. Workers tests cover every case in Scope and every numbered threat that a test can show; a non-owner and a key are refused on both routes.
4. The frame's and the shell's headers are byte-for-byte unchanged (an existing or new assertion shows it); nothing but state crosses the bridge.
5. No new timer or effect (FDN-027); `npm run build:app`, `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, the new browser test and `scripts/work-check lint` pass.

## Budget / stopping condition
About 80 tool steps. One new browser test, under 15 s. Stop and report if the shim cannot answer a page's `fetch` without a timer, if `by` needs a non-additive migration, or if any policy would have to change.
Review rounds: 2
