---
task: T-0264
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 9c418417e8755223cc428a8925dddad7637281d1
verdict: pass
---

# T-0264 verification

## Blocking findings

None. Every acceptance criterion holds in use, no existing behaviour broke, and the three boundaries are untouched.

## Suggestions (none needs another round)

The first three are worth doing before the founder tries it.

1. **The box loses focus at every send.** On a laptop the focus was on the page body after each reply, and it took 14 presses of Tab to get back to the box. A click fixes it, but a chat is many messages. Making the box `readOnly` while the turn runs, instead of `disabled`, should keep the focus; the send button can stay disabled, and `send` already ignores a second send.
2. **The person's words are drawn twice for a moment at the end of every turn.** The socket brings the reply before the `POST` answers. Then the last message is the assistant's, so `unheard` in `assistant.tsx` draws the pending words again, under the reply. With the `POST` answer held back 300 ms, the duplicate showed for 320 ms, and it is in the live log, so a screen reader may read it. Compare with the last message that is the person's, or end the pending state when the reply arrives.
3. **A lost answer invites a second send.** If the connection drops during a turn (likely when a phone is locked), the words go back in the box with "No answer came back. Reload the page and look before you send it again.", even when the socket has already shown the reply above it. The words are right, but sending again makes the change twice. When the socket or a new history holds those words and a reply, clear the warning and the box.
4. **Enter that ends a Japanese or Chinese composition in Safari would send.** `isComposing` is checked and works. Safari sends that Enter after the composition, with `keyCode` 229 and `isComposing` false; a made-up event of that shape did send. Also check `keyCode === 229`. Not tried in Safari.
5. If removing a chat's row fails, the sockets have already been closed as "deleted". An open window then says "This chat was deleted." until a reload, though the chat is still listed. Found by reading; it needs a D1 failure.
6. The limit's words ("that is too long; say it in at most 2000 characters") start with a small letter, unlike the others. They come from T-0257.
7. The `!this.gone` on the `chat_made` write can be removed with every test passing. It is only a second guard: a turn whose chat is gone returns no page record, except in the moment after its last check.

## What I checked

**Who sees it.** The session field and the six chat capabilities use one function, `assistantRefusal`. An ordinary account's session answer has only `name`, `picture` and `csrf`, in the same order as before; the code adds nothing else to it. The field holds only template ids and our own words. For an ordinary account at 390 px, `/assistant`, `/assistant/new` and `/assistant/<uuid>` showed the not-available words, with no request to `/_api/agent/`.

**The addresses.** `HOP_ADDRESSES` only makes the browser ask for the same address again, so that the session cookie is sent. It is not a list of places to return to after sign-in, and it takes no target from the request. The new pattern is anchored: `/assistant/..%2fx`, `/assistant//evil.com`, `//evil.com/assistant` and a 6,000-character id each answered 404 and stayed on our host. A signed-out visitor goes to `/`.

**The delete.**
- `clear(true)` runs only after `deleteChat` returns. The object is named from the session's own account and a chat that account owns, so another account cannot reach it.
- If the row's removal fails, the messages are already cleared and the chat is still listed and can be deleted again. That was so before.
- If the second clear fails, the answer is an error, but the first clear has already removed the messages, and trying again answers "not found", which the screen treats as deleted.
- A turn in the middle of its model call when the row goes stores nothing. Its reservation is settled as usual, because the settling is part of the call, not of the chat. It normally makes no page either, as the chat is checked after the model answers. If the page was already being written, it is the person's and stays.
- The `gone` flag does not survive an eviction, and does not need to: the turn dies with the object, and a new turn finds no row.

**Mutations.** All four that `result.md` lists fail tests: a plain frame taken as a turn (1 test), `onlyPrivate` removed (1), the second clear removed (2), the `gone` flag removed (1). Making the session field ignore the rule also fails a test.

**The screen in Chromium**, with my own test and stand-in, at 390 px and 1280 px:
- A tapped suggestion fills the box, focuses it and sends nothing.
- Shift+Enter adds a line, Enter sends, and a composing Enter does not.
- The working line shows and the box is disabled. The reply's button opens the app's page view, and Back returns to the chat.
- After a reload and in a long chat, the newest message is in view.
- A second window received messages with no reload and ended with the same messages. There was no breach of the content security policy.
- Too long, a `409`, the ten-page cap, a past date and a failed model call all show as words. The first two leave the draft in the box. The other three are replies in the chat, with the sent words above them.
- `<img onerror>` in a message and a title showed as text and did not run.
- A draft survives a visit to another chat. A turn goes on if the person leaves for Pages, and does not pull them back.
- Delete works by keyboard, and the dialog starts on Cancel. Another open window says the chat was deleted. The page stays under Pages. Deleting during a turn is refused in words.
- The phone menu still has Pages, Browse, Access and Account. Dark and arcade look right.

**The store.** The snapshot is one object, replaced only on a change. After opening ten chats in turn, one socket was open and nine were closing; on Pages, none was open. A message missed while the socket was closed arrived when the tab was next shown, in the same order as in the other window. A refused socket tried once, then once for each time the tab was shown, with no loop, and sending still worked. Messages were not stored twice.

**No effects, no timers.** My own search of the app and the object's code finds none, and no `dangerouslySetInnerHTML`.

**Suggestions.** Nine, one for each template, required by the type. Sent through the stand-in, each made a page from its own template (the template's example data, with its years moved forward). None holds a link or a past date.

**Existing behaviour.** In the tests, only a comment and an import line changed; everything else is added. The README's correction about what a send answers is right: this message and the reply. Caps, guards, the model call, the object's name, the lockfile and the Wrangler config are unchanged.

## Runs (scratch clone)

| Check | Result |
| --- | --- |
| `build:app`, `check`, `lint:react` | exit 0 |
| workers / view / smoke projects | 2042 / 517 / 55 passed, exit 0 |
| `scripts/deploy-guard`; its test | ok; 723 passed, exit 0 |
| `assistant-react`, twice | 2 passed each time, exit 0, about 11 s |
| `app-react`, `access-account-react`, `folders-react`, `sign-in` (5 files matched) | 54 passed, exit 0 |

## Not checked

The real model's answers to the suggestions; the socket on `https://app.speck.page` (`wss:`); Safari, a real phone and a screen reader; an eviction during a delete (read, not run). No model, Cloudflare API or other outside service was called, apart from installing packages.
