# T-0218 result

## What was built (all in `workers/api/app/`)
- **One-row bar** (`src/routes/page-comments.tsx`): the header no longer wraps and has no `order-*` juggling. Back link, title (the part that gives way: `flex-1 min-w-0 truncate`), the tags, Copy link, Comment, ⋯.
- **Comments tag**: a `<button id="comments-toggle" aria-expanded>` drawn with `Badge asChild variant="outline"` beside the visibility tag (square in Arcade through the existing badge rule). Name is still `Comments (N)`, shown at count 0 for every role that can see comments (`framed`). It is 40 px tall on a phone (the existing 40 px target test).
- **Room by CSS** (`src/app.css`): three custom variants by window width, no script: `bar-narrow` (< 60rem), `bar-wide` (>= 60rem), `bar-small` (< 36rem), `bar-tiny` (< 22rem).
  - The Comment button is in the bar from 60rem (960 px) up; below it is only in the menu. The version tag is screen-reader-only below 60rem (it already was below 768 px).
  - The Comments tag is in the bar down to 22rem (352 px); below that it is only in the menu ("All comments (N)").
  - For a person the page is shared with: the owner's name hides below 60rem, the role tag below 36rem.
  - Why 60rem and not smaller: at 820 px the Comment button left the title four letters wide.
- **Copied notice**: both wordings now carry class `notice-away` (CSS animation: fades after 2 s, 0.3 s long); `onAnimationEnd` drops the notice. No timer. The notice keeps `role="status"`. The state has a counter `n` used as the element key, so a second copy shows it again from the start. A failure to copy (`role="alert"`) and the other notices stay as before. The animation is wired to success only. Not verified: behaviour under `prefers-reduced-motion` (no global rule disables animations in the app, so it should behave the same).
- **⋯ menu grouped** (the executive's addition, pasted into the contract): (1) no label: Open page, Copy link, Reload; separator; (2) `Comments` group: Add a comment, Show bubbles, Show resolved, All comments (N); separator; (3) `Access` group: Sharing, Make private…/Make public…, Move to a space…. Built with `DropdownMenuGroup`, `DropdownMenuLabel`, `DropdownMenuSeparator`. A group with no items is not drawn with its separator. "Add a comment" and "All comments" are in the menu at every width (also while the bar shows the Comment button and the Comments tag).
  - "All comments" opens the list (does not toggle; the tag toggles).
  - **Move to a space…** opens T-0214's `SpaceMoveDialog`, offered by the Pages list's rule: `manages && published && canIn(current space, spaces).moveSpace` (the loader now returns `spaces`). After a move the page view stays on the page and reads it again: the loader finds the new space, so "Pages" leads back to that space's list; a notice says "Moved to <name>." (fades like the copy notice). I chose "stay" as the simplest correct option: the page view has no space in its address.
  - Menu close does not give focus back to ⋯ when a comment was just started (`onCloseAutoFocus`), otherwise the late focus return took it from the note's field on a phone.
- **Wording** (`src/components/space-move-dialog.tsx`): "It leaves its folder" for one page; "They leave their folder" for several.

### What each role sees in the menu (`manage` = owner or space admin, `edit`/`view` = shared with the person)
- manage, published: all three groups. Open page only if public with an address; Move to a space… only where a move can succeed (no other space, or not Admin of the current one: absent).
- edit / view (shared): group 1 (Copy link, Reload; no Open page); group 2 whole (Add a comment is offered to both, as the bar's Comment button was); no Access group.
- manage, archived or removed page: group 1 empty and not drawn, no separator before group 2; group 2 has only Show bubbles / Show resolved (Add a comment, All comments need the page shown); no Access group (needs published).
Not run in a browser as separate cases: the role and archived variants (the conditions are the ones the old menu used); only the owner-of-a-public-page menu was seen and checked in screenshots.

## Acceptance criteria
1. One row at 1280, 820, 600, 390, public and private page, long title: screenshots (not in the repository) in `/tmp/claude-0/s/646247094658/scratchpad/`: `t0218-1280.png`, `t0218-820.png`, `t0218-600.png`, `t0218-390.png`, `t0218-600-menu.png`, `t0218-820-arcade.png`, `t0218-1280-menu.png` (plus private variants `t0218-private-*.png`, `t0218-340.png`, `t0218-320-menu.png`). I looked at each: nothing wraps, overlaps or is cut off except the title's ellipsis. The private page at 390/600 I viewed in an earlier render of the same layout before the thresholds moved; the later private shots were taken but only the public ones were re-inspected.
2. At 820 px the bar has no Comment button and the menu's Add a comment starts a comment (page-view-react). Changed by the addition: the menu has it also at a wide width.
3. The tag shows the count, opens/closes the list and follows a new comment: the existing `Comments (2)` → `(3)` steps in page-view-react and the open/close helpers in the other tests, unchanged.
4. The notice is gone after about 2 s with no timer in product code and shows again on a second copy: new steps in page-view-react (copy, see, gone, copy, see, gone).
5. Test changes: see below.
6. Checks: see below.

## Test changes
- `page-view-react.test.mjs`: added the notice-goes-away/second-copy steps and the 820 px step (one row, no Comment button, Comments tag, menu's Add a comment starts a comment); imported `pressMenu`. Nothing weakened.
- `app-comment-write-react.test.mjs`, phone test only (390 wide): three clicks of the bar's `Comment` button (lines 633, 651, 682) changed to `pressMenu(p, "Add a comment")`, because the button is no longer in the bar on a phone. Locator only.
- No test needed a change for the Comments button becoming a tag (it is still a `button` named `Comments (N)`).

## Checks
- `npm run check`: passes (both tsc projects). `npm run lint:react`: passes, no warnings. `npm run build:app`: builds.
- `npx vitest run --config vitest.browser.config.ts page-view-react app-comments-react app-comment-write-react page-state-react spaces-react stay-signed-in no-sideways-scroll-react app-react page-invites-react`: 9 files, 79 tests, all pass (the last full run; the build was re-run while it was running, with the same source).

## Not done / not verified
- Page-invites (shared guest at 1280) was run; the guest sees Comment in the bar at that width.
- No test of the Move to a space… item from the page view (offer rule shared with the Pages list; not exercised in a browser here).
- Role/archived menu variants not exercised (see above).
