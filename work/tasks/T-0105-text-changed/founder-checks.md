# T-0105 founder checks: a comment stays on its part when its text changed

Your checks in a real chat app, after the executive has merged T-0105 and the deploy's smoke has passed. Record each step as **pass** or **fail**, with what you saw, in a copy of this file (`founder-checks-result.md`). **Never write a page's link in it.**

## Check on your ChatGPT thread (and once in Claude or OpenCode)

1. Open the page whose comment "Can you make this shorter?" showed "Not on this version" after the agent rewrote the paragraph in version 2. Press **Reload**. **Pass:** the thread now shows a dashed **Text changed since** label (not "Not on this version"), still shows the old text under "as recorded", and has **Show on page**.
2. Tick **Show bubbles**. **Pass:** the thread has a **grey** bubble on the rewritten paragraph; threads on parts that did not change keep the blue bubble.
3. Hover (or long-press) the label. **Pass:** its text says the part is in the same place but its text is not what the comment was written on.
4. Press **Show on page**. **Pass:** the page scrolls to the paragraph and lights it up.
5. Press **Ask the agent** on it. **Pass:** the message quotes the old text between « and » and names this one comment.
6. Ask the agent to add a new paragraph above that one, and also to reword the commented paragraph, and revise again. **Pass:** the thread is **not** put on the new paragraph: it says "Not on this version" (or, if the commented paragraph was not reworded, follows its old text). Known wrong answer you may meet, and should record: a list of identical short items (for example many "Done") where the commented item is deleted; the next identical item then gets the comment, labelled.

## What a failure means

- **The label on a paragraph that is a different one from the one you commented on:** record the app and what both paragraphs say; this is the wrong-match case the contract forbids.
- **Still "Not on this version" for a plain rewrite in place:** record whether the paragraph was long, whether the neighbouring paragraphs also changed in that version (the rule then refuses on purpose), and whether the heading above it changed.
