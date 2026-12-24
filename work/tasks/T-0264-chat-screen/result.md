# T-0264 result: the assistant's screen

## Design

- **Routes:** `/assistant/:chatId?` in the React router (one route, so the screen stays mounted): the list, `new` (the start screen) and a chat. The Worker serves the shell at `/assistant`, `/assistant/new` and `/assistant/<uuid>`, and these joined `HOP_ADDRESSES` (a link from another site).
- **Availability:** `GET /_api/session` carries `assistant: {suggestions}` only where `readMyAssistant` allows it, by the same function (`assistantRefusal`) the six chat capabilities refuse with. An ordinary account's answer is byte for byte as before. The assistant loader asks the session first and calls no agent route without it.
- **Suggestions:** a required `suggestion` on each page template, sent with that field, so no list in the app can drift and the templates' code stays out of the bundle.
- **A new chat** is made on its first send (no empty chats from opening the start screen).
- **Store and socket:** `app/src/lib/chat-store.ts`, one store per chat outside React, read with `useSyncExternalStore`: messages, draft, pending words, refusal. Subscribing opens the socket. A closed one is opened again on `visibilitychange` (shown), `online` (always a fresh one) and on a send. No timer, no poll. Loads and `POST` answers carry the messages, so it works without the socket.
- **Newest message:** the list is a `column-reverse` scroll box (CSS). A send scrolls to its start, which is the bottom, in the event handler.
- **Send** is done in the handler and the store, not a router action, so that a turn outlasts a change of chat and a redirect cannot pull the person back. Delete is a router action.
- **Delete race:** after the row is removed, `clear(true)` empties the object whatever is running, and a turn that ends later stores nothing.

**AI SDK:** nothing here needed it. **No new dependency** and no new shadcn component.

## Acceptance criteria

1. `workers/view/browser-test/assistant-react.test.mjs` (house account through the GitHub stand-in; the model stand-in set on the chat's object by `test/fixtures/assistant-api-entry.mjs`): tab, tapped suggestion, Enter, reply with its link, a second window receives the next message with no reload, the link opens the page, no policy breach. Exit 0 three times. With the socket's `message` frames ignored in the store, it fails.
2. Same file (no tab, the words, no request to `/_api/agent/`), and `agent-turn.test.ts` for the field (operator, ordinary, held).
3. Same browser test: delete from the list after the confirm; the page is still under Pages.
4. In `agent-turn.test.ts`, each seen to fail against its mutation: a plain frame accepted as a turn; `onlyPrivate` removed; the second `clear` removed (two tests); the `gone` flag removed (one).
5. Below. No existing assertion changed.
6. None.
7. `shots/` in this folder, untracked.

## Checks

In a scratch clone with `npm ci` (the shared `node_modules` has no `agents` and an older wrangler), Node 22 (CI uses 26).

| Check | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | exit 0 |
| `vitest --project workers` | 2042 passed, 80 files, exit 0 |
| `vitest --project view` / `smoke` | 517 / 55 passed, exit 0 |
| `scripts/deploy-guard`; `deploy-guard.test.sh` | ok; 723 passed, exit 0 |
| Browser, 30 files (all `*react*`, `sign-in`, `google-sign-in`, `stay-signed-in`, `account`, `allow`, `log-guard`, `no-key-from-pages`, `old-address`, `profiles`, `restricted-pages`, `save-comment`) | 198 passed, exit 0 |

The new browser file adds about 10 s. No model, Cloudflare API or other outside service was called (package installs only).

## Founder's first use

1. On your phone, open `app.speck.page`, signed in with your own account. Open the menu and tap **Assistant**.
2. Tap a suggestion or type, for example "A plan for Saturday's move", and send. A reply appears with **Open the page**; only you can open that page.
3. In the same chat, ask for a change ("Add booking the van"). The page changes.
4. Open **Assistant** on your laptop: the same chat is in the list. With both open, a message sent on one appears on the other.

What still needs a look on the real service (from T-0263, unchanged): Workers Logs `model_call` (`neurons` a number, `textAt` `choices`, `thought` false, `finish` `stop`), D1 `model_calls` `outcome` `settled`, the neurons in the Workers AI dashboard with no AI Gateway, and the Worker's and object's CPU time. Also whether the socket connects on `https://app.speck.page` (shown locally over `ws:` only).

## Limits and open points

- The working line and the disabled box are only for a turn sent from this window; another window shows the sent words and, on a send, the `409` words.
- A reply's page address is taken out of the text shown (the button below is the link).
- If the first message of a new chat is refused (too long, say), the chat stays, empty, titled "New chat", with the words back in the box.
- The box loses keyboard focus when it is disabled during a turn.
- A socket closed by the network while the tab stays shown and online is opened again only at the next send.
- On a phone the start screen scrolls; the last suggestions are below the fold.
