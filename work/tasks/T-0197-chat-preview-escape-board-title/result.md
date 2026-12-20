# T-0197 result

## Files changed
- `workers/api/src/page-preview.html`: `cancelPick()`; Escape in the view and the frame's `{speckPick:"cancel"}` end picking, drop pick and note, focus Comment. No library change, no timer.
- `packages/core/src/templates/board.ts`: the frame prompt has a `PAGE_TITLE` token; the script renders it with the page id and listens for `{speckTitle}` from `window.parent`.
- `workers/api/app/src/lib/comment-view.ts`: `sendTitle()` posts `{speckTitle: title}` (text) when the frame loads and when the page is set again (rename).
- `workers/api/README.md`, tests: `workers/api/test/app-templates.test.ts` (prompt pattern), `workers/view/browser-test/comments.test.mjs`, `browse-react.test.mjs`.
- `work/board/page.js|html` carry no frame prompt (older copy): unchanged.

## Title path
The page id comes from the frame's address; the title is not in it, so the app sends it in a message with the title only. The board checks the sender is its parent, takes a string of at most 500 characters, and builds the prompt with `split/join` (title substituted last, so a `PAGE_ID`/`$&` in a title is literal) and `textContent`. Public address and chat preview are unchanged (the public prompt hash test still passes).

## Criteria
1. Met: in `comments.test.mjs` (picks test), Escape from the frame and from the view end picking, compose hidden, Comment works again.
2. Met: `browse-react` renames the copy (title `Plan <b>"one"</b> $& PAGE_ID`), reloads, prompt shows it, no `<b>` element.
3. `npm run build:app` (after last app source change), `lint:react`, `check` clean; `--project workers`: 1522 pass, the 1 failure (app-templates prompt pattern) fixed afterwards, file re-run 17/17; browser `comments` + `browse-react`: 44 passed, 3 skipped.
4. README lines updated.

## Not done
Full workers project not re-run after the one-test fix (that file passes alone).
