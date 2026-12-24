# T-0267 result: the assistant on a phone, and an honest "changed" reply

## Layout

**What overflowed.** The screen's height was worked out by hand (`100dvh - 5rem` on a phone) with a floor of 24rem (`min-h-96`).
In Chromium, at 390×844, 390×664 and 1280×800, the page did **not** scroll before this change. It did whenever the visible height
was under 464 px (56 bar + 24 padding + 384 floor): 14 px at 450, 84 px at 380, 64 px at 400. The `main` column and the chat card were
what reached past the window. So the founder's exact case is not reproduced: there is no WebKit here, and Chromium has no iOS keyboard.

**Fix (CSS only).** The route has `handle: { fill: true }`: the shell is `h-dvh`, `overflow-hidden`, `relative`, and `main` is a
`min-h-0` flex column, so there is no number to keep in step with the bar and no floor. The message list and the chat list have
`overscroll-behavior: contain`, so a swipe past their end does not move the page. The bottom padding respects
`env(safe-area-inset-bottom)` (0 with today's viewport tag, where Safari keeps the page above the home bar itself).

**What scrolls.** A chat: the message list only. The start screen: the same area inside the card, so the box stays put and every
suggestion is reachable. The chat list: the list, under its title. The page: never. Wide screen: same sizes as before.

## Replies

- A change: `I changed what the page says: <url>` (the app shows "I changed what the page says." and the button), then any dropped link.
- Nothing changed: `I did not change anything. I can change what the page says (its words, items, dates), not how it works or looks.`
  with the button, and any dropped link.
- A page made: `… Only you can open it. Later messages here change what the page says.` (replaces "Send another message here to change it.").

"Unchanged": the stored data and the new data, each as the template's check returns it, are the same JSON. Order of fields, spaces
around a text and empty optional fields do not count. No version is written; the call is reserved and settled as before; the turn's
log outcome is `refused`. The change prompt gained one sentence, "If the request is not about what the page says, reply with the
data unchanged." (about 75 bytes; the byte-bound tests pass unchanged).

## Acceptance criteria

1. New test in `assistant-react.test.mjs`: 16 messages at 390×844, page overflow 0, list overflows, box inside the window; the same
   page overflow and box check at 390×400. Passed twice. With the old `assistant.tsx`, `layout.tsx` and `main.tsx` it fails (64 px).
   It takes about 1.1 s.
2. `agent-turn.test.ts`: a new test for unchanged data (no version, the words, the call settled, a later change still works) and
   the new sentence on the first reply. Existing assertions changed, all from "I changed the page" to "I changed what the page says":
   the full string in "revises it with the data it has"; `toContain` in "keeps the dates a page already holds"; `not.toContain` in
   the made-public-during-the-write test. In the browser file, the two `getByText("I changed the page.")`.
3. `shots/` (untracked): `chat-390x844-dark.png`, `start-390x844-dark.png`, `chat-1280x800-dark.png`, and the same three screens at
   390×664 and 1280×800 in light and dark, plus 390×844 dark in Arcade. Page overflow was 0 in all of light and dark, normal and Arcade.
4. Below.

## Checks

In a scratch clone with `npm ci` (the shared `node_modules` has no `agents` and an older wrangler), Node 22 (CI uses 26).

| Check | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | exit 0 |
| `vitest --project workers` | 2043 passed, 80 files, exit 0 |
| Browser `assistant-react`, `app-react`, run twice | 17 passed, exit 0 both times |

No model or outside service was called (package installs only).

## Not done, not certain

- **Not tried on an iPhone.** With the iOS keyboard open, Safari does not shrink `dvh`; it may still slide the whole window to show
  the box. CSS cannot change that. If the founder still sees it, the next step is to follow `window.visualViewport` (through
  `useSyncExternalStore`, no effect or timer).
- A one-question-at-a-time quiz is a template change, not made here.
