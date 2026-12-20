---
id: T-0187
title: A comment bubble opens its thread in a popover beside the bubble, not the sidebar
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-20: "If you click on a bubble could we show the comment thread in a popover rather than in the sidebar? It is confusing when you click a bubble the sidebar opens and then you have to click the button in the header to close the sidebar."

In the app's page view (`workers/api/app/src/routes/page-comments.tsx`), pressing a comment bubble on the page opens the comments sidebar today. Instead it shows that one thread in a popover next to the bubble, and the sidebar stays as it was (closed stays closed, open stays open).

## Scope
- Pressing a bubble shows a popover, drawn by the app over the page frame and anchored at the bubble, holding that thread: its notes, the reply box, and the actions the sidebar gives for a thread (resolve or reopen, "Ask the agent" where the sidebar has it). Reuse the sidebar's thread component and its actions; do not write a second copy of the rules.
- It closes on Escape, on a press outside it, on its close button, and when another bubble is pressed (which opens that thread instead). Focus goes into the popover when it opens and back to a sensible place when it closes. It stays inside the visible page area (flips or shifts near an edge).
- Saving a new comment shows its thread in the popover too, instead of opening the sidebar (the executive's reading of the request; say so in the result).
- Phone width keeps the bottom sheet it has today.
- The sidebar's own button and list work as before; choosing a thread in the sidebar still brings its part into view.
- Where the bubble is comes from the page frame's message. That frame runs the page's own script, so treat every value as untrusted: accept only messages from the live frame's window, only finite numbers, clamp to the frame's box, and never put a string from the frame into the app's page except as text. The popover's content comes from the app's own loaded comments by thread id, not from the frame.
- No `useEffect`, no timers (FDN-027): open and close in event handlers, position during render or with a ref callback, transitions in CSS. A popover component under `components/ui/` in the shadcn style is fine if it needs no effect; say what you used.
- This branch sits on the open pull request for T-0185 (the page stays visible while a note is written). Leave its changes alone; a reply written in the popover must still work with it.
- Out: the chat preview page (`page-preview.html`); the public viewer; the look of bubbles; comment rules in `capabilities.ts`.

## Acceptance criteria
1. Desktop width, sidebar closed: pressing a bubble shows that thread in a popover beside the bubble, and the sidebar stays closed. With the sidebar open, it stays open and the popover still shows.
2. A reply sent from the popover is saved and appears in it; resolve works from it.
3. Escape, an outside press and the close button each close it; pressing another bubble switches to that thread.
4. Saving a new comment shows its thread in the popover; the sidebar does not open.
5. Phone width behaves as before this task.
6. A forged message from the frame (wrong window, non-numbers, huge or negative values, an unknown thread id) opens nothing wrong, moves nothing outside the frame's box and puts no markup in the app.
7. One browser test of the main path (criteria 1 to 3 at one width) in the React browser tests beside the existing comment tests, and existing tests that expected the sidebar to open on a bubble press are updated to the new behaviour, not deleted.
8. `npm run lint:react` and `npm run check` pass; `npx vitest run --project workers` passes; `npm run build:app` after the last source change, THEN the comment browser files (`app-comment-write-react` and the other `*comment*` React files) pass.

## Budget / stopping condition
About 90 tool steps. Stop and report if the popover cannot be placed or closed without an effect or a timer, or if the sidebar's thread component cannot be reused without changing comment rules.
Review rounds: 0
