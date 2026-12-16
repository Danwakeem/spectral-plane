# T-0121 result: writing comments from the app's view, Copy request, and the phone layout (R-0019 B3)

## What was built
- **Core** (`packages/core/src/capabilities.ts`, exported from `index.ts`): `addMyComment` and `setMyCommentResolved`, each `personOf(..., needCsrf)` then the existing `addComment` / `setCommentResolved` as this person, as `takeDownMyPage` is. They read only the fields of a comment from the input, and pass no `typed`: a comment is stored `via: session`, and no body field can change that. No new rule.
- **Routes** (`workers/api/src/app-react.ts`): `POST /_api/pages/comments` (new thread `{csrf, artifactId, version, text, anchor?}`, reply `{csrf, artifactId, threadId, text}`; its own bound of 20,480 bytes) and `POST /_api/pages/comments/resolve`. Both go through the unchanged `/_api/` write path (`Authorization` 403, exact `Origin`, `Sec-Fetch-Site`, JSON type, the form token, no CORS). The other routes keep 2,048 (folders move 8,192). A refusal of the core is answered with the core's words.
- **The view** (`app/src/routes/page-comments.tsx`, store `app/src/lib/comment-view.ts`, `lib/api.ts`): Comment (crosshair, hint above the frame, "Whole page", Cancel), a pick shown as its snapshot "as recorded" before Save, Larger part, whole-page comment, Save, Cancel, Escape, Reply, Resolve, Reopen, Copy request on a thread and a tick box on the Save card (off). Every write is a router action (`action` in the route; it calls the store, and the router then revalidates the loader). Refusals show the core's words, in the card or reply box they belong to. No effect hook, no timer; `lint:react` clean. Everything from a page or a note is rendered as text.
- **Phone** (under 768 px): Page / Comments (n) tabs under the bar, a bubble press switches to Comments with that thread chosen, Show on page switches to Page and lights the part, picking opens the compose card in a shadcn Sheet from the bottom, 40 px buttons, no sideways scroll, the frame sized to the screen and scrolling in its own box.
- **Smoke** (`scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`): a note write from another `Origin` is 403, with no session 401, both in fixed JSON; one failing case each (the passing case is the clean run).
- **Docs:** `workers/api/README.md` (new section "Writing from the view", the body bounds, the Copy request limit), `workers/api/DESIGN.md`.

## Decisions of mine, and where the contract could not be met as written
1. **Focus (review S2): the frame is taken out of the document while a note is written.** I tried, in Chromium, a page that calls `window.focus()` and `input.focus()` from `setInterval(0)` and a MessageChannel loop, while Playwright types 330 characters with no delay. Giving focus back from `focusout` or window `blur` lost characters (4 to 30 of 330 arrived); `inert` on the iframe, `visibility:hidden`, `display:none` and a modal `<dialog>` did not stop `window.focus()` (a hidden frame still took the keyboard: 5 to 52 of 330). Only removing the iframe worked (330 of 330). So while the compose card or a reply box is open the view shows a box of the same size saying the page is put away, with the note focused from the first moment; the frame is made again when writing ends and the view scrolls to the new thread's part. No timer. **Cost:** the page is not visible while a note is being written, and its scroll position is not kept (it reloads). Rejected alternatives are in the README.
2. **The anchor goes as its own JSON text.** The existing body check (T-0107) refuses any number that is not a plain whole number at any depth, and an anchor holds fractions (`at: {fx, fy}`), so an anchor as a JSON object was refused 403 by the unchanged rule. I did not loosen the rule: the app sends `anchor` as a string, the route does `JSON.parse` on it and hands the object to the core, which validates it as for every other caller (a non-JSON text is `400`; an anchor object with fractions is still `403`). **Reviewer: please judge whether this counts as a change of a write rule; the alternative is a core wrapper that takes the fractions as integers.**
3. **A note is at most 4,000 characters** (16,384 bytes), not "16 KB of characters": the 20,480 bound still covers 16,000 bytes of 4-byte characters plus the keys, as tested. A note full of characters that JSON escapes (newlines, quotes) can exceed the bound before the core's own limit (403 `refused`); an edge, not fixed.
4. **The first believed pick ends picking.** After it the card is composing and the frame is gone, so a page cannot change the pinned part under a typed note. "Larger part" and "Whole page" (in the hint) are the ways to change it.
5. **Copy at Save** claims the clipboard inside the click with a `ClipboardItem` holding a promise that the save's action resolves once the comment has its number; if the browser refuses, the words are shown to select.
6. **A page revised under an open note:** the core refuses (409 with its words), the view shows them, then closes the card (its part belongs to the old page); the note text is kept for the next Comment.
7. The Sheet's own corner close button is off (16 px, under 40); Cancel and Escape close it.

## Existing tests changed
- `workers/view/browser-test/app-comments-react.test.mjs`, the phone part of "looks right in light and dark on a wide screen, and on a phone nothing scrolls sideways": T-0119 asserted that on a phone the list sits under the frame (`iframe.bottom <= li.top`). The tabs make that false by design (R-0019 §6.5; T-0119's own result said B3 does the tabs). It now asserts that the Page tab is selected and shows the frame with no list, the Comments tab shows the list with no frame, no sideways scroll, and the 40 px check is kept as it was. Nothing else of T-0119's tests changed. No viewer test, chat-view suite or `workers/view/src` file changed.

## Evidence (counts, in this worktree)
- `npm run check`: clean. `npm run lint:react`: clean.
- `npx vitest run --project workers`: 43 files, 1229 tests passed (8 new, `app-comment-write.test.ts`).
- `npx vitest run --project view`: 15 files, 432 passed (unchanged).
- `npx vitest run --project smoke` (alone): 1 file, 191 passed (189 + 2 failing cases).
- `npm run test:browser`: 29 files, 323 passed, 3 skipped (the 3 skips are not this task's); 9 of the passed are the new `app-comment-write-react.test.mjs`. One earlier full run had a failure in `access-account-react.test.mjs:70` (not touched by this task; the next two runs passed it, the second clean).
- `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed. `scripts/work-check lint`: 116 tasks ok.
- `git diff origin/main --stat -- workers/view/src`: empty.

What each new test proves (acceptance criteria): (1, 2) the Chromium suite, against the real Workers: picks a part, saves, bubble #1 labelled "You", stored `via: session`, no `typed`; whole page, reply, Resolve, Reopen, Escape and Cancel; the core's words for a revised page and an archived page (compared with the same write through the API); the chat view reads the same comment with the person's name and "Signed in"; a page that forges picks, bubble presses, saves, replies and tool calls causes no write, a forged pick during picking resolves to the real part (snapshot shown, fractions clamped, recorded from the stored page) or, naming nothing the stored page has, to the whole page. (3) a page calling `focus()` from a timer, a message loop and its own blur/focusout handlers while 480 characters of note and 270 of reply are typed with no delay: every character is in the app. (4) the clipboard holds exactly `askText`'s words and the view shows them, on a thread and from the Save tick box; untouched when the box is off. (5) workerd: every write case of R-0019 §8 for both routes, and 20,480 accepted / 20,481 refused. (6) 390 px: the tabs, the Sheet resting on the bottom edge, 40 px buttons, no sideways scroll, in each state.

## Not verified
- **Firefox and Safari** (focus, the Sheet, `ClipboardItem` with a promise, `Sec-Fetch-*`); a real phone.
- **HTTPS on the real hosts** (the tests use `localhost`).
- That a page cannot read the clipboard or overwrite it between Copy and paste: it can overwrite it on a click inside it; the view says so and shows the copied words. Not tried: a page that overwrites it automatically on a click.
- A busy loop freezing the tab (accepted, as in T-0119).

## Screenshots (this folder)
`compose-wide.png` (the compose card beside the put-away page), `phone-tabs.png` (Page and Comments tabs), `phone-sheet.png` (the Sheet from the bottom). Written by the Chromium suite when `T0121_SHOTS` is set.

## The three boundaries
No publish key is in any answer of the new routes (the answers are the capability's own: ids and numbers). Take-down is unchanged: an archived, removed or other account's page is one `404 not_found`, byte for byte, for both routes, and the view shows the core's words. `workers/view/src` and the frame's and shell's policy are unchanged.

## Founder's steps
1. On the phone, open a page's comments from its card, tap Comment, tap a part of the page, type a note and Save: the Sheet closes and bubble #1 is on the page. Then Comment, "Whole page", a note, Save. Press a bubble (it switches to Comments), then Show on page (it switches back and lights the part).
2. Tick "Copy a request for my agent" on a Save, or press "Copy request" on a thread, then paste it into Claude (a chat with the Spectral Plane tools) and see it act on that one thread only and reply on it.
3. Note anything that looks wrong in Safari: it is untried. Also note that the page disappears while you type a note (the focus guard); say if that is too much.

## Founder proof

2026-12-16, the founder on production, after the deploy of #167: "Comments work".
