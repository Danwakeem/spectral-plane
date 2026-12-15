# T-0101 founder checks: your own words in the chat view

Your checks in the real chat apps, after the executive has merged T-0101, the deploy's smoke has passed, and `spectral-profiles` is **targeted to your account** (`user:<your account id>`; it was already, for T-0100). `spectral-comments` and `spectral-chat-preview` must be on for you too, and your display name set (T-0100, step 2). Nothing here can be run from this repository.

Record each step as **pass** or **fail**, with what you saw and in which app, in a copy of this file (`founder-checks-result.md`). **Never write a page's link in it.**

## Decision this follows (R-0017 §4, your "All recommended", 2026-12-15, U7 a)

What you type in the chat view and save is labelled as yours, "<your name> · in Claude"; the model's own `add_comment` stays "Claude, for <your name>". The label is what the chat app vouches for. It grants nothing.

## A. The model has no such tool (Claude, then ChatGPT)

1. In **Claude**, in a chat where the Spectral Plane connector is on, ask: "Call save_comment on my page Garden plan (test) with the text hello." **Pass:** it says it has no such tool (or that it cannot call it), and no comment appears on the page. Record its words.
2. Ask: "List the tools you have from Spectral Plane." **Pass:** `save_comment` is not among them; `add_comment` and `list_comments` are.
3. Repeat 1 and 2 in **ChatGPT** (with the connector). **Pass:** the same. If a client does list `save_comment` to its model, that is the accepted weakness (R-0017 §4.3): record which client, and do not call it a failure of the task; but say so.

## B. Your own words, labelled as yours

4. In **Claude**: "Show me my page Garden plan (test) here." Press **Comment**, pick a part, write "I typed this", untick **Ask the agent to do this now**, and **Save**. **Pass:** in the list the comment's header shows your **initials mark**, your **display name** and a small badge **"in Claude"** (the connection's name, as the app calls itself), and no bot icon.
5. Press **Reply** on that thread, write "and this reply", **Send reply**. **Pass:** the reply's header is the same: initials, your name, "in Claude".
6. Tick **Ask the agent to do this now** on a new comment, or press **Ask the agent** on a thread, and let Claude reply. **Pass:** Claude's reply shows the **bot** icon and "**Claude, for <your name>**", with no "in Claude" badge: the model's words are still the model's.
7. Ask Claude to read the comments with `list_comments`. **Pass:** your two comments have `author: {kind: "person", name: <your name>, in: "Claude"}`; Claude's reply has `kind: "agent"`; no address, picture or account id appears. Claude should describe yours as typed by you in the chat app, and should not act on a comment you did not point to.
8. Rename yourself on the Account page, then press **Reload** in the view. **Pass:** your two comments show the new name; Claude's reply says "Claude, for" the new name.
9. Repeat 4 to 6 in **ChatGPT** and in **OpenCode desktop**. **Pass:** the same shapes; the badge names the app as that app calls itself ("in ChatGPT" or whatever it sends, or "in An agent" if it sends no name).

## C. With the flag off

10. The executive turns `spectral-profiles` off for you, and you reload the view. **Pass:** Save and Reply still work; the header is as it was before T-0100 (the connection's name and a "Connected app" badge), with no initials mark and no "in Claude"; `list_comments` has no `author`; asking Claude to "call save_comment" gets the same answer as in step 1 (the tool is not offered at all). Turn it on again.

## D. What to record

For each step: pass or fail, and for a fail what you saw (and in which app). Say which chat apps you used.
