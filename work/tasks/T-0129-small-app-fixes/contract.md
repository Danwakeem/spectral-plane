---
id: T-0129
title: Small fixes in the app from recent reviews
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16: "Can we also swarm sub agents on low hanging fruit in the back log to start clearing things out?" Four small things reviewers noted in the React app.

Read first: `AGENTS.md` (FDN-027: no effect hooks, no timers); `workers/api/DESIGN.md`; the notes named below in each task's `verification.md`.

## Scope
1. **Account → New pages** (T-0124, suggestion 2): the current choice is shown as a disabled button, which reads as unavailable. Show the two choices as a radio group or toggle group in the app's shadcn style, with the current one clearly selected, keyboard reachable, and the same write as today.
2. **The make-public warning** (T-0124, suggestion 3) includes "Anyone you let edit it changes what they see." Nobody else can edit a page until sharing is built: remove that sentence for now, leaving the rest of the warning.
3. **Comments view, Escape while picking** (T-0121 note): once focus is inside the page's frame, Escape does not cancel picking a part. Make Escape cancel it from there too, through the message channel the frame's script already uses if it has one. Do not loosen the frame's sandbox or any policy; if it cannot be done within them, leave it and say why.
4. **Comments view, the size bound** (T-0121 note): a note or request past the size bound shows a generic message. Say what happened and what to do (shorten the note), in the app's words.
- Tests in `workers/view/browser-test/` for each change that a person can see or do. Update `workers/api/README.md` only where it describes these.
- Out of scope: the page that grabs focus and scrolls the app on a phone; anything in `packages/core`, the store, the viewer, sign-in pages, governance files.

## Acceptance criteria
1. Each of the four is done and tested in Chromium, or left with the reason in `result.md`.
2. No policy, sandbox attribute, header or `/_api/` rule changes.
3. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `npm run test:browser` and `scripts/work-check lint` pass.
4. `result.md`: what changed, screenshots' paths under the task's scratch folder (New pages card, wide and phone), and the founder's steps.

## Budget / stopping condition
About 150 tool steps. Stop and report if any item needs a policy or sandbox change.
Review rounds: 1
