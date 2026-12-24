# T-0265 result: assistant chat polish

## Fixes

1. **Focus.** While a turn runs the box is `readOnly`, not `disabled` (still `disabled` for a deleted chat), dimmed by CSS. `send` also focuses it, because the Send button that may hold the keyboard is about to be disabled. A new chat has a box of its own (the screen is keyed by chat), which takes the keyboard from a flag in its store (`focusNext`/`takeFocus`, read in the ref callback), only if the person had not moved it elsewhere. The state is announced by the box's read-only state and by the working line in the live log.
2. **Doubled words.** The store notes the message ids there were when a send began, and says what of it the messages now show (`heard`: nothing, words, reply). The pending words are drawn only while it is nothing; the working line goes once the reply is there.
3. **Lost answer.** If the send fails and the messages hold a reply to those words, or come to hold one later (socket or read), the warning is cleared and the words are not put back. Words the person has since changed in the box are kept. With no reply known it is as before.
4. **Composition Enter.** `isComposing` or `keyCode === 229`.
5. **Minor.** "That is too long; …" (core). On a `deleted` close the window first asks for the chat and says "This chat was deleted." only if it is not there; if it is, the socket is opened again. Each further step follows an event, and a socket that does not open asks once and stops.

No effect, no timer, no route or object change.

## Acceptance criteria

1. `assistant-react.test.mjs`, one new test (about 3.8 s): box focused through and after a send (new chat by the button, existing chat by button and Enter); the `POST` answer held until the socket has shown the reply, with every change of the list counted (the words were there once each time); `POST` aborted after the turn (reply, no alert, empty box); aborted before it (words and warning); another window still says a deleted chat was deleted. 3 passed, exit 0, three times.
2. Same test: both shapes are not prevented, the box keeps its words, no `POST`.
3. Below. No existing assertion changed.

The new test fails against the old screen (at the 229 shape, then at focus) and against the old `unheard` rule (words counted twice).

Tried once with a scratch test, not committed: the reply arriving only after the failure (socket frames held back), with the box left alone and edited; and a `deleted` close on a chat still there (no message, socket opened again, box usable). The close was made by the test, not by a failing D1.

## Checks

In a scratch clone with `npm ci`, Node 22 (CI uses 26).

| Check | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | exit 0 |
| `vitest --project workers` | 2042 passed, 80 files, exit 0 |
| `assistant-react` | 3 passed, exit 0 |

The view and smoke projects and the other browser files were not run.

## Limits

- Not tried in Safari, on a phone or with a screen reader.
- A lost send is matched to a reply by its words. A second send of the same words that is refused while the first still runs is not cleared by the first one's reply.
- The other too-long refusal (`that is too long for the assistant`, the prompt's token limit) is unchanged.
