# T-0226 result

Code commit: ce204e4.

## Changed
- `routes/page-comments.tsx`: "Move to a space…" left Access and sits in an "Organize" group between Comments and Access, drawn (with its separator) only when `canMoveSpace`. Access always keeps Sharing (it is drawn only for `manages && published`), so it is never empty. Condition, icon, wording and handler unchanged.
- `components/ui/dropdown-menu.tsx` (S-1): `DropdownMenuGroup` sets `aria-labelledby` only when a direct child is a `DropdownMenuLabel` (`React.Children` check, no effects).

## Acceptance criteria
1. Screenshots at 390 px, 2x? Not at 2x: the throwaway test used the default device scale factor 1 (not done as specified). Files: /tmp/claude-0/s/646247094658/scratchpad/t0226-view-move.png (Move offered), /tmp/claude-0/s/646247094658/scratchpad/t0226-view-no-move.png (not offered). The menu structure read from the DOM: with Move `group --- group --- group --- group` (unlabelled, Comments, Organize [Move to a space…], Access [Sharing, Make public…]); without `group --- group --- group`. No empty group or doubled separator. I did not view the images myself.
2. Throwaway Playwright test (copy in /tmp/spectral-plane/T-0226/zz-t0226.test.mjs, deleted from the repo): page view menu groups: unlabelled group label=null (no attribute), Comments/Organize/Access resolve to their label element; page card menu: unlabelled "Copy link" group null, Organize and Access resolve. No MISSING.
3. `npm run build:app`, `npm run check`, `npm run lint:react` pass; `npx vitest run --config vitest.browser.config.ts page-view-react spaces-react app-comments-react app-react no-sideways-scroll-react`: 5 files, 52 tests pass.

## Tests adapted
None.

## Not verified
Screenshots are at scale 1, not 2x, and unviewed.
