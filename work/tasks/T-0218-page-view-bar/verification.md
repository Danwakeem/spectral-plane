---
task: T-0218
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 40b57664ccec698850ba4857e983c450486514df
verdict: pass-with-notes
---

# T-0218 verification

Change reviewed: `7dc964a..0d3f621` (contract commit and one implementation commit). Product files: `workers/api/app/src/routes/page-comments.tsx`, `workers/api/app/src/app.css`, `workers/api/app/src/components/space-move-dialog.tsx`. Test files: `app-comment-write-react.test.mjs`, `page-view-react.test.mjs`.

## What I ran

| Command | Result |
| --- | --- |
| `npm run build:app` | builds (only the usual chunk-size warning) |
| `npm run check` | passes (both tsc projects) |
| `npm run lint:react` | passes, 0 warnings |
| `npx vitest run --project workers` | 63 files, 1605 tests, all pass |
| `npx vitest run --config vitest.browser.config.ts page-view-react app-comments-react app-comment-write-react page-state-react spaces-react stay-signed-in no-sideways-scroll-react app-react page-invites-react` | 9 files, 79 tests, all pass |
| A throwaway Playwright probe, not committed (`/tmp/spectral-plane/T-0218-review/probe.mjs`), against the local stack with the GitHub stand-in | see below |

The probe signed in seven people: the owner, a person with a `view` grant, a person with an `edit` grant, and a space's Contributor, Viewer and a second Admin who did not make the page. The grant and space rows were added in SQL, as `spaces-react` does. It used pages with long titles (one public, one private, one archived, one moved). Screenshots were taken at deviceScaleFactor 1.

## Acceptance criteria

1. **One row at every width, public and private, long title.** I measured the bar and took screenshots at 1280, 960, 820, 600, 390 and 340 wide (also 320), for a public and a private page, in light, dark and Arcade. That is 36 cases. Every case is one row: 45 px tall from 820 up, 53 px on a phone with 40 px touch targets. No item overlaps another, none lies outside the bar, and nothing is cut off except the title's ellipsis. The document never scrolls sideways. What the bar holds at each width:
   - 1280 and 960: Pages, title, visibility, version, Comments (N), Copy link, Comment, ⋯.
   - 820: version and Comment drop out of the bar.
   - 600 and 390: Copy link drops out too (it is in the menu, as before).
   - 340 and 320: the Comments tag drops out; "All comments (N)" is in the menu.

   Width left for the title: 633 px at 1280, 313 at 960, 361 at 820, 298 at 600, **88 at 390** ("Quarterl…", private "Quarter…"), and 159 at 340, where the tag has gone. The title stays readable but is short at 390 (S-1).
   - For a person the page is shared with, at 960 the owner's name and the role tag leave the title 89 px ("Quarterl…"). It has 226 px at 600.
   - In Arcade the Comments tag is square like the other tags. In dark mode the tags and buttons read correctly.
   - The archived page shows "version 1 · archived" and no Comments tag, as before.
2. **Comment where there is room, and Add a comment in the ⋯ menu.** The Comment button is in the bar at 1280 and 960. It is not visible at 820, 600, 390 or 340 (the probe counted visible buttons, and `page-view-react` checks it at 820).
   - Wide screen: "Add a comment" in the menu starts picking (the hint shows), and Whole page then opens the compose card.
   - Phone (390, touch): tapping "Add a comment" in the menu starts picking. Whole page opens the bottom sheet with the focus in `#compose-note`, Save stores the comment, and the count goes 1 → 2.
   - The addition supersedes the earlier "at a wide width the menu does not have it": the menu has the item at every width, as the addition asks.
3. **The Comments tag.**
   - Count: it reads "Comments (0)", then "Comments (1)" right after a comment is saved from the bar, and "Comments (2)" after one is saved on the phone. "All comments (N)" in the menu follows the same count.
   - Opening and closing: `aria-expanded` goes false → true → false, and the comments section shows and hides with it.
   - Keyboard: it is in the tab order right after the visibility tag (Comments, Copy link, Comment, More). Enter opens the list and Space closes it. It shows the focus outline.
   - Touch: it is 110×40 px at 390 on a phone, and ⋯ is 40×40.
   - On the phone sheet the tag shows its pressed (accent) state while the sheet is open.
4. **The copied notice goes away.**
   - Public wording ("Public link copied. Anyone with it can open the page."): gone 2.38 s after the click. A second copy shows it again.
   - Private wording ("Link copied. It opens only for people with access to this page."): gone after 2.43 s, and shown again on a second copy.
   - A copy made 1.5 s into a showing restarts the notice: it went 2.86 s after that copy.
   - The clipboard held the public link and the app link respectively.
   - The notice is `role="status"`. A failed copy (clipboard write rejected) shows `role="alert"` with the link and is still there after 3.5 s.
   - Under emulated `prefers-reduced-motion: reduce`, the animation still runs (`notice-away 0.3s 2s`) and the notice goes away after 2.6 s. Nothing gets stuck.
   - No timer is involved: the notice is removed on `animationend` and remounted by its `key`. A grep of the diff for `useEffect|useLayoutEffect|useInsertionEffect|setTimeout|setInterval|eslint-disable|requestAnimationFrame` finds nothing.
5. **Test changes.**
   - `app-comment-write-react`: three `getByRole("button", { name: "Comment" }).click()` in the phone test became `pressMenu(p, "Add a comment")`. That changes the locator only, because the button is no longer in a phone's bar. Every assertion after it (the hint, the sheet, the snapshot text, Save) is unchanged.
   - `page-view-react`: it adds copy → seen → gone → copy → seen → gone. It also adds, at 820: no visible Comment button, bar under 60 px, the Comments (3) tag, and "Add a comment" from the menu showing the hint.
   - Nothing was weakened or removed.
6. **Checks.** All pass (table above).

## The Addition (grouped ⋯ menu)

- **Order and labels.** The order is: Open page, Copy link, Reload; separator; "Comments" (Add a comment, Show bubbles, Show resolved, All comments (N)); separator; "Access" (Sharing, Make private…/Make public…, Move to a space…). This matches the founder's order. The menu uses `DropdownMenuGroup`, `DropdownMenuLabel` and `DropdownMenuSeparator`. Screenshots at 1280 in light and in Arcade dark look right: the Arcade menu has square corners and a 2 px outline, and its labels use the heading font.
- **Each role, seen in the browser:**

| Person | Bar | Menu |
| --- | --- | --- |
| Owner, public page | visibility tag, version, Comments, Copy link, Comment | all three groups; Open page; Make private…; Move to a space… |
| Owner, private page | as above | no Open page; Make public…; Move to a space… |
| `view` grant | owner's name, "Can view and comment", version, Comments, Copy link, Comment | Copy link, Reload / Comments group. No Access group: no label, no separator |
| `edit` grant | "Can edit" | same as the `view` grant |
| Space Contributor | "Shared with you", "Can edit" | same as the `view` grant |
| Space Viewer | "Can view and comment" | same as the `view` grant |
| Space Admin who made the page | Public tag | all three groups, with Move to a space… |
| Space Admin who did not make the page | Public tag, so role `manage` | all three groups, with Move to a space… (targets: Personal) |
| Owner, archived page | — | only "Comments": Show bubbles (disabled) and Show resolved. Group 1 and its separator are not drawn, and there is no Access group |

- **What each role is offered matches the server.**
  - Comments are taken from `view` roles up. Copy link and Reload are reads.
  - Sharing, visibility and the move are shown only to `manage`.
  - The move is offered only where `moveMyPagesToSpace` takes it: the page's owner in Personal, or Admin of its space, and only when there is a target.
  - A Contributor is not offered the visibility switch, although `spacePageOf` would take it from them. That is how the menu already behaved, not something this change introduced.
- **Move to a space… from the page view, as the owner:**
  - The dialog says "It leaves its folder" (the wording fix). It offered Other room and Team room, both Admin.
  - After Team room: the notice "Moved to Team room." showed and went away by itself. The address stayed `/pages/<id>`. "Pages" now leads to `/pages?space=<Team room>`, and in D1 the page's owner is the space.
  - Inside the space the menu still offers the move, with targets Personal and Other room.
  - Moving back to Personal: "Moved to Personal.", and "Pages" leads to `/pages`.
  - The non-maker Admin is offered the move with Personal as its target. I did not run that move.
  - Worker's choice: after a move the page view stays on the page and reads it again. That is correct.
- **Existing behaviour checked in the browser:**
  - Sharing from the menu opens "Share this page" with `?sharing=1`, and Escape closes it.
  - Make private… and Make public… open their confirmation dialogs and switch the page; the bar then shows Private or Public.
  - Open page links to the public `/a/` address. Reload works.
  - The version tag shows from 960 up.
  - The shared-with-me page view shows the owner's name and the role.
  - `stay-signed-in`, `app-comments-react` (the comment popover and sidebar, with T-0200's Escape rules) and `page-invites-react` all pass.
- **Focus when the menu closes.** Closing the menu otherwise still returns focus to ⋯: after Escape with nothing open, after switching Show resolved and pressing Escape, and after "Copy link" from the menu. Focus is not returned to ⋯ while a comment is being started. On the phone this keeps the focus in the note's field, as the worker intended.

## Blocking findings

None.

## Suggestions

- **S-1:** The title is short on the most common phone width. At 390 it gets 88 px ("Quarterl…", private "Quarter…"), less than at 340 (159 px), because the Comments tag drops out only below 22rem. For a person a page is shared with, at 960 the owner's name leaves 89 px. Ways to fix it:
  - show only the icon and count in the tag below about 26rem;
  - hide the owner's name below about 72rem.
- **S-2:** The "Comments" and "Access" labels are not tied to their groups: the groups have no `aria-labelledby`. A screen reader moving through the menu items will not hear the group names. Giving each `DropdownMenuGroup` an `aria-labelledby` pointing at its label would fix that.
- **S-3:** In two cases focus falls to `<body>`, so a keyboard user loses their place:
  - after "Add a comment" from the menu at a wide width, while picking (the bar's Comment button, which becomes disabled, did the same before);
  - after a successful "Move to a space…".

  Focusing the hint's "Whole page" button, or the ⋯ trigger after a move, would keep their place.
- **S-4:** Escape pressed inside the ⋯ menu while picking or composing also cancels the comment: the menu's keydown reaches the root `onKeyDown` through React's portal bubbling. The handler is unchanged by this diff, so I judged this as already happening before, from the code; I did not run the base branch.
- **S-5:** The notice is remounted with its text already in it on every copy (its `key`). Some screen readers do not announce a live region that is inserted with its content. A live-region container that is always there, filled on each copy, would be announced more reliably. Not checked with a screen reader.
- **S-6:** On a phone the Comments tag is 40 px tall for touch, so it looks taller than the Public tag beside it. This is a matter of appearance only.

## What I could not verify

- What a real screen reader announces (the live region, and the menu's group labels as read).
- The non-maker space Admin actually moving a page: I saw the offer and its targets, not the move.
- A person in no shared space: by the code (`canIn().moveSpace` needs a target) the move is not offered, but I did not see it in a browser.
- A page taken down by Spectral Plane (`removed`): it uses the same conditions as archived.
- The comment bubbles inside the frame: the probe did not press one. The popover's Escape and focus rules are covered by `app-comments-react`, which passes.
- A comparison against the base branch in the browser: claims about earlier behaviour (S-3, S-4) come from reading the code.

## Note from the executive

The branch was reviewed at `0d3f6215e38f1270a0f88a20327a97e1519cb739`, built on the T-0214 branch. After T-0214 merged as #271 it was replayed onto `main` with no conflict; the code commit is now `40b57664ccec698850ba4857e983c450486514df` and `reviewed_head` points to it. No code differs from what was reviewed. Checks were run again on the replayed branch (see the pull request).
