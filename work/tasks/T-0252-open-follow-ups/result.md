# T-0252 result: the opener channel closed, a tickable list, clearer view-only wording

## The header's rule

Every answer of the app says `Cross-Origin-Opener-Policy: same-origin` except at the paths a connecting client's popup passes through, none of whose answers depends on the visitor's access to a page or space.

- **With:** `/open/…`, `/pages`, `/pages/…`, `/spaces/…`, `/browse`, `/access`, `/account`, `/account/…`, `/invite/…`, `/next…`, `/keys`, `/_api/…`, `/_frame/…`, `/_app/…`, `/app.css`, the icons, every unknown address.
- **Without:** `/`, `/authorize`, `/auth/…`.

The first round put it on every answer; a popup client then lost `window.opener` for good (tried in Chromium). The executive amended scope 1 and criterion 1 on 2026-12-23.

Left over:

- The sign-in provider's own pages are part of the popup's way and are not ours: whether GitHub or Google send an opener policy was not checked.
- A popup in which the person leaves the connect path (the Access link on the Allow screen) is cut off.
- `/` cannot be told apart for a popup, so it is exempt. Signed in it leads to `/pages`, where the window is cut off: a site opening `/` can tell that its visitor is signed in (nothing about any page).
- Whether claude.ai or ChatGPT connect through a popup was still not tried against production.

## What was built

1. **`Cross-Origin-Opener-Policy: same-origin`** set in one place in `handleApp`, by the rule above. The viewer is unchanged.
2. **The `list` template can be ticked** (`page-templates/list.ts`, version 3). `kind` decides: "checklist" (the default) is ticked, "ranked" is as before, with no script and no slot. One slot per item (`item-<words>`, `{done}`): ticks on different items never conflict, a value is about 14 bytes, 60 items stay under 100 slots, and a tick follows its item across a revision. Items had no ids before; they have them now, and the group ids are unchanged. With no slot the page looks as before.
3. **The owner's line** in the page view: "Visitors can't change this page's data. **Allow…**", one line under the bar at both widths. Signal: the frame's own state read held a slot, or a change was saved (`showsSavedData`). Shown to `manage` only, on a published public page with the setting off. It opens the existing "Let visitors change its data?" dialog and sends only that setting. No capability, route or migration.
4. **Wording:** "If you can edit this page, open it in Spectral Plane" replaces "Sign in to change this" in the example, the tool text, `rsvp` (version 3) and the list.
5. `workers/api/README.md`.

## Flows that could depend on an opener

- **GitHub and Google sign-in:** plain links in the same window; no popup. Unchanged (browser sign-in tests pass).
- **Allow page and a client's popup:** nothing on the way has the header, so the callback keeps its opener (browser test).
- **"Open page"** (app to `speck.page`, new tab): already `rel="noopener noreferrer"`. The app calls `window.open` nowhere.
- **Chat preview** (`page-preview.html`): an MCP resource the host renders, not an answer of the app, so it gets no header, rightly: the policy acts only on top-level documents.
- **A new one:** a link to the app opened in a new window from a sandboxed frame without `allow-popups-to-escape-sandbox` now fails to load (`chrome-error`, tried). Nothing of ours does that; a chat client that renders links inside such a frame would. The same-window `_top` link from a `speck.page` page works (browser test).

## Acceptance criteria

1. `test/app-opener.test.ts`: present on 20 answers off the connect path, absent on each answer of it, including the whole way signed out. Browser: `allow.test.mjs`, a popup signed out (through the stand-in sign-in and Allow) and then signed in keeps `window.opener` on the callback and is never seen closed; `signed-in-changes-react.test.mjs`, another site opening `/open/<linkId>` and `/pages/<id>` gets a closed window with 0 frames, and with the header stripped an open one with 1; it also opens an exempt address first and sends the window on, which is still cut off. With the header put on every answer the popup test fails.
2. `test/app-templates.test.ts` (guest ticks where allowed; refused on view-only and private copies, where the owner saves in the app) and `test/page-templates.test.ts` (slots, ids, ranked). Browser: tick in the app and reload; view only on the link; the sign-in link; guest unticks after **Allow…**.
3. The same browser test: the line at 390 and 1280 px; none for a view grantee, with the setting on, or on a page with no saved data.
4. The same test by the new words.
5. Checks below.

## Checks

- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, `scripts/work-check lint`: pass.
- workers: 75 files, 1881 passed. view: 18 files, 475 passed. smoke: 1 file, 55 passed.
- Full browser suite: 41 files, 374 passed, 3 skipped (all in files this task does not touch). Run as `npx vitest run --config vitest.browser.config.ts`, without the `playwright install` step of `npm run test:browser`. The two new tests add about 6 s.
- Not run: `scripts/*.test.sh` (no script changed). No smoke step added.

## Existing assertions changed

- `app-comment-view.test.ts`, `app-page-state.test.ts`: the frame's exact header set gains the new header.
- `page-templates.test.ts`: "only rsvp has starting slots" now excepts `list` too.
- `app-templates.test.ts`: the expected slots are sorted before comparing with rows read `ORDER BY key` (the list's are not made in key order).
- `signed-in-changes-react.test.mjs`: the link's name, three places.

## Not covered

- A copy of a checklist writes one slot per item, one D1 batch each. Browse copies only the 5-item example. A future agent filling in up to 60 items through that path would need the writes batched (Workers Free limits).
- Safari and Firefox not tried.
