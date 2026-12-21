---
id: T-0218
title: "Page view bar: one row, comments as a tag, the copied notice goes away"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-21, with a screenshot of the app's page view on a narrow tablet window: the title row has the title, the "Public" tag and the ⋯ menu; the "Comment" and "Comments (0)" buttons wrapped onto a second row, right-aligned; under them the notice "Public link copied. Anyone with it can open the page." stayed.

Their words: "Whenever you copy a public link, that message should disappear shortly after copying. Maybe, I don't know, 2 seconds or something. And we shouldn't be stacking the menu on the right side like that. If we don't have enough space for the comment buttons, those should go in the triple dot menu. And next to public, … the comments should become a tag next to public where it says comments and then shows the count."

## Scope
In the React app's page view (`workers/api/app/src/routes/page-comments.tsx` and what it uses):
1. The bar is one row at every width. It never wraps onto a second row.
2. The "Comments (N)" button becomes a tag beside the visibility tag, in the same tag style (square in Arcade like the others): the word "Comments" and the count. Pressing it opens and closes the comments list exactly as the button did (same accessible name pattern, `aria-expanded` kept). It shows for every role that can see comments, also at count 0.
3. "Comment" (start a comment) stays a button in the bar where there is room. Where there is not, it is not shown in the bar and is an item in the ⋯ menu instead; the same for the Comments tag if even it does not fit (then the ⋯ menu has "Comments (N)"). The title truncates before anything is dropped below a sensible minimum. Decide "room" with CSS (container queries or breakpoints), not by measuring in script; an item is offered in exactly one place at a time (not in the bar and the menu at once).
4. The notice after Copy link (both wordings, public and private) goes away by itself about 2 seconds after it appears, and a second copy shows it again. FDN-027 forbids timers: use a CSS animation and remove the notice on its `animationend` (or leave it non-rendered by CSS and keyed by the copy). It must still be announced to a screen reader (keep its live region). Other notices on the page view that report a failure stay until dismissed as today.
5. One wording fix in `workers/api/app/src/components/space-move-dialog.tsx` (T-0214's review, S-1): "It leaves their folder" becomes "It leaves its folder" for one page.
- Out of scope: the Pages list's own notices; the chat preview (`page-preview.html`); the comment popover and sidebar themselves; any route or capability.

## Addition: the ⋯ menu is grouped (founder, 2026-12-21)
The founder: "we need a little bit of hierarchical organization in this menu maybe we have a open Page, copy link, and reload at the top without a grouping label then we have comments group with the add a comment, show bubbles, show resolved, all comments menu items. Then we have an access group with sharing, make private and move in it."
The page view's ⋯ menu has three parts, in this order, with a separator between them:
1. No label: Open page, Copy link, Reload.
2. A group labelled "Comments": Add a comment (starts a comment, as the bar's Comment button does), Show bubbles, Show resolved, All comments (opens the comments list, with the count). Add a comment and All comments are in the menu at every width, also when the bar shows the Comment button and the Comments tag; this replaces the contract's earlier "an item is offered in exactly one place at a time" and its acceptance criterion 2's "at a wide width the menu does not have it".
3. A group labelled "Access": Sharing, Make private… / Make public… (whichever applies), and Move to a space… (opens the dialog T-0214 added, with the same offer rule as on the Pages list: only where the move can succeed; after a move the page view goes to the page in its new space or back to the list, whichever is simpler and correct; say which).
Each item appears only for a role that may use it, as today; a group with no items for the person is not shown, label and separator included. Use the menu component's own label and group parts (shadcn/ui `DropdownMenuLabel`, `DropdownMenuGroup`, `DropdownMenuSeparator`) so it reads correctly to a screen reader and looks right in every theme including Arcade. Add a screenshot of the open menu at 1280 wide as `t0218-1280-menu.png` in the same scratchpad folder, and say in the result what each role sees.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions.

## Acceptance criteria
1. At 1280, 820, 600 and 390 wide, in a public page and a private page, with a long title: one row, nothing overlapping or cut off wrongly; screenshots of each in the result's evidence (not in the repository).
2. At a width where the Comment button does not fit, the ⋯ menu has "Comment" and it starts a comment as the button does; at a wide width the menu does not have it.
3. The Comments tag shows the count, opens and closes the list, and the count follows a new comment.
4. The copied notice is gone about 2 s after Copy link without any timer in product code, and shows again on a second copy.
5. Existing browser tests that used the Comments button or the copied notice are updated only as far as the new shape requires (say each change and why; do not weaken what they check). One assertion for the notice going away and one for the menu item at a narrow width are added to an existing page-view browser test; no new test file unless needed.
6. `npm run check`, `npm run lint:react`, `npm run build:app`, and the browser tests `page-view-react`, `app-comments-react`, `app-comment-write-react`, `page-state-react`, `spaces-react`, `stay-signed-in`, `no-sideways-scroll-react` pass.

## Budget / stopping condition
About 90 tool steps. Do not use `git stash`. Never run `playwright install` (run browser tests with `npx vitest run --config vitest.browser.config.ts <names>`), never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
