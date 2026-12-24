---
id: T-0265
title: "Assistant chat: keep focus, no doubled words, a lost answer that arrived"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0265: assistant chat polish

## Objective

Fix the four things T-0264's review found in the chat screen (`work/tasks/T-0264-chat-screen/verification.md`, suggestions 1 to 4 and the minor list) before the founder uses it much. Only the React screen and its store change (`workers/api/app/src/routes/assistant.tsx`, `app/src/lib/chat-store.ts`); no server change except the one wording fix.

## Scope

1. **Focus stays in the box.** After a send and after the reply, keyboard focus is in the box, so the next message can be typed at once. The box must still not accept a second send while a turn runs (for example read-only in place of disabled, with the state announced).
2. **No doubled words.** When the socket brings the turn's messages before the `POST` answers, the person's pending words are not drawn a second time.
3. **A lost answer that arrived.** If the `POST` fails or is cut but the socket (or the next read) shows the reply to those words, the warning is cleared and the words are not put back in the box. If no reply is known, today's behaviour stays (words back in the box, with the warning).
4. **Composition Enter.** The Enter that ends an input-method composition never sends, including the shape Safari reports (`keyCode` 229).
5. Minor: the too-long refusal starts with a capital letter; if removing a chat fails, open windows do not say "This chat was deleted."
6. No effects, no timers (FDN-027).

## Acceptance criteria

1. In the existing browser test file for the assistant (extend it; no new file): after a send and its reply, the box is the focused element; with the `POST` answer held back until after the socket's messages, the person's words appear once at every observed moment; with the `POST` aborted after the turn ran, the reply shows, no warning shows and the box is empty. Exit code 0, twice.
2. A composition Enter (both shapes) does not send: shown by a browser assertion or a small unit test of the key handler, whichever is simpler.
3. `npm run check`, `npm run lint:react`, `npx vitest run --project workers` pass; no existing assertion changed; added browser time under 10 s.

## Budget / stopping condition

Stop and report if any fix needs an effect or a timer, or a change to the routes or the object.

Review rounds: 2
