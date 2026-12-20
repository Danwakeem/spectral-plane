---
id: T-0198
title: Comment popover follow-ups: closes when the page scrolls, returns focus, ignores bubbles under a dialog, caps the reported box
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
The four suggestions from the independent review of T-0187 (`work/tasks/T-0187-bubble-popover/verification.md`, S1 to S4). The first is one a person meets in normal use: scroll the page with a thread's popover open and the popover stays where it was, pointing at nothing.

## Scope
In `workers/api/app/src/routes/page-comments.tsx`, `workers/api/app/src/lib/comment-view.ts` and, only if needed, `workers/api/src/page-comments-lib.js`:
1. S4: when the page inside the frame scrolls (the frame already reports `speckScroll`), an open popover closes. A draft reply in it is not lost silently: if a reply has text in it, keep the popover open instead (say in the result what you chose and why), or carry the draft to where the person can find it.
2. S3: on close (Escape, close button, outside press), focus returns to a sensible control: the page frame if the bubble was pressed there, otherwise the Comments toggle. Never to `<body>`.
3. S2: while a modal dialog of the app is open (Sharing, confirmations), bubble messages from the frame are ignored, so a page's script cannot pull focus out of the dialog.
4. S1: `acceptRect` caps the reported width and height at a bubble's plausible size (say the numbers), so a forged tall box cannot push the popover off the window or squash it.
5. Correct the sentence in T-0187's `result.md`? No: task records of a finished task are not edited. Say in this task's result that Radix does not restore focus here and what does.
- No `useEffect`, no timers (FDN-027). This branch sits on the open pull request for T-0187; leave the rest of it alone. Phone width unchanged.

## Acceptance criteria
1. Desktop: open a popover, scroll the page: it closes (or stays, with the stated rule, when a reply has text). Opening another bubble afterwards works.
2. After Escape, focus is on the page frame or the Comments toggle, not `<body>`.
3. With the Sharing dialog open, a forged `speckBubble` from the frame opens nothing and focus stays in the dialog.
4. A forged box as tall or wide as the frame yields a popover fully inside the window at its normal size.
5. Assertions for 1 to 4 added to the existing popover test in `workers/view/browser-test/app-comments-react.test.mjs` (one test, one width), without real waits.
6. `npm run lint:react`, `npm run check`, `npx vitest run --project workers` pass; `npm run build:app` after the last source change, THEN `app-comments-react`, `app-comment-write-react`, `page-view-react` browser files pass.

## Budget / stopping condition
About 70 tool steps. Stop and report if any item needs an effect or a timer.
Review rounds: 0
