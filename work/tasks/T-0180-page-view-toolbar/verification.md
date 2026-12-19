---
task: T-0180
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: fe1be54b05c097138ade8d152d8a461c793d5e55
verdict: pass-with-notes
---

# T-0180 verification

## Round 2

Risk `standard`. I read the contract, `result.md` ("Round 2"), the round 1 findings below, the round 2 diff (`git diff daa51ca..fe1be54`: `comment-view.ts`, `page-comments.tsx`, `result.md`, the two phone PNGs) and the whole task diff (`git diff origin/main...HEAD`). Then I ran the real Workers (`startStack` with a GitHub sign-in stand-in) and drove them in Playwright's pre-installed Chromium from a scratch script under `$TMPDIR/spectral-plane/T-0180/drive/`. The only file I changed is this one.

### Which code ran

`readlink -f node_modules/@spectral/core` = `/home/user/spectral-plane/.worktrees/T-0180/packages/core` (the ignored symlinks from round 1 are still there; `api`, `app` and `view` also point into this worktree). Before the runs I deleted `node_modules/.vite`, `node_modules/.vite-temp` and `node_modules/.vitest-cache`. `git status` shows nothing from that; none of it is committed. The app served had round 2's `#comments-toggle`, "Tap a part, or" hint and kept-note block, which exist only at this head.

### Checks, in order

1. `npm run lint:react`: pass, no output.
2. `npm run build:app`: built.
3. `npx vitest run --project workers`: **58 files, 1517 passed, 0 failed.**
4. `npx vitest run --config vitest.browser.config.ts`: **35 files passed, 349 tests passed, 3 skipped, 0 failed.** The refused-write test and the phone case of `app-comment-write-react` both passed in it.
5. `app-comment-write-react.test.mjs` alone, three times (verbose): **10 passed, 1 failed each time.** The refused-write test ("shows the core's own words when a write is refused…") passed **3 of 3**. The failure each time was the phone case, at `signIn`: `locator.click` timed out after 8 s on "Continue with GitHub". That is the known environment flake of this file when it runs alone (it does so on main too); it is before any of the changed layout.

### B1: fixed

The fix: `refused(...)` and the stale-pick `end(...)` in `setPage` also emit `tab: "comments"`, so the panel (wide) or the sheet (phone) opens on the refusal. The comments column now also shows the kept note under a comment refusal. No effect, no timer.

What I saw, at 1280×800 and at 390×844 each (Comment → pick `#risks` → type a note → revise the page through the API → Save):
- The alert reads exactly the core's words for the same write through the API: "the page is at version 2, not 1. Read version 2, redo your change on it, and send baseVersion 2."
- It is still visible 2.5 s after the reload brought version 2 in. The comments are open (`aria-expanded="true"`; on a phone, the sheet).
- The note appears under it as "Your note, kept for when you pick the part again: my note …".
- Neither direction scrolls. At desktop width the frame is 920 wide with the panel open and its bottom is 800; on a phone the sheet covers the page.
- Close the comments (toggle; on a phone "Back to the page"), then Comment → pick: the note box holds the typed note again, and the old alert is gone. Save then succeeds: the thread is shown and no alert is left.
- **A refused reply** (4,001 characters) shows its alert in the open thread: "That note is too long to save. Shorten it and save again; what you wrote is still here."
- **A refused resolve** (I aborted that one `POST /_api/pages/comments/resolve` with Playwright's request routing, so this was a failed request rather than a core refusal) shows "Nothing was saved. Reload the page and try again."

Both sizes. Screenshots: `$TMPDIR/spectral-plane/T-0180/drive/{desktop,phone}-refused.png` (scratch, not committed).

### Nothing opens that should not, and nothing leaks

At both sizes:
- **Arrival:** closed on a fresh page, on a second page after the refusals on the first, and after browser back to the first.
- **No leak to another page:** on the second page, opening the comments shows no alert and no kept note.
- **An ordinary save:** an ordinary successful save opens the comments on the new thread with no alert. Criterion 3 asks for exactly that. Round 2 adds no other opener than a refusal.

The store is per page, and the round 1 ref-callback cleanup closes it on leaving, so nothing carries to another page.

### S1, S2 and S3: done

- **S1 (focus):** on a phone, after "Back to the page" and after Escape, `document.activeElement.id` is `comments-toggle`.
- **S2 (hint):** the phone hint is "Tap a part, or" plus the Whole page button. It is not cut (`scrollWidth ≤ clientWidth`), and the window does not scroll sideways.
- **S3 (order):** the phone's row 1 x-positions are back 8, title 48–253, badge 261–334, More 342–382. That is the asked order.

### Round 1's results still hold

- **Frame size:** with the comments closed, at 1280×800 the frame is left 0, width 1280, bottom 800, and the window does not scroll. At 390×844 it is width 390, bottom 844. Both were measured at arrival and again at the end of the run.
- **Rules:**
  - No `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout` or `setInterval` added (grep of the task diff), and lint passes.
  - The task diff has no change to `workers/api/src/`, `workers/api/app/src/lib/api.ts`, `package.json` or the lockfiles.
  - No added line touches the iframe's `sandbox` or `src`, or any `postMessage`.
  - Round 2's `document.getElementById("comments-toggle")?.focus()` runs inside the sheet's close handler, the same pattern as the existing `compose-note` focus. It is an event handler, not an effect.

### Blocking findings

None.

### Suggestions (not blocking)

- **S6.** `refused` now sets `tab: "comments"` for every refusal, and `cancel()` does not reset `tab`. I read this in the code; I did not drive it. After a refusal while composing (for example a note too long to save) followed by Cancel, the comments stay open: the panel on a wide screen, and on a phone the comments sheet comes up in place of the page. That is harmless, but it is one more open than the person asked for. If it bothers anyone, `cancel()` could restore `tab: "page"` on a phone.
- **S7.** The revised-page refusal is the core's API wording ("…send baseVersion 2"), which reads oddly to a person. It was the same before this task. The kept-note line now says what to do, so this is cosmetic.
- **S5** from round 1 is left as it was, as asked.

### Not checked

- Firefox and Safari.
- Other widths, and dark theme in round 2.
- A screen reader's announcement of the alert when the panel opens.

## Round 1 (summary)

Reviewed head `ad3256a`, verdict **fail**.

- Criteria 1, 2 and 4 to 8 were met: the frame filled the window at both sizes, the toolbar fit in at most two rows, every old action was reachable, the tests were updated rather than weakened, and the four screenshots were present.
- **B1 (blocking):** at desktop width a Save refused after the page was revised under the note showed nothing. The reload ended composing, so the panel closed with the refusal inside it. `app-comment-write-react` › "shows the core's own words when a write is refused" failed in the full run and in 2 of 3 isolated reruns.
- **Suggestions:**
  - S1: return the focus to the toggle when the phone sheet closes.
  - S2: the phone pick hint was cut off.
  - S3: the phone row order.
  - S4: keep the typed note visible with the refusal.
  - S5: "version N" is screen-reader-only on a phone; fine as it is.

Round 2 fixed B1 and did S1 to S4.
