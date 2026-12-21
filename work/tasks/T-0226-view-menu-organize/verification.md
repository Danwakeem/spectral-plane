---
task: T-0226
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: c3a11630a5ad645e00428b8be068e939211ceed3
verdict: pass-with-notes
---

# T-0226 verification

Reviewed `git diff origin/main...HEAD` (product files: `workers/api/app/src/routes/page-comments.tsx`, `workers/api/app/src/components/ui/dropdown-menu.tsx`) in `.worktrees/T-0226` at `c3a1163`.

## What I checked

### 1. The page view's ⋯ menu (scope 1)
From the code (`page-comments.tsx` 572–655): "Move to a space…" left the Access group and sits in a new `{canMoveSpace && (<><DropdownMenuSeparator /><DropdownMenuGroup><DropdownMenuLabel>Organize</DropdownMenuLabel>…)}` block, between Comments and Access. Condition (`canMoveSpace`), icon (`ArrowRightLeftIcon`), wording ("Move to a space…") and handler (`setMoving(true)`) are identical to `origin/main`. No other item moved.

Empty groups / doubled separators, by case:
- `canMoveSpace` (line 415) is `manages && published && …`, and Access is drawn for `manages && published` with Sharing always in it, so Organize never appears without Access after it and Access is never empty.
- The Comments group is always drawn and never empty (Show bubbles/Show resolved are unconditional), so every separator sits between two non-empty groups; the first group's separator is guarded by the same condition as the group.
- Owner, shared space: unlabelled · Comments · Organize · Access. Owner, no shared space: unlabelled · Comments · Access. Space Viewer/Contributor and a person with a shared page (`role` view/edit, so `manages` false): unlabelled · Comments. Archived page: `published`/`framed` false → Comments only.

Confirmed in a browser (throwaway Playwright test, 390×844, deviceScaleFactor 2; copy kept at `/tmp/spectral-plane/T-0226-review/zz-t0226-review.test.mjs`, removed from the repo), shape of `[role=menu]` children and each group's `aria-labelledby` target text:
```
CASE view-no-move | group --- group --- group | [null: Copy link, Reload] [Comments: Add a comment, Show bubbles, Show resolved, All comments (0)] [Access: Sharing, Make public…]
CASE view-move    | group --- group --- group --- group | [null: Copy link, Reload] [Comments: …] [Organize: Move to a space…] [Access: Sharing, Make public…]
CASE viewer       | group --- group | [null: Copy link, Reload] [Comments: …]
CASE contributor  | group --- group | [null: Copy link, Reload] [Comments: …]
take-down status 201
CASE archived     | group | [Comments: Show bubbles, Show resolved]
CASE card         | group --- group --- group --- menuitem | [null: Copy link] [Organize: Pin, Move to…, Move to a space…] [Access: Sharing…, Make public…]
```
(The viewer/contributor cases are pages whose `artifacts.owner` was set to a space where the person is Viewer/Contributor.) No empty group, no doubled or trailing separator in any case. The person-with-a-shared-page case was reasoned from the code only (same branch as viewer: `manages` false).

Screenshots at 2x (780×1688 px, i.e. 390 px wide), looked at: `/tmp/claude-0/s/646247094658/scratchpad/t0226-view-move.png` (Copy link/Reload; Comments; Organize — Move to a space…; Access — Sharing, Make public…) and `/tmp/claude-0/s/646247094658/scratchpad/t0226-view-no-move.png` (same without Organize). Both read cleanly; the Organize group matches the card's order (Organize before Access).

### 2. `DropdownMenuGroup` `aria-labelledby` (scope 2, T-0223 S-1)
`dropdown-menu.tsx` 55–71: `aria-labelledby` is set only when `React.Children.toArray(children)` has a direct `DropdownMenuLabel` element; props spread after it, children passed explicitly. No effects, no timers, no lint suppressions (grepped the diff's added lines for `useEffect|useLayoutEffect|useInsertionEffect|setTimeout|setInterval|eslint-disable`: none).

Every use in `workers/api/app/src` (grep `DropdownMenuGroup|DropdownMenuLabel`): `page-card.tsx` 249 (no label), 267 (Organize, direct child), 289 (Access, direct child); `top-bar.tsx` 73 (Mode), 82 (Theme), both direct children; `page-comments.tsx` 574 (no label), 603 (Comments), 627 (Organize), 639 (Access), all direct. No label sits inside a fragment, a conditional or a wrapper component in a group. `top-bar.tsx` 165 is a `DropdownMenuLabel` outside any group (account menu): it gets `id={undefined}` as before; unchanged behaviour. The browser output above shows unlabelled groups carry no attribute and every labelled group's target exists (no `MISSING`), in the page view and the card menu.

### 3. Build, types, lint, browser tests
- `npm run build:app`: built (only the usual chunk-size warning).
- `npm run check`: exit 0.
- `npm run lint:react`: exit 0, no warnings.
- `npx vitest run --config vitest.browser.config.ts page-view-react spaces-react app-comments-react app-react no-sideways-scroll-react pins-react folders-react`: 7 files, 71 tests passed (112 s).
- No test was adapted (none reached Move through the Access group); matches `result.md`.

### 4. `result.md`
Accurate except that its screenshots were at scale 1 and unviewed, which it states; the 2x screenshots above replace them (acceptance criterion 1 now met).

## Blocking findings
None.

## Suggestions
- S-1. `dropdown-menu.tsx` 64: the direct-child check silently stops labelling a group if a future label is wrapped (in a fragment, a conditional component or a custom wrapper). Acceptable now (every use is direct); a one-line note in the comment at line 52 already says "direct children". If that ever bites, a `label` prop on `DropdownMenuGroup` would make it explicit.
- S-2. The page card's menu ends with a bare `menuitem` after a separator, outside any group (seen in the card case above). Pre-existing and out of scope; noted only because the view menu is now fully grouped.
