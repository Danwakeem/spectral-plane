# T-0148 result: a link gives view only; a public page can let visitors change its data

Status: in review. Everything in the contract's scope is done except what is listed under "Not done".

## What changed, by file

- `workers/api/migrations/0023_visitor_edits.sql` (new): `artifacts.visitor_edits`, nullable, add-only (NULL off, `'on'` on).
- `packages/core/src/capabilities.ts`: new error code `refused`. `writeState` maps the store's new outcome `refused` to it. `viewState` returns `visitorsCanChange`. `setMyPageVisibility` takes an optional boolean `visitorsCanChange` (anything else is `invalid_request`; `true` with `restricted` is `invalid_request`) and answers `{artifactId, visibility, visitorsCanChange}`. `MyPage` gains `visitorsCanChange` (never true for a restricted page).
- `packages/core/src/store.ts`: `GuestSlotOutcome` gains `refused`; `readLinkedSlots` returns `visitorsCanChange`; `setVisibility` takes `visitorEdits?`; `MyListedPage` gains `visitorsCanChange`.
- `workers/api/src/store.ts`: `visitorsMayEdit()` SQL helper. `changeSlotAsGuest`: the setting is in the `live` and `artifact` conditions of the same D1 batch as the write; when nothing was written, a live public page that is not editable gives `refused`. `readLinkedSlots` reads the flag. `setVisibility` writes `visibility` and `visitor_edits` in one UPDATE: restricted clears the column, public with a boolean sets or clears it, public with nothing keeps it. `listMine` reads the column.
- `workers/api/src/http.ts` (`refused: 403`) and `workers/api/src/app-react.ts` (`refused` maps to the fixed 403 `refused`; `pageOf` and the visibility route pass `visitorsCanChange`). `workers/view/src/index.ts`: `refused: 403` in `STATE_STATUS`. No other adapter changed; MCP and `/v1` have no field for the setting.
- `workers/api/src/mcp.ts`: the words of `publish_artifact` and `set_state` (a page reads its state; its own buttons save for visitors only when the owner allowed it in the app; you cannot turn it on; refused is 403). `packages/core/src/state-example.ts`: reads `visitorsCanChange`, hides its button and says "View only" when false.
- App: `components/ui/checkbox.tsx` (new, shadcn), `components/visibility.tsx` (unticked box and sentence in the Make public confirmation; `VisitorsDialog`; `visitorsLabel`), `components/page-card.tsx` (menu item on public pages), `routes/pages.tsx` and `routes/page-comments.tsx` (the form actions), `lib/api.ts`. Bulk and the New pages default are unchanged. No effects, no timers.
- `scripts/smoke`: the guest steps now check, on the smoke's own page (setting off): guest read says `visitorsCanChange: false`; a guest change and a guest removal are 403 `refused` and change nothing; a bad body is still 400; a change with the key works and a guest read sees it; the agent read shows the changes by the key's label. Taken-down and put-back steps keep their meaning (seq 5 instead of 6).
- Docs: `workers/api/README.md` (new section "View only by link", Restricted pages, Page state), `workers/view/README.md`, `workers/api/DESIGN.md`.
- Tests: see below.

## The seven "must hold" points and their tests

1. Off means no keyless change by any route.
   - `visitor-edits.test.ts` > "1: ... refuses a guest change with `refused`, writes nothing, and the read says visitorsCanChange false"; "refuses the same change over /v1 and MCP when no key is sent, and keeps working with the key" (keyless /v1 is 401, keyless MCP is an error, the slot is unchanged).
   - `guest-state.test.ts` > "refuses, and writes nothing, on a public page whose owner has not let visitors change its data".
   - `workers/view/test/state.test.mjs` > "view only by link": "with the setting off, a read works and says so, a change is 403 refused and writes nothing...".
   - `browser-test/state.test.mjs` > "a page whose owner has not allowed it shows its state, saves nothing for a click, and is 403 refused", and the example "with visitors not allowed: hides its button and says View only".
   - Smoke: "state: guest change refused", "state: guest removal refused" (and failing cases in `smoke-test/smoke.test.mjs`).
   - The chat preview has no route of its own: its page calls `https://speck.page/s/` (the viewer) like any page, so it is the same path (`src/page-preview.html` CSP; no state code of its own).
2. Only the session route with form token and Origin turns it on.
   - `visitor-edits.test.ts` > "turns it on for the owner's own public page ..."; "refuses a key, another account, no session, a wrong Origin, a wrong form token and bad values, and changes nothing"; "is not set by a publish, a revision, an MCP tool or any /v1 route, whatever fields they carry" (also checks no MCP tool schema names the field, and that a revision keeps what the owner set).
   - `browser-test/visitors-react.test.mjs` (the checkbox and the menu item as a person uses them).
3. A restricted or taken-down page refuses guest changes whatever the column holds and answers as an unknown link.
   - `visitor-edits.test.ts` > "answers a restricted page as an unknown link whatever its column holds, ..."; "answers a taken-down page as an unknown link, with the setting on".
   - `restricted-pages.test.ts` > "answers a restricted page exactly as a link that never existed, in every read..." (now with the column forced on for the restricted page; it equals the unknown-link answer for all ten reads).
   - `guest-state.test.ts` > "is `gone`, not `refused`, on a restricted page whatever its column holds, and writes nothing".
   - `workers/view/test/state.test.mjs` > "a restricted page answers a read and a change as a link that never existed, whatever its column holds"; existing "take-down" tests (now with the setting on).
4. Making a page restricted clears it.
   - `visitor-edits.test.ts` > "answers a restricted page ... and clears the setting when it is made restricted" (cleared; public again with no field stays off; a tick with "restricted" is refused).
   - `browser-test/visitors-react.test.mjs` > "is stopped from the menu at once; making the page private clears it, and making it public again does not reopen it".
5. Turning it off cannot race a write.
   - `guest-state.test.ts` > "refuses at the statement when the owner turns the setting off after the capability's own checks (no race)": the capability's reads passed, the column is cleared, and the one batch writes nothing. The check is inside the batch's statements (`store.ts`, `changeSlotAsGuest`). `workers/view/test/state.test.mjs` > "is turned off at once ...".
6. The 200 a day cap and "existing slots only" still bind with the setting on.
   - `visitor-edits.test.ts` > "6: ... creates no slot and stops at 200 changes in a day". The older 200-a-day test in `workers/view/test/state.test.mjs` also runs with the setting on.
7. Rollback.
   - `rollback.test.ts` > "leaves the Worker from before 0023 able to publish and to take a guest's change, on a column it does not know" (the column is nullable with no default; the old publish and the old guest-write statement, copied from `e90cc1c`, run on the migrated database). The migration list assertion now names `0023`.

   - Rolling back is safe, with two notes. (a) The code from before reopens every public page to guest changes, as it was before this change (the column is then ignored). (b) The old code does not clear `visitor_edits` when it makes a page restricted, so such a page keeps `'on'` in the column. Redeploying the new code needs no clean-up: every read ignores the column while a page is restricted (guest writes and guest reads require `visibility IS NULL` in their statement; the viewer answers a restricted link as an unknown link; `visitorsCanChange` is `false` in the viewer's read and in `/_api/pages`, whatever the column holds; tested in `visitor-edits.test.ts` > "answers a restricted page as an unknown link whatever its column holds"). When the page is made public again, the app's "Make public" writes the setting from its box and the page's menu choice shows the real value.

## Existing tests changed, and why

None weakened, skipped or deleted.
- `workers/api/test/guest-state.test.ts`: `published()` turns the setting on (these tests asserted that a guest change saves); added the off, race and restricted cases.
- `workers/api/test/limits.test.ts` ("suspension"): `personWithPage()` turns the setting on, because `live.write.ok` asserted that a guest change saves.
- `workers/api/test/restricted-pages.test.ts`: the public page's `writeState.ok` is asserted after the setting is turned on (and refused before); the restricted page is also checked with the column on; the visibility answer gains `visitorsCanChange: false`.
- `workers/api/test/app-react.test.ts`, `my-pages.test.ts`: the page object gains `visitorsCanChange` (key list).
- `workers/api/test/rollback.test.ts`: the migration list names 0023; one new test.
- `workers/view/test/state.test.mjs`: `page()` turns the setting on (default); the empty read now includes `visitorsCanChange: true`; three new viewer tests.
- `workers/view/browser-test/state.test.mjs`: `published()` turns the setting on; the example test is in both settings; one new test.
- `workers/view/browser-test/isolation.test.mjs`: a page's state read is `{"seq":0,"visitorsCanChange":false,"slots":{}}`, and its probe write is now `403 refused` instead of `404` (that page's owner has not allowed it; the test is about the request arriving, unchanged).
- `workers/api/smoke-test/smoke.test.mjs`: the expected "ok" lines for the changed steps; the guest-conflict and guest-creates failing cases are replaced by cases for the new steps (a passing and a failing case each: guest reads, change refused, refusal words, read after the refusals, change with the key, guest reads the key's change, agent reads the change).

## Commands and results

- `npm run lint:react`: pass (no warnings).
- `npm run check`: pass.
- `npx vitest run --project workers`: 50 files, 1347 tests, all passed.
- `npx vitest run --project view`: 15 files, 440 tests, all passed.
- `npx vitest run --project smoke`: 1 file, 206 tests, all passed.
- `npm run test:browser`: 36 files; 412 passed, 3 skipped (the skips are existing), 0 failed. The first full run had 2 failures in `isolation.test.mjs` (answers changed as above); fixed and re-run.
- `shellcheck scripts/*`: no findings.
- `scripts/work-check lint`: "work-check: 140 task(s) ok".

## Existing pages (note for the founder)

Every existing page starts with the setting off (the column is NULL). From the deploy, a click on a page that saves visitors' choices is refused until the owner turns the setting on in the app. The three of the founder's pages that had guest changes: "Spectral Plane: founder task list", "Wish list (test copy)" and "Spectral Plane: founder inbox". Open each page's menu on the Pages screen and choose **Let visitors change data…** where wanted, right after the deploy. Any page whose own script was written before this change (it does not read `visitorsCanChange`) will show its button and get 403 on a click; the agent that made it can add the check from the new example.

## Not done / uncertain

- No standing-page smoke step for "on" (as the contract says; a follow-up).
- A page's script that posts an invalid body to a page with the setting off gets `400`/`413` (validation first), not `403`; nothing is written either way. I judged this not worth reordering.
- The one-page commenting view has no menu item for the setting (the contract names the Pages card menu and the Make public confirmation); its Make public dialog does have the box.
- The browser run was on a loaded machine; no timeouts needed a re-run apart from the isolation fix above.

## After review round 1

- **A visitors-only change never changes visibility.** A stale tab could make a page public again: its "visitors" menu choice sent `visibility: "public"`. Now `POST /_api/pages/visibility` with `{csrf, artifactId, visitorsCanChange: boolean}` and no `visibility` is a flag-only change: `setMyPageVisibility` calls the new store method `setVisitorEdits`, one `UPDATE ... SET visitor_edits = ... WHERE <owner's page> AND visibility IS NULL`, which never assigns `visibility`. On a restricted page it changes nothing and answers `409 conflict` (the app shows "Nothing was changed: ... it may be private now. Reload the list."). Another account's page and an unknown id stay `404 not_found`. A request with neither `visibility` nor a boolean `visitorsCanChange` is `invalid_request`. The explicit "Make public" with its box still sends `visibility: "public"` and works as before. The app's menu choice uses the new `setVisitorsCanChange` in `app/src/lib/api.ts`. Only the session route can send it (unchanged).
- Tests: `visitor-edits.test.ts` > "a change of only the visitors setting never changes visibility..." (public page: sets and clears; restricted page: 409 for true and false, column stays NULL, visibility stays restricted, the viewer and a guest write answer as for an unknown link; non-boolean and missing fields 400; another account 404). The restricted-page test also asserts `/_api/pages` says `visitorsCanChange: false` with the column forced on.
- The vacuous assertion in "refuses the same change over /v1 and MCP" now asserts `isError` and `structuredContent.error.code === "unauthorized"`.

## After review round 2 (executive)
- `packages/core/src/store.ts`: the doc comments of `setVisibility` and `setVisitorEdits` sat in the wrong order; swapped. No behaviour changed.
- Kept as it is, by the reviewer's judgement: put-back keeps the setting, and the flag-only answer on a taken-down page of the owner's says `visibility: "public"` (the page stays taken down and answers as an unknown link).
- Merged with main after T-0143, T-0145, T-0147 and T-0149.

## Founder proof (2026-12-16)
- The founder tried view only by link in production: "That worked". They asked for a mark on cards showing the setting, built as T-0153.
