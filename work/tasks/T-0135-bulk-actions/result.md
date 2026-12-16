# T-0135 result

## Built
- `workers/api/app/src/components/bulk-dialog.tsx` (new): the confirmation for a bulk Make public or Archive (shadcn AlertDialog). It says "Make N pages public?" or "Archive N pages?", lists the titles in a scrolling list, and uses the one-page dialogs' wording.
- `workers/api/app/src/routes/pages.tsx`: the bar now offers, for the ticked pages of the open tab and with the cards' own words:
  - Published tab: Make public… (dialog), Make private (no dialog), Archive… (dialog).
  - Archived tab: Restore.
  - Both tabs: a **More** menu with Pin and Unpin.
  - Move to… and Clear as before. Each action is disabled when it would change nothing for the ticked pages (all already public, all already pinned, ...). Ticked folders are left out of the new actions; folders alone leave all of them disabled. The tabs are now controlled (`useState`) so the bar knows which view is open.
  - `runBulk` calls the existing one-page functions (`setVisibility`, `archivePage`, `restorePage`, `setPinned`) once per page, one after another. All succeed: selection clears, list is read again, one status line. Some fail: the done ones leave the selection, failed ones stay ticked, an alert says "2 of 3 pages made private. 1 page was not changed because it is not among your pages. It stays ticked."
  - On a phone the bar already wraps (`flex-wrap`); the less common actions (Pin, Unpin) are in the More menu at every width.
- `workers/api/README.md`: section "Bulk actions on Pages (T-0135)".
- Contract line 4 set to `in-review`; the coordinator's contract edit (every one-page action in bulk) is kept and committed.

## Route
No new `/_api/` route and no capability change: the existing `visibility`, `take-down`, `put-back` and `pin` routes are called once per page. Each page is authorized by the same capability as the one-page action. No change to take-down, put-back, authorization or any content security policy. No Worker code touched.

## Tests
New `workers/view/browser-test/bulk-react.test.mjs` (5 tests): private at once then public after the dialog (titles listed, Cancel changes nothing, links serve 404/200 accordingly); a ticked folder is left out and folders alone disable the actions; pin and unpin with the disabled rule; archive two with the dialog (links 404, they appear under Archived, the three published-only actions are absent there) then Restore (links 200 again); one page refused (the visibility route is made to answer not_found for one page): the others done, the refused one stays ticked, the message; no policy violations.

## Checks
- `npm run lint:react`: clean. `npm run check` (tsc, Worker and app): clean.
- `npm run test:browser`: 33 files, 354 passed, 3 skipped (not ours). `bulk-react` run 3 times in a row (including inside the full run): 5/5 each.
- `npx vitest run --project workers`: 47 files, 1279 tests passed (Worker not touched).
- `scripts/work-check lint`: run before the commit.

## Not done / suggestions
- Phone width not checked by screenshot; the bar wraps. Arcade theme not looked at.
- Bulk actions run sequentially, one request per page, so a large selection takes as many round trips; fine at this stage.
- A bulk Pin of many pages revalidates once at the end, not per page.

## Founder proof (2026-12-16)
The founder, after using the bar in production: "Bulk actions are working great."
