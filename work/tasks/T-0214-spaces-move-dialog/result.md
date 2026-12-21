# T-0214 result

## What was built (all in `workers/api/app/src/`, no capability or route changed)
- `components/space-move-dialog.tsx` (new): "Move to a space…" dialog. Two plain sentences say what a move does (keeps its link and the people it is shared with; leaves its folder; unaccepted invite links stop working; for a public page, that it becomes private if the space does not allow public pages). Lists the places as text with the person's own role. If the server refuses pages, the dialog shows its words (per page when several were sent) with Close only.
- `lib/spaces.ts`: `moveTargets(spaces, current)` and `Can.moveSpace`; `canIn(space, spaces)`.
- `lib/api.ts`: `movePagesToSpace` (`POST /_api/pages/move-space`, per-page answers); `getPage(id, space)`.
- `routes/pages.tsx`: `moveToSpace` (batches of 50 as `runBulk` does), the notice with an "Open <place>" link, the dialog, the bulk-bar wiring; loader change for S-3.
- `components/page-card.tsx`, `components/bulk-bar.tsx`: the menu item / bar action, only for published pages (bar: Published tab only). `components/folder-dialogs.tsx`: `Frame` and `Said` exported.
- `routes/page-comments.tsx`: S-2. `workers/api/README.md`: the Spaces section says what the screen does.

## Decisions beyond the contract's words
- S-2: no route says a page's space, but `GET /_api/pages/<id>?space=<id>` answers 404 unless the page is in that space. The page view's loader reads `GET /_api/spaces` (failure = none) and probes each space in parallel; the first that answers is the page's space. A person in no space costs no extra request beyond the list of spaces; a person in N spaces costs N extra small reads per page view.
- Offer rule: Personal needs at least one Contributor/Admin space; a shared space needs Admin (and a target, which Personal always is). Bulk selection moves only ticked published pages; ticked folders are ignored (folders out of scope). Archived/removed pages and "Shared with me" are not offered.
- The dialog never names the target's public-pages setting (the app has no route for it), so for a public page it says "…if the space does not allow public pages".
- A page the server answers `moved: false` for (already there) counts as moved.
- S-3: in Personal, `GET /_api/spaces` runs in parallel with the other requests and a failure is an empty list; for a named space it is still read first (it is needed to validate the name).

## Acceptance criteria
1. Main path: `spaces-react` second test: Personal page → dialog → Studio (notice with link, page gone from Personal, DB owner is the space) → pinned there → page view → "Pages" returns to the space → ticked → bulk "Move to a space…" → Personal. Passes.
2. Roles, checked in the same test with rows put in by hand: Admin of own spaces and Contributor space are offered, a Viewer space is never offered, Personal is not offered from Personal, the current space is not offered from a space; in the Contributor space the page's menu has no "Move to a space…" and the bulk bar has none. Shared-space Viewer is covered by the same rule (`Can.moveSpace` needs `role === "admin"`; `canIn` gives viewers `file: false` too) but a Viewer's page list was not driven in a browser (no page of theirs to show). Server remains the authority (T-0211 tests).
3. S-2: asserted in the main-path test (page view in the Studio space → "Pages" → `/pages?space=<id>`).
4. S-3: asserted in the first test: `**/_api/spaces` aborted, Personal reloads with its card, picker shows Personal, no space listed.
5. S-4 (scope 5): the first test fails if any `/_api/pages|folders` request made inside the space (except pictures) leaves out `space` (also the pin in the second test). Probe: making the pin send no space made the test fail.
6. Commands (in the worktree): `npm run build:app` ok; `npm run check` clean; `npm run lint:react` clean; `npx vitest run --project workers` 63 files / 1605 tests passed; browser (`npx vitest run --config vitest.browser.config.ts spaces-react stay-signed-in app-react folders-react pins-react bulk-react browse-react page-view-react page-invites-react`) 9 files / 59 tests passed. `stay-signed-in` passes.
- Added browser time: the new test is about 4.3 s; the S-3 and S-4 additions to the first test about 1 s. Under the 15 s limit.

## Screenshots (not in the repository)
`/tmp/claude-0/s/646247094658/scratchpad/t0214-move-wide.png` and `t0214-move-phone.png` (light, scale 2). The first phone shot showed a long space name pushing the dialog's role label out of view; fixed (`grid-cols-[minmax(0,1fr)]`) and shot again: name truncates, role visible.

## Not done / not verified
- Dark and arcade themes were not looked at. A Viewer-role Pages screen and a partial-failure dialog (some pages refused) were not driven in a browser; the failure path was written but not exercised by a test (the server's refusals are covered by T-0211's route tests).
- `npm run test:browser` not used (it runs `playwright install`); other browser tests besides those listed were not run.
