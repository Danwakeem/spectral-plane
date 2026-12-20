---
id: T-0197
title: Escape cancels picking in the chat preview; the board's in-app prompt uses the page's current title
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Two small notes on the founder's backlog, which the founder asked on 2026-12-20 to have picked up.
1. In the page shown inside a chat (`workers/api/src/page-preview.html`), Escape should cancel picking a part to comment on, as it does in the app's page view.
2. After a board copy is renamed, the "How it works" prompt the board shows inside the app still says the title "Board". It should name the page's current title. The page id in it is already right.

## Scope
- Item 1: Escape while picking, with focus in the preview page or inside the framed page, cancels picking and returns focus sensibly. Prefer a change in `page-preview.html`; another task (T-0187) is changing `workers/api/src/page-comments-lib.js` and the app's page view right now, so touch the library only if there is no other way, and then as little as possible. No timers (FDN-027).
- Item 2: `packages/core/src/templates/board.ts` (and the copies `work/board/page.js`, `work/board/page.html` if they carry the same prompt): the prompt takes the title the app gives the page (find how the page learns its id inside the app and whether the title comes the same way; if the app must pass it, add it to the same message the id comes by, as text only). At the public address the prompt is unchanged. A title is untrusted text: it goes into the prompt with `textContent`, never as HTML.
- The founder's own live board page is not changed by this task (the executive revises it); only the template and the repository copies.
- Out: the chat preview's board prompt naming the page id (a separate backlog card: the preview cannot know it).

## Acceptance criteria
1. Chat preview: start picking, press Escape: picking ends, nothing is selected, and the Comment control can be used again. One assertion added to the existing browser test of the preview's comments.
2. Board template inside the app: a copy renamed to another title shows that title in its "How it works" prompt; a title with markup in it shows as text. One assertion in the existing browser test that covers the board template in the app (`browse-react` or the one that opens a board in the page view).
3. `npm run lint:react`, `npm run check`, `npx vitest run --project workers` pass; `npm run build:app` after the last source change, THEN the browser files you changed pass.
4. README lines that describe either behaviour are accurate.

## Budget / stopping condition
About 80 tool steps. Stop and report if item 2 needs the app to hand the page anything other than its title, or item 1 cannot be done without a timer.
Review rounds: 0
