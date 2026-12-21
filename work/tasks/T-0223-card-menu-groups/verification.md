---
task: T-0223
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 1157f69d9d675abd8c68b6b0c23c2e97fd130a03
verdict: pass-with-notes
---

# T-0223 verification

Change reviewed: `origin/main` (9ba1dee) `..739a8bc` (contract, code commit 48e18fc, contract update). Product files: `workers/api/app/src/components/page-card.tsx`, `workers/api/app/src/components/ui/dropdown-menu.tsx`. Test files: `app-comments-react.test.mjs`, `no-sideways-scroll-react.test.mjs`, `spaces-react.test.mjs`.

## What I ran

| Command | Result |
| --- | --- |
| `npm run build:app` | builds (only the usual chunk-size warning) |
| `npm run check` | passes (both tsc projects) |
| `npm run lint:react` | passes, 0 warnings |
| `npx vitest run --config vitest.browser.config.ts app-react folders-react pins-react bulk-react spaces-react page-invites-react page-view-react no-sideways-scroll-react app-comments-react app-comment-write-react spaces-manage-react` | 11 files, 93 tests, all pass |
| A throwaway Playwright test, not committed (`/tmp/spectral-plane/T-0223-review/card-menu-review.test.mjs`), against the local stack with the GitHub stand-in | passes; output below |
| `git diff origin/main..HEAD -- workers` searched for `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error` | none added |

The throwaway test signed in an owner and a second person, took one of the owner's pages down with the founder key (removed), moved another into a new space, added the second person to the space in SQL as Viewer and then as Contributor, and for each case read the open menu's structure (groups, labels, separators, items) and every `aria-labelledby` in it, at 390 px. As Viewer and Contributor it then clicked the card's title and opened the page view's ⋯ menu.

```
REMOVED      [Comments] | [<Organize> Pin, Move to…]
VIEWER       [Copy link] | [<Organize> Pin]
VIEWER VIEW  page view opened; [Copy link, Reload] | [<Comments> Add a comment, Show bubbles, Show resolved, All comments (0)]
CONTRIBUTOR  [Copy link] | [<Organize> Pin, Move to…] | [<Access> Make public…]
CONTRIBUTOR VIEW  page view opened; same menu as Viewer
aria-labelledby: "Organize", "Access", "Comments" resolve; the unlabelled first group of the card menu and of the page view's menu point at an id that does not exist (e.g. MISSING(_r_o_))
```

## Item by item, old menu against new

Old order (flat): Comments (always), Pin/Unpin (always), Move to… (`can.file`), Move to a space… (`can.moveSpace && published`), Make public…/Make private… (`can.visibility && published`, `disabled={busy}`), Sharing… (`can.share && published`), Copy link (`published`), Let visitors change data… (`can.visibility && published && public`, `disabled={busy}`), then separator + state action. In the new code every item has the same wording, icon, condition, `disabled` and handler; only Comments changed, to `!published`. The new order is the contract's (Sharing… now before Make public…).

| Card | Before | After (by the code; * = also seen in a browser) |
| --- | --- | --- |
| Own public, Personal | Comments, Pin/Unpin, Move to…, Move to a space…¹, Make private…, Sharing…, Copy link, Let visitors…, — Archive | Copy link \| Organize: Pin/Unpin, Move to…, Move to a space…¹ \| Access: Sharing…, Make private…, Let visitors… \| Archive * (worker's screenshot) |
| Own private, Personal | same without Let visitors…, with Make public… | Copy link \| Organize \| Access: Sharing…, Make public… \| Archive * |
| Space, Admin | Comments, Pin, Move to…, Move to a space…¹, Make public…², Sharing…, Copy link, — Archive | Copy link \| Organize: Pin, Move to…, Move to a space…¹ \| Access: Sharing…, Make public…² \| Archive * |
| Space, Contributor | Comments, Pin, Move to…, Make public…², Copy link | Copy link \| Organize: Pin, Move to… \| Access: Make public…² (no Access group when the space forbids public pages) * |
| Space, Viewer | Comments, Pin, Copy link | Copy link \| Organize: Pin * |
| Archived (Personal or Admin) | Comments, Pin, Move to…, — Restore (if it has a put-back) | Comments \| Organize: Pin, Move to… \| Restore * (worker's screenshot) |
| Removed | Comments, Pin, Move to… | Comments \| Organize: Pin, Move to… * |
| "Shared with me" | no ⋯ menu (`SharedCard` in `routes/pages.tsx`, not `PageCard`) | unchanged; the whole card is the title link to `/pages/<id>` |

¹ only when there is a place to move to. ² only when the space allows public pages.

No empty group, stray label or extra separator is possible: the first group always has exactly one item (Comments when not published, Copy link when published); Organize always has Pin/Unpin; the Access group and its separator are drawn only under `published && (can.share || can.visibility)`, which guarantees Sharing… or the visibility switch; the state action keeps its own separator and is drawn only when there is an action. The menu fits a 390 × 844 screen in every screenshot (worker's four, my two).

## The tile opens the page view

A published `PageCard`'s title is a stretched link to `/pages/<id>` whenever `page.state === "published"`, independent of space, role or tab, and it is the same address the removed Comments item linked to, so nothing that was reachable through the item became unreachable. Seen in a browser as a space Viewer and a Contributor (the page view opened, with "Add a comment" in its menu), and covered for an owner's card by the three changed tests. "Shared with me" cards never had the item; their tile link is unchanged. Archived and removed cards are not links, and they keep the Comments item. No blocking finding here.

## The dropdown component change

`DropdownMenuGroup` makes an id with `React.useId()` (stable across renders), provides it through a context, and sets `aria-labelledby={id}` before `{...props}` (a caller can still override it). `DropdownMenuLabel` reads the context and sets `id` before `{...props}`. No effect, no timer. Every labelled group in the app is now named by its label: the card's "Organize" and "Access", the page view's "Comments" and "Access" (T-0218 S-2), and also the top bar's Appearance menu ("Mode", "Theme"), which the result does not mention. The account menu's `DropdownMenuLabel` is outside any group and gets no id, as before. No menu's content or behaviour changed; all 93 browser tests pass.

The unlabelled group does get a dangling `aria-labelledby` (confirmed above: the card menu's first group on every card, and the page view's first group). Browsers ignore an IDREF that resolves to nothing, so the group is simply unnamed, as it was before, and no screen reader announces anything wrong; but axe and Lighthouse report it (`aria-valid-attr-value`). It does not fail an acceptance criterion (criterion 4 is that labelled groups are announced with their label, which holds) and breaks nothing, so by the AGENTS.md standard it is a suggestion (S-1).

## Changed tests

No assertion was removed or loosened; each change replaces the way to the page view (the removed menu item) with the tile, and keeps the `waitForURL` and the page-view assertion after it.

- `app-comments-react.test.mjs` line ~171 ("the commenting view"): three lines (open ⋯, wait for Comments, click Comments) become one click on the card's title link `/Q3/`; the same `waitForURL(/pages/<id>)` and the frame's `h1` assertion follow. The wait for the menu item was a step, not an assertion of the feature, and the item no longer exists on a published card.
- `app-comments-react.test.mjs` line ~630 ("a hostile page in the view", the page in a folder): open ⋯ + click Comments become a click on the title link "Folder plan"; the same URL and `h1` assertions follow.
- `no-sideways-scroll-react.test.mjs` ("the commenting view", every width/scheme/theme combination): open ⋯ + click Comments become a click on the title link; the URL, heading and `noSideways` checks are unchanged.
- `spaces-react.test.mjs` `menuOf`: the "menu is open" wait now looks for Copy link instead of Comments. Every card it opens is published, so the wait is as strict as before.
- The archived-page test that presses "Comments" in the menu (`app-comments-react.test.mjs` line 435) is unchanged and passes.

Unused code: `MessageSquareIcon` is still used (archived cards' Comments item and the open-comments badge); nothing from the removal is left unused (lint and tsc pass).

## Findings

None blocking.

## Suggestions

1. **S-1, dangling `aria-labelledby` on an unlabelled group** (`workers/api/app/src/components/ui/dropdown-menu.tsx`, `DropdownMenuGroup`). Set the attribute only when the group has a label, without effects. Two simple ways: (a) in `DropdownMenuGroup`, compute `const labelled = React.Children.toArray(props.children).some((c) => React.isValidElement(c) && c.type === DropdownMenuLabel)` and pass `aria-labelledby={labelled ? id : undefined}`; this covers every use in the app today (the label is always a direct child); or (b) give `DropdownMenuGroup` an optional `label` prop that renders the `DropdownMenuLabel` itself with the id, and set `aria-labelledby` only then. Either removes the audit error from the card's first group and the page view's first group.
2. `result.md` says the "Shared with me" menus "follow from the same code". They do not have a menu at all (`SharedCard`); the statement is harmless but inaccurate.
3. The card puts Move to a space… under "Organize" while the page view puts it under "Access". That is what the contract asked; if the founder wants the two menus to read the same, it is a one-line move in either file.
4. The result does not mention that the top bar's Appearance menu groups ("Mode", "Theme") are now named for screen readers too; worth a line, since it is a change outside the card.

## Note from the executive

After this review the branch was replayed onto `origin/main` b067ce1 (T-0222, #279, which changes only `routes/page-comments.tsx`); no conflict and no file of this task changed. `reviewed_head` now names the replayed commit (1157f69d9d675abd8c68b6b0c23c2e97fd130a03; it was 739a8bc). The checks were run again on the replayed branch. S-1 (an unlabelled menu group names a label that is not there) is left as a follow-up.
