# T-0141 result

## Built
- `workers/api/app/src/components/bulk-bar.tsx` (new): the bar of ticked items. `barActions()` is the one list of actions (id, label, icon, group, disabled rule, what it runs, destructive, whether wide screens put it under More) for the open tab. Both layouts render from it, so which actions exist, their labels, when each is disabled and what each runs cannot drift apart.
  - Below `md` (phone): one row, "N selected" (still `role="status"`), an **Actions** button (named "Actions for the selected items"), and Clear. Actions opens the shadcn DropdownMenu with every action in this order, separators between groups: Move to…; Make public…, Make private; Pin, Unpin; Archive… (destructive style). In Archived: Move to…; Pin, Unpin; Restore. Items are at least 40 px tall (`max-md:min-h-10`); a no-op action is disabled.
  - From `md` up: unchanged (Move to…, Make public…, Make private, Archive… / Restore as buttons; Pin and Unpin under More; Clear).
  - The two are switched by Tailwind classes (`md:hidden`, `max-md:hidden`); no window measuring, no effects, no timers.
- `workers/api/app/src/routes/pages.tsx`: the bar markup is replaced by `<BulkBar>`; `runBulk`, the confirmations and the Move dialog are the same ones, called from the shared list. Breadcrumb, tabs and pinned strip are untouched.
- `workers/api/DESIGN.md`, `workers/api/README.md`: describe the phone bar and the shared list.
- Contract line 4 set to `in-review`.

## Screenshots (390 and 1280, deviceScaleFactor 1, normal theme)
At 390 the bar is one row about 65 px tall ("2 selected", Actions, Clear); the menu shows the six actions with separators, Make private and Unpin greyed, Archive… in red. At 1280 the bar is as before. Arcade theme not looked at.

## Tests
`workers/view/browser-test/bulk-react.test.mjs`, new test (6 in the file): at 390 the bar is under 70 px, nothing scrolls sideways, the wide buttons are not shown, Actions lists exactly the six actions, no-op ones are `aria-disabled`, items are at least 40 px (layout height), Make public through the menu opens the confirmation and makes the pages public (link 200), Archive through the menu archives (link 404), the Archived tab's Actions lists Move to…, Pin, Unpin, Restore and Restore works. The five existing desktop tests are unchanged.
`no-sideways-scroll-react.test.mjs`: the one step that clicked the bar's Move to… button now opens Actions first when it is visible (phone) and also checks the open menu does not scroll sideways.

## Checks
- `npm run lint:react`: clean. `npm run check`: clean.
- `npm run test:browser`: 34 files, 397 passed, 3 skipped (not ours). In the last full run `app-comment-write-react` (phone) failed once on a visibility timeout, and an earlier full run had `account.test.mjs` fail twice; both passed when run alone (11/11 and the file with the others) and are not touched by this change (load flakes).
- `scripts/work-check lint`: run before the commit.

## Not done / suggestions
- Arcade theme and the 820 breakpoint edge not looked at by screenshot (the no-sideways test covers 390, 820, 1180 in both themes).

## Founder proof (2026-12-16)
- The founder tried the Actions menu on a phone: "Phone action menu looks great."
