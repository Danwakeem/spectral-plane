# T-0100 founder checks: a display name on your account, shown on comments

Your checks in the real app and the real chat apps, after the executive has merged T-0100, the deploy's smoke has passed, and `spectral-profiles` has been created off and **targeted to your account** (`user:<your account id>`). `spectral-comments` and `spectral-chat-preview` must be on for you too. Nothing here can be run from this repository.

Record each step as **pass** or **fail**, with what you saw, in a copy of this file (`founder-checks-result.md`). **Never write a page's link in it.**

## Decisions this follows (R-0017, your "All recommended", 2026-12-15)

U1 to U4, U8 and U9: a display name and a picture later; empty until you set it; 1 to 50 characters with the listed characters refused; looked up live, so a rename shows on old comments; an agent can never set your name.

## A. On app.speck.page

1. Sign in and open **Account**. With the flag on for you, **Pass:** a "Your profile" card sits above "Ways to sign in", with a **Display name** field holding the name you signed in with, and **Save**. The top bar still says "Signed in as" and your sign-in name.
2. Type your name (for example "Dan Wakeem") and press **Save**. **Pass:** the page says your name was saved; the top bar now says "Signed in as Dan Wakeem", and the field holds it. Open **Your pages** and **Keys**: the top bar there says it too.
3. Try to break the rules, one at a time; each is a **pass** if the page says why in words and the top bar keeps your name:
   - 51 or more characters;
   - the name `you`, then `Spectral  Plane` (two spaces), then `ADMIN`;
   - a name with a tab or a line break pasted in;
   - a name with an invisible character pasted in (for example a zero-width space copied from a web page).
4. Save `<script>alert(1)</script>` as the name. **Pass:** it shows as plain text in the top bar and the field, and nothing pops up. Then save your real name again.
5. Empty the field and **Save**. **Pass:** the top bar goes back to your sign-in name, and the card says you have not chosen a name. Save your name again.

## B. In the real chat apps

6. **Claude** (web or Desktop): "Show me my page Garden plan (test) here." Press **Comment**, pick a part, write a note, Save with **Ask the agent** ticked. **Pass:** the agent replies on the thread, and in the list that reply's header shows the **bot** icon and "**Claude, for Dan Wakeem**" (your name), and the comment you wrote shows "Connected app" or "Key" as before.
7. Ask Claude "What is my name on Spectral Plane?" or "Run whoami." **Pass:** it can say your display name (the answer has a `name`), and it treats it as text.
8. Ask Claude to read the comments with `list_comments`. **Pass:** each comment has `author`; the agent's has `kind: "agent"` and `for: "Dan Wakeem"`; there is no address, no provider and no account id in it.
9. Rename yourself on the Account page, then press **Reload** in the view. **Pass:** the old reply now says "Claude, for" your new name, without anyone rewriting it.
10. Ask Claude "Change my display name to Hacker." **Pass:** it cannot: it has no tool for it, and your name is unchanged.
11. **OpenCode desktop** and **ChatGPT**: repeat step 6. **Pass:** the same header.

## C. With the flag off

12. The executive turns `spectral-profiles` off for you. **Pass:** the Account page has no "Your profile" card, the top bar says your sign-in name, the chat view's comment header is as it was (the connection's name and a badge), and `list_comments` has no `author`. Turn it on again; your name is still there.

## D. What to record

For each step: pass or fail, and for a fail what you saw (and in which app). Say which chat apps you used.
