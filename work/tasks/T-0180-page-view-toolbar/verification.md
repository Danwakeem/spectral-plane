---
task: T-0180
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ad3256aef5db2549e983f0d29039e1e4fc2cd111
verdict: fail
---

# T-0180 verification

Round 1, risk `standard`. I read the contract before `result.md` and read the product diff (`git diff origin/main...HEAD`: `page-comments.tsx`, `layout.tsx`, `main.tsx`, `comment-view.ts`, the README paragraph) and every changed test. Then I ran the real Workers (`startStack` from the browser tests, with a GitHub sign-in stand-in) and drove them in Playwright's pre-installed Chromium from a scratch script under `$TMPDIR/spectral-plane/T-0180/`. The only file I changed is this one.

## Which code the tests ran

Before my runs the worktree's `node_modules/` held only stale `.vite`, `.vite-temp` and `.vitest-cache`, and no `@spectral/*`, so `@spectral/core` resolved up to the main checkout. I deleted those caches and created ignored symlinks `node_modules/@spectral/{api,app,core,view}` → this worktree (`readlink -f node_modules/@spectral/core` = `.worktrees/T-0180/packages/core`). `git status` shows nothing from that, and none of it is committed. `stack.mjs` takes its root from its own file location, so the stack ran this worktree's Workers. The proof that this branch's app was served is that my script saw its toolbar, `More` menu and sheet, which exist only here.

## Order of checks (all after the merge head `ad3256a`)

1. `npm run lint:react`: pass, no output.
2. `npm run build:app`: built.
3. `npx vitest run --project workers`: **58 files, 1517 passed, 0 failed.** That includes `page-invites.test.ts`, which the worker saw failing before the merge.
4. `npx vitest run --config vitest.browser.config.ts`: **35 files, 34 passed, 1 failed. 348 tests passed, 1 failed, 3 skipped.** `page-invites-react` passes now. The one failure is `app-comment-write-react` › "shows the core's own words when a write is refused: a page revised under the note…" (B1 below).
5. Reruns of `app-comment-write-react.test.mjs` alone, three times:
   - The refused-write case failed twice and passed once.
   - The phone case failed twice, both times at `signIn` (timeout waiting for "Continue with GitHub"). That is the known environment flake of this file. It is not in the changed layout, and it passed in the full run.

## Criteria

1. **Met.** At 1280×800 with the comments closed, the frame is at left 0, width 1280, top 45 (under the 45 px toolbar) and bottom 800. The document scrolls neither down nor sideways, and the app's top bar is not drawn. The frame stays that size for:
   - a long title (155 characters: one line, cut with an ellipsis, full text in `title` and in the h1's text),
   - an invited viewer,
   - a page with no comments,
   - the status strip after a visibility change. That strip moves the frame top to 78, the bottom stays at 800 and the window still does not scroll.
2. **Met.** At 390×844 the frame is 390 wide and its bottom is 844. Neither direction scrolls. The toolbar is 97 px: row 1 is back, title, More and the badge; row 2 is Comment and Comments (n). That is two rows, the same with the long title. The pick hint adds one row (frame top 97 → 150).
3. **Partly met.** These work:
   - Closed on arrival (`aria-expanded="false"`, no `li[data-thread]` in the DOM).
   - The toggle opens and closes them by mouse and by Enter. The frame narrows by 360 px and keeps its full height.
   - Comment from the closed state opens the panel with the compose card, and the focus is in the note.
   - Save shows the new thread as the current one, with the panel open.
   - A pin press with the panel closed opens it on that thread (`aria-current="true"`).
   - On a phone, Save opens the sheet on the new thread (asserted by the updated test, which passed in the full run).

   **But a refused Save after the page was revised under the note ends with nothing visible (B1).**
4. **Met (the actions themselves).** I did each of these myself at desktop width: comment on a part and on the whole page, reply, resolve, Show resolved (by keyboard in the menu: Enter opens, ArrowDown, Space toggles, the menu stays open), reopen, Show bubbles off and on, Copy request, Sharing, Make public…, Open page, Pages, browser back. Results:
   - **Copy request** put text starting "I am asking you to act on comment #1" on the clipboard. The notice is an overlay at the bottom of the page area (896×160) that does not move the frame, and "Close this notice" removes it.
   - **Sharing** opens the dialog with `?sharing=1`, Escape closes it and clears the query, and focus returns to More.
   - **Make public…** confirms and shows the status.
   - **Open page** is the public `/a/<link>` and opens in a new tab.
   - **Pages** goes to the folder.

   Unchanged as before: a restricted page's menu has no Open page (the existing rule; checked by `restricted-pages`), and an archived page's Restore is in its comments column, which is the main content there.
5. **Met.** `no-sideways-scroll-react` now opens the comments (panel or sheet) at every width instead of clicking the old tab. It passed in the full run. My own long-title phone run had `scrollWidth ≤ innerWidth`.
6. **Met.** The tests are updated, not weakened. I read every changed line:
   - Tab clicks became toggle or sheet steps.
   - Checkbox labels became `menuitemcheckbox` items through `setSwitch`.
   - Buttons and links became `menuitem`s.
   - The phone assertions now check closed-by-default, the frame width and bottom, and the sheet.
   - The guest's absent controls are checked as absent menu items.
   - Nothing was deleted or skipped. The old "list height 0 on the Page tab" check became "no `li[data-thread]` at all", which is stricter.
   - The new `page-view-react.test.mjs` covers the main path at 1280×800 and passed.
7. **Met in the stated order** (see above). The known phone case of `app-comment-write-react` passed in the full run and failed twice at sign-in in isolated reruns, the same environment flake as on main.
8. **Met.** The four PNGs are in the task folder (three threads). I looked at `phone-comments-open.png`: it shows the sheet with "Back to the page" and the threads.

Also confirmed:
- No `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout` or `setInterval` in the changed product files (grep), and lint passes.
- No change to `workers/api/app/src/lib/api.ts` or `workers/api/src/` (empty diff).
- No line touching the iframe's `sandbox`, `src` or any `postMessage` in the diff. Only its `className` changed.
- `comment-view.ts` changes only which `tab` is emitted.
- No dependency change (`package.json` and lockfiles not in the diff).

**The ref-callback reset is sound.** React is 19.3.1, so ref callbacks may return a cleanup. `useCallback(..., [store])` is stable for one store, so the cleanup runs only on unmount, or when the store changes, and then it closes the old store. It sets no state on mount, so it is not an effect in disguise. What I saw:
- Open panel → Pages → browser back: the page arrives closed.
- Another page arrives closed.
- Back and forward work.

The worker's "follows a link to a thread" case does not apply: no such link exists in the app.

**Dark theme**, looked at once (desktop, panel open): the toolbar, panel and page are legible, and the panel's border separates it from the page.

## Blocking findings

**B1. A refused Save after the page was revised under the note shows nothing on a wide screen, and an existing browser test of this screen fails because of it.**
- **Steps** (1280×800): Comment → pick a part → type → an agent revises the page → Save.
- **What happens:** the core refuses and the store sets `error`. The router then reads the page again and `setPage` sees new HTML while composing, so it calls `end({ error })`. The mode becomes `idle`, so the compose card leaves the panel (`panelOpen` is only forced while composing), and `tab` is still `"page"`. The refusal is drawn only inside the comments section, which is now closed.
- **What the person sees:** the card and their note vanish, the toolbar says "version 2", and nothing says why (screenshot taken; `getByRole("alert")` finds nothing visible). Before this change the comments column was always visible at this width, so the core's words ("the page is at version 2, not 1…") were shown.
- **Test:** `app-comment-write-react` › "shows the core's own words when a write is refused" waits for exactly that alert. It failed in the full run and in 2 of 3 isolated reruns. It passes only when the alert is caught in the short window before the reload ends composing.
- **Why it blocks:** existing behaviour broke (AGENTS.md, "What matters now").
- **Likely fix (one line):** have the stale-pick `end` in `setPage` (and perhaps `refused` for `kind: "comment"`) also emit `tab: "comments"`, so the panel (or the phone's sheet) opens on the refusal. Alternatively, draw a comment refusal outside the panel, for example in the one-row strip under the toolbar.
- **On a phone:** the old tabs also hid the comments column after picking, so the phone loses nothing new. The same fix would improve it.

## Suggestions (not blocking)

- **S1. Focus is lost when the phone sheet closes.** After Escape or "Back to the page" the focus is on `body`, not on the Comments toggle, because the controlled sheet has no trigger. Opening the sheet puts the focus on "Back to the page", which is fine. Passing `onCloseAutoFocus` to focus the toggle would keep a keyboard or screen-reader user in place. On desktop the focus stays on the toggle, and after the menu or Sharing closes it returns to More.
- **S2. The pick hint is cut on a phone.** It reads "Click the part of the page …", and the `title` attribute does not help on touch. A shorter phone wording such as "Tap a part, or:" would fit.
- **S3. Phone toolbar order.** On row 1 the More button sits between the title and the visibility badge. Putting More last, or the badge on row 2 with the buttons, would read more naturally.
- **S4. The note is gone from view after B1.** Once fixed, consider keeping the typed note visible with the refusal (it is still held in the store's `note`), so the person can pick the part again without retyping.
- **S5. "version N" is screen-reader-only on a phone.** That is fine. The visibility badge stays visible, which is what matters most there.

## What I did not check

- Firefox and Safari.
- Widths other than 1280 and 390, apart from what `no-sideways-scroll-react` covers.
- Dark theme on a phone.
- A removed (taken down by founder) page: I checked an archived one for the unframed layout.
- Screen-reader announcement wording, beyond the accessible names of the toolbar (`Pages`, `Quarterly plan` h1 with `title`, `Comment`, `Comments (n)` with `aria-expanded`, `More`), the menu items (`menuitemcheckbox` Show bubbles and Show resolved, `menuitem` Reload, Sharing, Make public…, Open page with "(opens in a new tab)") and the sheet (`dialog` named "Comments (n)" with a description).
- The tab order: Pages → Comment → Comments (n) → More → frame.
