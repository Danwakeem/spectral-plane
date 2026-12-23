---
task: T-0253
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 293ebc6122eb9a975e7f387ab78980699b51ab18
verdict: pass
---

# T-0253 verification

Two rounds. The first reviewed `8513667c5c7576ca25c7ead5e875eb1acac15364`; the second reviewed `23e1b5579dc0cc88bd5282d1c245535ae71c99c7`. The first three commits are unchanged by the rebase (`git range-diff`: `=` for all three), so the first round's findings about them still hold.

Re-confirmed after a rebase onto `origin/main` at `73a6031` (#311, no app code): `git range-diff` shows `=` for every commit, the diff against `origin/main` holds only this task's files, and on the head above `npm run build:app` and `npm run check` pass and `pins-react` passes once (7 of 7). The other checks were not run again.

## Blocking findings

None in either round.

## Second round: the display regression is gone

The first round found that a bulk Unpin could leave its tile on the screen until a reload (stored data was right). Both ways to get it, run again in Chromium:

| Case | First round's app | Now |
| --- | --- | --- |
| Alpha saved, Beta's write still held, bulk Unpin Alpha | Alpha's tile stays until a reload | the tile goes at once; Beta stays |
| Alpha's request fails at the network, Beta pinned, bulk Unpin Beta | Beta's tile stays | no tile left |

Without the `runBulk` line, and everything else the same, the first case comes back. The second does not: that one is cured by handling the failed request.

**A request lost at the network** now takes the pin (or the unpin) back and says "Nothing was changed. Please try again.", tried for a pin and for an unpin. `origin/main` left the tile up and said nothing.

**Looked for new wrong states, found none:**

- Bulk Pin of a page whose own unpin is still queued: the queued unpin runs last, so the page ends unpinned, and the screen says so. Stored and shown agree. The last thing asked for loses, which is the known limit that a bulk action does not wait for the queue (suggestion 2).
- Bulk Unpin of a page whose own pin is still queued: ends pinned, stored and shown agree. Same limit.
- Archiving a page whose pin is still queued: its tile goes with the archive, the pin is saved after, no tile comes back, and a reload shows the same. Keeping the entries for archive is right, since archiving does not change a pin.

**The limit the worker names** (the server saved the pin and only the answer was lost): reproduced. The words are wrong and the tile is missing until the list is next read. Acceptable: it needs an answer lost after the save, nothing is damaged, pinning again works and keeps the first time, and `origin/main` said nothing at all.

**The new test step** is sound. With the `runBulk` line removed it fails, 2 of 2 runs, at "Alpha's tile is gone". It has no timer, and it changes no older assertion. The network case has no test in the suite; at this stage that is fine.

## Suggestions, none needed for the merge

1. **The server orders by a millisecond time, with ties by page id.** An increasing position given by the server would make the order certain, also for two tabs and for a bulk Pin, whose pages all get one time today.
2. **A bulk action does not wait for the queue** (the two cases above). When the write is held on the network the app before this task does the same with a bulk Unpin; the queue only makes the wait longer when several pins are ahead.
3. **The words of a failed pin are replaced at once if a later queued pin succeeds**, because there is one notice. True of a refused pin too, and not new.

## The cause: proven (first round)

- `origin/main`'s `pages.tsx` and test in a scratch copy, 4 busy loops on 4 cores: **7 of 8 runs failed**, 2 tests each, as in CI. In all 7, two or three pins had the same `pinned_at`. 5 of the 7 were exactly CI's `Beta, Gamma, Alpha`, with Beta and Gamma tied and Alpha earlier. The CI log is reported to hold no times, so for that run itself the tie is the likely cause, not a seen one.
- With no load, four pins clicked in one tick were stored in the wrong order in 25 of 25 tries on the old app.
- The phone test failed only as a consequence.
- Could a person see it: yes, rarely, and it survives a reload. It needs a first write delayed past the second click.

## Is the fix complete (first round)

For pins made one by one in one tab, in practice yes; as a guarantee, no. The server takes its time when a request starts, and the next write is sent only after the answer, so a tie would need a whole request, its database queries and the network inside one millisecond. Measured on the fixed app: 25 of 25 correct, 75 gaps, the smallest 20 ms. The store itself promises nothing. That is suggestion 1, not a gap that blocks.

## The queue (first round)

Tried in Chromium: pin then unpin of one page at once ends unpinned (5 of 5); a refused first write shows its notice and the two behind it are saved in order; a first write failing at the network does not stop the next; leaving the Pages screen still sends the waiting writes, in order.

From the code: cards, menus and tiles share the one module-level queue; there is no `useEffect` and no timer; setting state after the screen is gone is harmless; a signed-out answer never settles, but it also leaves the page. The two named costs (a waiting pin is lost if the tab closes; a write that never answers holds the rest) are acceptable at this stage.

## The first round's test changes: not a weakening

- `held.length === 3` asserted that the three writes were sent together, which is the bug. What it protected, that nothing is saved while the three tiles are checked, still holds: nothing goes on until the test releases it.
- The changed step fails on the old app, 3 of 3 runs, each time on the order. With the fixed app only one write is ever held, so "newest first" has nothing to reorder there; it is there to catch an app that sends them together.
- It asserts the order shown at the end, every order shown, and the order stored. The `MutationObserver` uses no timer and sees a reorder.
- Clearing `page_pins` before the phone test is fair isolation: the stack belongs to this file, and the test before it still checks that no pin is left.

## Checks run in the second round, on `23e1b55`

- `npm run build:app`, `npm run check`, `npm run lint:react`: pass.
- `npx vitest run --project workers`: 76 files, 1883 passed.
- `pins-react`, 10 in a row under 4 busy loops on 4 cores (load average 4 to 9): 10 of 10 passed. (First round, on `8513667`: 20 of 20.)
- Full browser suite, once: 41 files, 374 passed, 3 skipped, 0 failed. This task adds no skip.

## Not checked

Production, real network latency, the `view` and `smoke` projects, `scripts/*.test.sh`, and the CI log itself (taken from the contract and result).
