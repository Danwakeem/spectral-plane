---
task: T-0193
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: e467de8f3730b3bb79e875cde62a4bc5c324cb3c
verdict: pass-with-notes
---

# T-0193 independent review

## What I ran (worktree `.worktrees/T-0193`, head `1647ea1`, on `origin/main` `5902f91`)

`node_modules/@spectral/{api,core,view}` are symlinks into `.worktrees/T-0193/…`, so every run below exercised this worktree's code.

| Step | Result |
| --- | --- |
| `npm run check` | pass |
| `npm run lint:react` | pass (0 warnings, `--no-inline-config`) |
| `npm run build:app` (no source change after it) | pass |
| browser: `pins-react`, `folders-react`, `app-react` | 3 files, 31 tests passed |
| revert check: `pages.tsx` from `origin/main`, rebuild, whole `pins-react` file | 1 failed, 6 passed: the new T-0193 test fails at line 320 (`see(tile("Alpha"))` after opening the folder, 8 s timeout) |
| restore: `git checkout HEAD -- pages.tsx`, rebuild | working tree clean, app rebuilt from HEAD |

I did not run `npx vitest run --project workers`; the change touches no capability, adapter or `/_api/` route. The worker reports 1522/1522.

Running the new test alone with `-t` fails on both versions, because it depends on the pages and folder the earlier tests in the file make. Only whole-file runs count above.

Diff scan: no `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval`, `waitForTimeout` or lint suppression in the added lines. `startTransition` is removed. The test waits on held routes released by the test, `waitForResponse` and `expect.poll`.

## Acceptance criteria

1. **Met.** Part 1 of the test presses three pins with the pin route held, then sees 3 tiles. It releases the saves while the list reads that follow are held, then releases those reads. A `MutationObserver` records the fewest tiles (3) and cards (unchanged) throughout, and the strip ends Gamma, Beta, Alpha. On the old code this part also passes, so note 1 is still not reproduced, as `result.md` says. I judge the criterion met: it asks that the tiles stay and the strip ends with all three, and both hold, as checked. The fix also closes the one path the worker named. The old code dropped the choice after `revalidate()` resolved, and a newer revalidation could cut it short. Now an entry is dropped only once it is saved and the loaded list agrees.
2. **Met.** Part 2 pins Alpha with the save held, opens folder "Hold", and the tile stays (lowest tile count 1), also after the save and the following read. On `origin/main`'s `pages.tsx` this exact step fails: the tile is gone after the folder opens. The cause is that the pending map lived in `Screen`, which is keyed by place and search. The map now lives in `Component`, above the key.
3. **Met.** Part 3 answers the pin with 404 `not_found` and sees "Nothing was changed: that page is not among yours." with no Beta tile. In code, the entry is removed only if it is still this press's `Choice` (identity check), so a later press is not undone.
4. **Met.** One `it` in `pins-react.test.mjs` covers 1, 2 and 3, at one width, with no real waits.
5. **Met** for what I ran (above). The worker reports `bulk-react` 6/6 and `no-sideways-scroll-react` 23/23. I did not rerun them.

## Edge cases checked by reading `Component` / `Screen.pin`

- **Unpin while pinning:** each press stores a new `Choice` object. A stale answer for an older press finds a different object and changes nothing. The display follows the last press.
- **Refused pin:** covered by criterion 3.
- **Pin limit:** there is none (`setMyPin` in `capabilities.ts` only checks ownership), so there is nothing to go stale.
- **Search / folder change:** the map survives the `Screen` key change (criterion 2). Search is filtered on the server, so a saved entry for a page outside the results stays in the map. It is applied only to pages in the list, and it is dropped when a list containing the page agrees.
- **Archive of a pending page:** archive does not touch `page_pins`, and the strip shows only `state === "published"`. The pending pin does not show as a tile while the page is archived, and the list agrees once the save lands, so the entry is dropped.
- **Set-state during render** in `Component`: guarded (`agreed.length > 0`, and only entries identical to the ones seen are deleted). The next render finds nothing to drop, so it cannot loop.

## Blocking findings

None.

## Suggestions

- S1. An entry is dropped only when the list agrees with it. If two opposite presses on one page (pin, then unpin before the pin saves) reach the server in the other order, the server ends pinned while the saved entry says unpinned. The screen then keeps showing "unpinned" until a reload, where the old code corrected itself on the next read. A real person is unlikely to hit this, and the screen shows their last choice. One option is to drop a saved entry after the first list read that follows its save, whatever that read says, if it ever matters.
- S2. The new test only passes when run with the tests before it in the same file (it uses their pages and the session). That is how the file is built already. A one-line comment would save the next reviewer a confusing `-t` failure.
- S3. Part 1 does not fail on the old code, so it guards the criterion but not a reproduced bug. Keep it as it is (it is cheap). Note 1 can be closed as not reproduced with the guard in place.

## Note from the executive

Main moved after this review (#244, T-0185, merged). The gate refuses a merge of main into the branch, so the task's commits were replayed onto main without conflict. The reviewed commit `1647ea1f850a60ede7d3321e53025cedf4664722` is now `e467de8f3730b3bb79e875cde62a4bc5c324cb3c`; the difference between the two trees is only what #244 brought to main. Re-run on the replayed tree: `npm run check`, `npm run lint:react`, and after `npm run build:app` the `pins-react` and `folders-react` browser files, 2 files and 19 tests passed.
