# The Spectral Plane board

A kanban page on speck.page that shows the founder what is in the backlog, being figured out, waiting on them, being worked on and done. Artifact `01a27cc4-7545-7d25-bb76-8fd528710dfb`. It is public, so nothing secret, no key and no private link ever goes on a card.

The executive keeps it up to date without being asked (`.opencode/agents/executive.md`): when a task starts, when a merge's deploy smoke has passed, when the founder confirms or decides something, and whenever something waits on the founder (the "Waiting on you" lane, with the steps to try it).

## How it works

- The page's html changes rarely. The cards are the page's saved data (state), so a card change is a state write, never a new version of the page. An open board picks up a change on its own, when its refresh icon is pressed, and when its tab is shown again.
- State layout: the slot `board` is the index (`rev`, `at`, the count of Done cards, and the list of chunk slots with their revisions); each chunk slot holds some of the cards, under 2,048 bytes as JSON. A writer changes a chunk, then the index.
- The "Updated" time is the server's own stamp of the `board` slot (`slots.board.at` in the state answer), not the `at` an agent writes inside the index, which can be wrong (version 23, 2026-12-20: the board showed 9:05 PM at 8:54 PM). The index's `at` is only the fallback when the slot carries no stamp.
- Done shows the last five cards and a count of all of them.

## Files here

A reference copy of the page's source as of version 23 (2026-12-20). These are not repository tooling and nothing runs them in CI.

| File | What |
| --- | --- |
| `page.html` | The page as published (version 23), with its built-in snapshot. |
| `gen.js` | Builds `page.html` from `base.css`, `page.js` and a snapshot of the cards. |
| `page.js` | The script inside the page: loads state, draws the lanes, the refresh icon. |
| `base.css` | The page's styles. |
| `mkstate.js` | Splits the cards into chunk slots and writes the index. |

The board template people can copy from the app's Browse tab (`packages/core/src/templates/board.ts`, T-0152) was adapted from this page.
