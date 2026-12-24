---
task: T-0265
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: d9f6c4cb9508dab05f1cd5e0c21e9c9c49dbaa20
verdict: pass
---

# T-0265 verification

## Blocking findings

None. The acceptance criteria hold in use, nothing that worked before broke, and no boundary is touched.

## Suggestions (none needs another round)

1. **A double click on Send still loses the focus.** The first click sends and puts the focus in the box. The second lands on the button, by then disabled, and the browser moves the focus to the page body, where it stays after the reply. Only one message is sent. A single click and Enter are right. Leaving the button enabled to the browser (`aria-disabled`) while a turn runs would fix it, as `send` already ignores a second send.
2. **The same words sent again while the first turn runs** (the edge `result.md` names). The connection is lost, the words come back, and the person presses Enter again. The server refuses with "The assistant is still working on your last message. Try again in a moment." The first reply then arrives, but that warning and the words stay in the box. A third Enter runs the change a second time: one more model call and one more version of the same page, never a second page. The reply is in view above the box. This happens only if the first words had already come over the socket. Keeping the first send's record when the second is refused as busy would clear it.
3. **A small window for taking the focus.** On a new chat's first send, whether the person has moved the focus is checked just before the new address loads. If they move it with the keyboard during that load, the new box takes it back. I held the load open to see it; normally it is very short. Focus moved earlier, while the chat is being made, is left alone.
4. What is typed while the box is read-only is dropped with no sign except the dimmed box. That is what the contract asked for, and the disabled box did the same.

## What I checked

In Chromium against the local Workers, with my own test and a stand-in model that can be slow, signed in as the operator.

**Focus.** With one click on Send on a new chat, and with Enter on an existing one, the box has the focus during the turn and after the reply, and the next message can be typed at once. During the turn, typing, Enter and submitting the form changed nothing and sent nothing. Focus moved to "New chat" during a turn stayed there. The delete dialog opened during a turn kept its focus.

**Words once.** With the `POST` answer held until the reply had come over the socket, the words were counted at every animation frame: 1 each time, over 156 frames. The working line was gone once the reply showed. Sending words that an earlier message already held showed 2 throughout, which is right. With the socket blocked, the words and the working line showed while waiting, and the reply came from the `POST`, with the words once.

**A lost answer.**
- Cut while the turn ran: the words and the warning came back; when the reply arrived both were cleared.
- The same, with the box edited meanwhile: the warning cleared and the person's text stayed.
- Cut after the turn, on a new chat with no socket: the next read showed the reply, with no warning and an empty box.
- Cut before the turn: the words are back with the warning, and sending them again works and shows them once.

**Enter.** A real composition through the browser's input-method interface: Enter with key code 229 sent nothing, during the composition and after it. A normal Enter then sent. Shift+Enter made a new line.

**Deleted.** A `deleted` close on a chat that still exists showed no message; the window asked for the chat once, opened its socket again and received the next message. After a real delete the second window said "This chat was deleted." and its box was disabled. By reading, a window that reconnects between the object's first clear and the row's removal is closed again by the second clear, so it still learns of the delete.

**Core.** One string changed, nothing else. No test or caller held the old one. The screen shows "That is too long; say it in at most 2000 characters".

**No effects, no timers.** My own search of the app and the core finds none. The store's snapshot is replaced only on a change; there was no "Maximum update depth", page error or breach of the content security policy.

**Mutations.** Each makes the new test fail: `disabled` restored (focus), the pending words drawn whatever was heard (2 counted), and the lost-answer rule turned off (words left in the box). No existing test line was changed or removed.

## Runs (scratch clone)

| Check | Result |
| --- | --- |
| `build:app`, `check`, `lint:react` | exit 0 |
| workers / view / smoke projects | 2042 / 517 / 55 passed, exit 0 |
| `assistant-react`, twice | 3 passed each time, exit 0, about 14 s |
| `app-react` | 13 passed, exit 0 |
| My own browser test (not committed) | 6 passed, exit 0; two earlier runs failed on my stand-in and on the ten-page daily cap |

## Not checked

Safari, a phone and a screen reader; a real failure to remove a chat's row (the `deleted` close was made by the test); the other browser files. No model, Cloudflare API or other outside service was called, apart from installing packages.
