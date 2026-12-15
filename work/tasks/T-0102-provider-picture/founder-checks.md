# T-0102 founder checks: your picture from GitHub or Google

Your checks in the real app and the real chat apps, after the executive has merged T-0102 and the deploy's smoke has passed, with `spectral-profiles` still **targeted to your account** (`user:<your account id>`). `spectral-comments` and `spectral-chat-preview` must be on for you too. Nothing here can be run from this repository.

Record each step as **pass** or **fail**, with what you saw, in a copy of this file (`founder-checks-result.md`). **Never write a page's link in it.**

## Decisions this follows (R-0017, your "All recommended", 2026-12-15)

U5 a: the picture comes from the provider you sign in with, copied once when you press the button. U6 a: it is served only to you, on the app, and the app's policy gains `img-src 'self'` for it. Never on a published page.

## A. On app.speck.page

1. **Sign in again** (sign out, then Continue with GitHub), so that GitHub's picture address is kept. Open **Account**. **Pass:** the "Your profile" card shows a round mark with your initials, a **Use the picture from GitHub** button, and no **Remove picture**.
2. Press **Use the picture from GitHub**. **Pass:** the page says your picture was saved, and your GitHub picture shows in a circle at the top of the card, with **Remove picture** beside it. Reload: it is still there.
3. If you also have Google as a way: press **Use the picture from Google**. **Pass:** the picture changes to Google's. (Skip if you have no Google way.)
4. Press **Remove picture**. **Pass:** the picture is gone, your initials are back, and the page says it was removed. Press **Use the picture from GitHub** again to keep one for the next steps.
5. Sign out and open the picture's address directly if you copied it (right-click the picture, copy the image address, paste it in a private window). **Pass:** "There is nothing at this address", not your face.

## B. In the real chat apps

6. **Claude phone app** (or web or Desktop): ask "Show me my page Garden plan (test) here." Press **Comment**, pick a part, write a note and **Save** (this types the comment in the chat view). **Pass:** the comment's header shows your picture (the same face as on the Account page) with your name. If it shows your initials instead, record it as a **fail** and say which app: that app may not allow images in its interface, which is the known fallback and tells us something.
7. Ask Claude to read the comments with `list_comments`. **Pass:** nothing in the answer is a picture, an image address or a provider; there is an `author` with your name and an opaque `key`.
8. Press **Remove picture** on the Account page, then **Reload** in the chat view. **Pass:** your initials replace the picture.
9. **OpenCode desktop** and **ChatGPT**: repeat step 6. **Pass or fail** for each, and say what you saw. (A fail here that shows initials is not a defect of ours if that app blocks images.)

Note: T-0101 has landed, so a comment you type in the chat view and press **Save** on reads as yours ("Dana · in Claude") and now shows your picture beside it, the same face as on the Account page. A comment the model writes itself ("Claude, for Dana", with the bot icon) never shows a picture. If your own comment shows the bot icon, say so and stop.

## C. With the flag off

10. The executive turns `spectral-profiles` off for you. **Pass:** the Account page has no "Your profile" card or picture, the picture's address answers "There is nothing at this address", and the chat view shows no picture. Turn it on again; your picture is still stored.

## D. What to record

For each step: pass or fail, and for a fail what you saw (and in which app). Say which chat apps you used.
