# T-0103 founder checks: the chat view's height

Your checks in the Claude phone app, after the executive has merged T-0103 and the deploy's smoke has passed. `spectral-chat-preview` and `spectral-comments` must be on for you. Nothing here can be run from this repository.

Record each step as **pass** or **fail**, with what you saw, in a copy of this file (`founder-checks-result.md`). **Never write a page's link in it.**

1. In the **Claude phone app**, ask: "Show me my page Garden plan (test) here." **Pass:** the page's frame is clearly taller than before (about 640 px, nearly a screen on a phone), or a little shorter if Claude states a smaller room for the view; never taller than 640 px.
2. On a page with at least two open comments, press **Resolve** on one. **Pass:** the view gets shorter by about that thread's height; no blank space is left under the comment bar.
3. Press **Resolve** on the rest, then tick **Show resolved** and untick it again. **Pass:** the view shrinks and grows with the list each time, and never leaves a gap.
4. Repeat 1 and 2 in **Claude on the web** (a wide window). **Pass:** the same; no blank space, the page frame is not absurdly tall.
5. Note if Claude scrolls the view's content inside a window of its own instead of resizing it. That is Claude's behaviour, not a failure, but write it down.
