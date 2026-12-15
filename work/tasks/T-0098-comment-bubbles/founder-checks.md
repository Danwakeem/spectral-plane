# T-0098 founder checks: comment bubbles on the page

Your checks in a real chat app, after the executive has merged T-0098 and the deploy's smoke has passed. `spectral-chat-preview` and `spectral-comments` must be on for you. Record each step as **pass** or **fail**, with what you saw, in a copy of this file (`founder-checks-result.md`). **Never write a page's link in it.**

## Before you start (the executive does these)

1. Use the Garden plan (test) page of the T-0095 checks, with comments on the heading and on a paragraph, one of them resolved. If it has none, leave two comments first (T-0095 step 3).
2. Revise the page once so that a section is added at the top and the heading text is changed a little, keeping every `id`.

## Check in Claude, ChatGPT or OpenCode desktop

1. Ask: "Show me my page Garden plan (test) here." **Pass:** the page shows with **no bubbles**, and the comment bar has **Show bubbles** (unticked) beside "N open" and **Show resolved**.
2. Tick **Show bubbles**. **Pass:** a numbered round bubble appears on each part you commented on, near where you clicked, and the numbers are the comment numbers in the list. The resolved comment has none until you tick **Show resolved**; then it appears drawn differently (hollow, dashed). A comment on the whole page has no bubble.
3. Scroll the page, and turn the phone or narrow the window if you can. **Pass:** each bubble stays on its part.
4. Press a bubble. **Pass:** its comment in the list is highlighted and the list scrolls to it. Nothing is sent to the chat.
5. In the list, press **Show on page** on another comment. **Pass:** the page scrolls to its part and the part lights up for a moment, then the light fades.
6. Untick **Show bubbles**. **Pass:** every bubble goes; the list is as before.
7. Press **Comment** (picking) while bubbles are on, and click a part that has a bubble. **Pass:** the part is picked; the bubble does not catch the click.
8. After the revision in "before you start": press **Reload**. **Pass:** the bubbles are on the same parts as before (a part kept its `id`). A comment whose part is gone says **Not on this version** and has no bubble.
9. The hostile page (T-0095 step 8): tick **Show bubbles** on it. **Pass:** nothing happens in the chat: no prompt, no message, no new comment.

## What a failure means

- **A bubble on the wrong part, or off its part after a scroll or a change of width:** record the app, the width and what the part is; not a security failure.
- **A message or prompt in step 4, 5 or 9:** the page reached the chat through the bubbles. Stop and tell the executive, who turns `spectral-comments` off.
- **No bubbles at all:** the chat app may have dropped the interface's messages to the page's frame; the list still works. Record the app.
