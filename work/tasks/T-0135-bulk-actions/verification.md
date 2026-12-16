---
task: T-0135
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: a6ce6dd550af8d177f7dc8ccbb7a5d56bf205fb4
verdict: pass-with-notes
---

# T-0135 verification

Round 1. Risk `boundary`. I reviewed commit a6ce6dd. It is one commit on main e1c5691 (branch `t-0135-main2`).

How the review went:
- **3f5d041 (on main f61a26b).** I did the full review on this commit: every check, the mutation, and the screenshots below.
- **a6ce6dd (on main e1c5691).** I compared `git diff f61a26b 3f5d041` with `git diff e1c5691 a6ce6dd`. Apart from blob indexes and hunk offsets, there is one difference. In `runBulk`, `if (done.size > 0) await revalidator.revalidate();` now runs before `setWorking(false)`, the selection change and the notice, with a comment. Before, it ran at the end. That was my suggestion 1. The README section is unchanged. Between the two bases, main gained only T-0134 (docs) and T-0132 (the picture-shrinking switch).
- I did not change any tracked file. After the mutation I restored the file with `git checkout --` and rebuilt the app. Screenshots and a scratch test are in `$TMPDIR/spectral-plane/T-0135-review/`, outside the repository.

## Scope

The changed files are:
- `workers/api/app/src/components/bulk-dialog.tsx` (new)
- `workers/api/app/src/routes/pages.tsx`
- `workers/view/browser-test/bulk-react.test.mjs` (new)
- `workers/api/README.md` (a new section)
- the task's `contract.md` and `result.md`

No Worker code, capability, `/_api/` route, HTTP route, MCP tool, migration, content security policy or governance file changed.

## Criteria

1. **Bulk actions, each in one step, with a confirmation that names the pages for Make public and Archive: met.** The bar shows these actions:
   - Published tab: Make public…, Make private and Archive….
   - Archived tab: Restore.
   - Both tabs: More, which holds Pin and Unpin.
   - Move to… and Clear are as before.

   The words are the cards' words (`page-card.tsx` and `visibility.tsx`).
   - **Confirmations.** `BulkDialog` is a shadcn AlertDialog. It says "Make N pages public?" or "Archive N pages?" and lists the titles in a scrolling list (`max-h-48 overflow-y-auto`). Make private, Pin, Unpin and Restore have no dialog.
   - **Folders.** Ticked folders are left out: `inTab` takes pages only, and only those of the open tab.
   - **Disabled actions.** Each action is disabled when its list is empty (`toPublic`, `toPrivate`, `toPin`, `toUnpin`, `toRestore`, or `inTab` for Archive). So with only folders ticked, all of them are disabled.
   - **Browser tests.** `bulk-react.test.mjs` covers:
     - private at once;
     - public after the dialog, where Cancel changes nothing and the links serve 404 or 200;
     - a ticked folder that is left out;
     - pin and unpin;
     - archive two, which leave the list, appear under Archived and serve 404, then Restore, after which they serve 200 again.
2. **Each page is authorized exactly as the one-page action, and nothing outside the signed-in app can make a page public: met.**
   - `runBulk` (`pages.tsx` ~308) calls the existing `setVisibility`, `archivePage`, `restorePage` and `setPinned` once per page, in order. These are the same session-only `/_api/` routes and capabilities the one-page actions use.
   - No new route exists, so no new request can get around the checks, and the key, HTTP and MCP paths are unchanged.
3. **A partial failure leaves the successes done, the failures ticked and a plain message: met.**
   - Pages that succeeded leave the selection and failed pages stay ticked.
   - The message is fixed text, chosen by the refusal code (`WHY`), never the server's text. For example: "2 of 3 pages made private. 1 page was not changed because it is not among your pages. It stays ticked."
   - The test makes the visibility route refuse one page.
4. **Bulk Move, one-page actions, pins and folders work as before: met.** On a6ce6dd, `folders-react` and `pins-react` pass, and on 3f5d041 the full browser suite passed (table below). Move to… is unchanged in the diff.
5. **Commands: met.**

   | Command | 3f5d041 | a6ce6dd |
   | --- | --- | --- |
   | `npm run build:app` | ok | ok |
   | `npm run lint:react` | clean | clean |
   | `npm run check` | pass | pass |
   | `scripts/work-check lint` | 128 task(s) ok | 130 task(s) ok |
   | `bulk-react` | 5/5, run twice | 5/5 (inside the run below) |
   | `bulk-react` + `folders-react` + `pins-react` | not run | 3 files, 26 passed |
   | `folders-react` + `pins-react` + `app-react` | 3 files, 33 passed | not run |
   | `npm run test:browser` (full) | 33 files, 354 passed, 3 skipped | not run |

   I did not run `npx vitest run --project workers`. No Worker code changed in this task, and the result records 47 files and 1279 passed.

**FDN-027.** The diff adds no `useEffect`, `useLayoutEffect`, `setTimeout` or `setInterval`.

**Flicker.** The earlier flicker came from showing a change on the cards before the server confirmed it, and dropping it outside the router's transition. Bulk actions don't do that: there is no entry in the `chosen` map. On a6ce6dd the list is read again before the bar is freed and the notice shows. So the cards move from the old state to the new one once, and the notice never sits next to cards in the old state.

## Adversarial checks

- **Mutation.** I made Archive… call `runBulk("archive", inTab)` directly instead of opening the dialog (on 3f5d041). Two of the five `bulk-react` tests failed: "archives ticked pages after a confirmation…" and "when one page is refused…". After restoring the file, all five pass.
- **Boundary from the diff.** The only change outside the app, tests and docs is the README section. The bulk code never sends anything to a route that a key or MCP client can use. Making a page public is still only the session-only `POST /_api/pages/visibility`, as before. Take-down and put-back are called unchanged.
- **Bar layout.** I took screenshots in the normal light theme at deviceScaleFactor 1, with Make public, Make private, Archive and More all enabled: four ticked pages, mixed public and private, one pinned.
  - At 1280 px the bar is one row and reads cleanly.
  - At 390 px it wraps to three rows of about 160 px in total, with no horizontal overflow. The More menu opens upward with Pin and Unpin.

## Alignment

- **AP-009:** authorization stays in the capabilities. The app only loops over the one-page routes.
- **AP-003:** no new pattern. The bulk code uses the existing API helpers, shadcn AlertDialog and DropdownMenu, and the screen's `say` and `revalidator`.
- **AP-017:** browser tests check what a person sees and does, including whether the public links serve.

## Blocking issues

None.

## Suggestions

- On a phone, the sticky bar's three rows cover a fair part of a card. Putting Clear on the "N selected" row, or moving Make private into More below `md`, would save a row.
- Bulk actions send one request per page, one after another, so a large selection takes as many round trips. That is fine at this stage.
- I did not check the arcade theme, or a bulk action run while a one-page pin is still waiting for its answer.
