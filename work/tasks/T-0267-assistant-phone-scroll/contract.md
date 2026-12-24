---
id: T-0267
title: "Assistant: on a phone only the messages scroll; say what a change can and cannot do"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

# T-0267: assistant on a phone, and an honest "changed" reply

## Objective

Two things from the founder's first real use of the assistant on a phone (2026-12-24, iPhone Safari, dark scheme):

1. **The page itself scrolls.** On the chat view the whole page overflows vertically (a page scrollbar shows, and the chat card is taller than the screen). The founder: "The only thing that should scroll there is the assistant message view."
2. **"I changed the page." when nothing they asked for changed.** They asked a Quiz page to "only show one question at a time". A template cannot change how it behaves, only what it holds; the model returned the same or similar data, the page was revised, and the reply said "I changed the page." twice. The reply must not claim more than happened.

## Scope

1. **Layout** (`workers/api/app/src/routes/assistant.tsx` and, only if needed, the layout's handling of this route): on a phone the chat view fills the visible screen below the top bar exactly — the title row and the box stay put, the message list is the only scroller, and the page does not scroll. Use the dynamic viewport height (`dvh`) so Safari's collapsing bars and the on-screen keyboard do not push the box off screen; respect the bottom safe area. The chat list view and the start screen may scroll as a page when they are longer than the screen (the start screen's suggestions must stay reachable with the box visible — decide and say which part scrolls). On a wide screen nothing regresses: the chat card fits the window and only the message list scrolls there too. No effects, no timers (FDN-027); CSS only if possible.
2. **Reply wording** (where the turn writes its replies; `packages/core` or `workers/api/src/agent-chat.ts`):
   - When a revise turn's new data is the same as the stored data (compare the validated data, not the model's text), revise nothing and reply that nothing changed, with what can be changed: "I did not change anything. I can change what the page says (its words, items, dates), not how it works or looks." No new version is made.
   - When the data did change, the reply says so without overclaiming: "I changed what the page says." followed, as today, by anything a guard dropped. Keep the link.
   - The first reply of a chat (page made) gains one short sentence that later messages change what the page says.
   The model call for the turn is still made and counted as today; no second call, no new prompt wording beyond one sentence telling the model to return the data unchanged when the request is not about the page's content (if you add that sentence, keep the prompt within the byte bound T-0257 pins, and say so).
3. Docs: `workers/api/README.md` where the replies are listed, if they are.

Out of scope: templates that behave differently (a one-question-at-a-time quiz is a template change, noted for the founder), free HTML, streaming, the sidebar.

## Acceptance criteria

1. Browser test (extend `workers/view/browser-test/assistant-react.test.mjs`; one phone-sized viewport, 390 by 844): on a chat with enough messages to overflow, `document.scrollingElement.scrollHeight` equals its `clientHeight` (the page does not scroll), the message list's `scrollHeight` is greater than its `clientHeight` (it does), and the box's bottom edge is inside the viewport. Exit code 0, twice. Added time under 5 s.
2. Workers tests: a revise turn whose data is unchanged makes no new version, replies with the nothing-changed words, and its model call is still reserved and settled; a revise turn with changed data replies with the new words; the first reply holds the new sentence. Existing assertions on the old reply strings may be updated to the new strings (list each).
3. Screenshots for the founder (untracked, in the task folder's `shots/`): phone chat with many messages in dark scheme, with the box visible at the bottom; phone start screen; wide chat.
4. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, the `assistant-react` and `app-react` browser files pass.

## Budget / stopping condition

Stop and report if the layout cannot be done without an effect or a timer, or if comparing the data needs a change to how templates validate.

Review rounds: 2
