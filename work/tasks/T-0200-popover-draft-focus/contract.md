---
id: T-0200
title: Comment popover: Escape keeps a typed reply, focus returns to the bubble or a control
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Three notes from the independent review of T-0198 (`work/tasks/T-0198-popover-followups/verification.md`, N1 to N3). The first loses a person's words: with a reply typed in a thread's popover, Escape closes the popover and the text is gone without a question.

## Scope
In `workers/api/app/src/routes/page-comments.tsx`, `workers/api/app/src/lib/comment-view.ts` and, only if needed, `workers/api/src/page-comments-lib.js`:
1. N1: Escape (and an outside press) with text in the popover's reply box does not lose it. Choose the simplest rule that fits the scroll rule of T-0198 (the popover stays open while a reply has text) and say in the result what you chose: for example the first Escape with text keeps the popover open, or the draft is kept for that thread and shown again when its bubble is opened. The close button may close; say what happens to the draft then.
2. N2: after **Send reply** or **Cancel** in the popover, focus is on a sensible control (the reply box if the popover stays open, otherwise the page frame or the Comments toggle), never `<body>`.
3. N3: after Escape closes a popover opened from a bubble, focus goes to that bubble inside the frame if the frame can take it (a message to the frame that focuses the bubble's own element, by the thread id the app already holds, never by a selector or text from the message), otherwise the frame as today.
- No `useEffect`, no timers (FDN-027). The frame's message handling accepts only what it does today plus the one new message; a hostile page gains nothing new. Phone width unchanged.

## Acceptance criteria
1. Desktop: type a reply in a popover, press Escape: the text is not lost (by the rule you state). With no text, Escape closes as today.
2. After Send reply and after Cancel, `document.activeElement` is not `<body>`.
3. After Escape on a popover opened from a bubble, focus is on that bubble in the frame (or the frame, if you show the bubble cannot take it).
4. Assertions for 1 to 3 added to the existing popover test in `workers/view/browser-test/app-comments-react.test.mjs` (one test, one width), without real waits.
5. `npm run lint:react`, `npm run check`, `npx vitest run --project workers` pass; `npm run build:app` after the last source change, THEN every browser file that opens a popover or writes a comment passes: `app-comments-react`, `app-comment-write-react`, `page-view-react`, `page-invites-react`.

## Budget / stopping condition
About 70 tool steps. Stop and report if any item needs an effect or a timer.
Review rounds: 0
