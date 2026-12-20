---
id: T-0196
title: Bulk actions on the pages list send one request, not one per page
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Backlog note from the T-0183 review, which the founder asked on 2026-12-20 to have picked up: bulk actions on the pages list (archive, restore, move to a folder, make public or private, and whatever else the bulk bar offers) send one request per selected page, which is slow for large selections. Send one request for the whole selection.

## Scope
- A capability in `packages/core/src/capabilities.ts` (AP-009: the only place that validates and authorizes) that applies one bulk action to a list of page ids for the signed-in person, by calling the same single-page rules for each id, so a bulk action can never do what the single action would refuse. It answers per page (done or the reason refused), so the screen can say "N pages archived" and name what was refused, as it does today. A sensible upper limit on the list length (say what you chose), refused cleanly above it.
- One session-only `/_api/` route in `workers/api/src/app-react.ts` over that capability; the app's bulk bar uses it. The existing single-page routes stay.
- Not an MCP tool or a key route: this is for the app only. Say so in `workers/api/README.md`.
- No `useEffect`, no timers (FDN-027). Keep the notices and the selection behaviour the screen has today, including the phone case.

## Threat model
- A person passes ids of pages they do not own, pages shared with them as viewer or editor, taken-down pages, unknown ids, duplicates, or a huge list. Each id is authorized exactly as the single action is; one refused id never stops or leaks anything about the others beyond what the single action's answer already says (a page the person cannot see answers as unknown).
- Take-down is a boundary: a bulk restore or "make public" must not put back or expose a page that take-down or the single action would refuse.
- Cross-site requests: the route follows the same session and origin checks as the other `/_api/` writes.
- Partial failure: storage fails midway. Say what state is left and what the screen shows; no page ends in a state the single action could not produce.

## Acceptance criteria
1. Selecting several pages and pressing a bulk action sends one request and the list ends as it does today, with the same notices.
2. Workers tests (`workers/api/test/app-*.test.ts`): mixed lists (own, not own, viewer, editor, taken down, unknown, duplicate) answer per page as the single action would; over the limit is refused; no session is refused; a cross-origin write is refused.
3. The existing bulk browser test (`workers/view/browser-test/bulk-react.test.mjs`) passes, with one assertion added that a bulk action made one request.
4. `npm run lint:react`, `npm run check`, `npx vitest run --project workers` pass; `npm run build:app` after the last source change, THEN `bulk-react`, `folders-react`, `app-react` browser files pass.
5. `workers/api/README.md` documents the route.

## Budget / stopping condition
About 100 tool steps. Stop and report if one request cannot keep the single action's rules for every page.
Review rounds: 1
