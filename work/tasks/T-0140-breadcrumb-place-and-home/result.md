# T-0140 result

## Built
- `workers/api/app/src/routes/pages.tsx`: the folder path (`nav aria-label="Folder path"`) moved from above the tabs to directly under the Published / Archived row and above the status line and the Pinned strip (with no strip: above the folders and pages). It shows exactly when it did before (in a folder, not in a search, on both tabs). Its first step now reads "Home"; it still links to `/pages` and is still a drop target. Spacing: the tabs row has `mb-3` when the path follows and keeps `mb-6` otherwise (the skeleton-position test in `stay-signed-in` depends on the 24 px at the top level); the path has `mb-4`.
- `workers/api/DESIGN.md`: new bullet "The folder path (T-0140)" and the drop-target sentence.

## Strings
Changed (each means the top level of the folder tree):
- The first crumb: "Pages" to "Home" (`pages.tsx`).
- `pathLabel` for the top level (`lib/folders.ts`): "Pages" to "Home". This gives "Moved X to Home." and "What was in it is now in Home." (delete folder notice).
- The crumb's drop target label (screen-reader drag announcement): "the top level of Pages" to "Home".
- The delete-folder dialog's `up` text (`folder-dialogs.tsx`): "the top level of Pages" to "Home".
- The Move dialog's first row: "Pages (the top level)" to "Home (the top level)".
- The New folder dialog's words: "It is made at the top level of Pages." to "It is made in Home."

Left alone:
- Nav item "Pages", the page heading "Pages", document title, the address `/pages`: they name the screen, as the contract says.
- "Back to Pages" links (folder not found in `pages.tsx`, error page in `layout.tsx`): they mean the Pages screen, not the tree's top level.
- Comments and tests that say "Pages" for the screen (headings, nav links).

## Tests
- `folders-react.test.mjs`: the two drags onto the first crumb now find the link "Home".
- `pins-react.test.mjs`: new helper `pathUnderTabsAboveStrip` asserts tabs, then path, then Pinned strip, top to bottom, inside a folder at 1280 wide and at 390 wide (the phone case also checks no sideways scroll there). One screenshot added (`pins-folder-phone-light`).
- No new test files; the no-sideways-scroll test passes unchanged.

## Checks
- `npm run lint:react`: clean. `npm run check`: clean.
- `npm run test:browser`: 34 files passed; 396 tests passed, 3 skipped (not ours). An earlier full run had one failure, the new phone assertion reading a box before the folder had rendered (fixed by waiting for the path, tabs and strip first); `pins-react` and `folders-react` then passed 3 runs in a row.
- `scripts/work-check lint`: run before the commit.

## Screenshots (1 pinned page, inside folder "Work")
At 1280 and 390 wide, light, Normal theme: order is tabs, path ("Home > Work"), Pinned, folder's cards, with even spacing (about 24 px between the tabs row and the path, 24 to 40 px after it). The path text fits at 390 with no sideways scroll. Arcade theme not looked at.

## Not done / suggestions
- The path is not shown at the top level (as before), so "Home" is only visible inside a folder.
