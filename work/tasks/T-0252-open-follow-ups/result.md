# T-0252 result: the opener channel closed, a tickable list, clearer view-only wording

## Decision needed before merge: popup sign-in by a connecting client

The header is on every answer of the app, as the contract asks. It has one consequence the contract's check did not settle: **a client that runs our Allow page in a popup loses `window.opener` for good and sees the popup as closed**, also after the popup has returned to the client's own callback page. Tried in Chromium with two local origins (header values as named):

| App's answers | Callback page has `opener` | Client sees popup `closed` | Another site counts frames |
| --- | --- | --- | --- |
| no header (today) | yes | no | 1 (the channel) |
| header everywhere (this branch) | no | yes | 0, closed |
| header everywhere but `/authorize` | yes | no | 0, closed |

Whether claude.ai or ChatGPT connect through a popup that needs this is **not known**: it can't be tried without production, and nothing in the repository says. Claude Code and other system-browser clients are not affected. Public reports show other OAuth servers breaking popup clients with this header. Existing connections are not affected; only a new Allow.

If the risk is not acceptable, the change is one condition in `handleApp` (`workers/api/src/app.ts`): don't set the header when the path is `/authorize` or starts `/auth/`. The channel stays closed, because the answers that differ by who may see a page (`/open/…`, `/pages/…`, the 404) still carry it, and a window moving from a page without it to one with it is cut off at that step. It would not meet "every HTML answer carries the header", so it is the executive's call. Otherwise: connect one agent from claude.ai right after the deploy.

## What was built

1. **`Cross-Origin-Opener-Policy: same-origin`** on every answer of `handleApp` (one place, so it covers the server pages, the React shell, `/_api/`, files, redirects, errors, the hop page and `/_frame/`, where a browser ignores it). The viewer is unchanged.
2. **The `list` template can be ticked** (`page-templates/list.ts`, version 3). `kind` decides: "checklist" (the default) is ticked, "ranked" is as before, with no script and no slot. One slot per item (`item-<words>`, `{done}`): ticks on different items never conflict, a value is about 14 bytes, 60 items stay under 100 slots, and a tick follows its item across a revision. Items had no ids before; they have them now, and the group ids are unchanged. With no slot the page looks as before.
3. **The owner's line** in the page view: "Visitors can't change this page's data. **Allow…**", one line under the bar at both widths. Signal: the frame's own state read held a slot, or a change was saved (`showsSavedData`). Shown to `manage` only, on a published public page with the setting off. It opens the existing "Let visitors change its data?" dialog and sends only that setting. No capability, route or migration.
4. **Wording:** "If you can edit this page, open it in Spectral Plane" replaces "Sign in to change this" in the example, the tool text, `rsvp` (version 3) and the list.
5. `workers/api/README.md`.

## Flows that could depend on an opener

- **GitHub and Google sign-in:** plain links in the same window; no popup. Unchanged (browser sign-in tests pass).
- **Allow page:** our pages have no script, so nothing of ours reads an opener. A client's own popup is the point above.
- **"Open page"** (app to `speck.page`, new tab): already `rel="noopener noreferrer"`. The app calls `window.open` nowhere.
- **Chat preview** (`page-preview.html`): an MCP resource the host renders, not an answer of the app, so it gets no header, rightly: the policy acts only on top-level documents.
- **A new one:** a link to the app opened in a new window from a sandboxed frame without `allow-popups-to-escape-sandbox` now fails to load (`chrome-error`, tried). Nothing of ours does that; a chat client that renders links inside such a frame would. The same-window `_top` link from a `speck.page` page works (browser test).

## Acceptance criteria

1. `test/app-opener.test.ts`: the header on 17 kinds of answer. Browser (`signed-in-changes-react.test.mjs`): another site opens `/open/<linkId>` and gets a closed window with 0 frames; with the header stripped from the same answers it gets an open window with 1.
2. `test/app-templates.test.ts` (guest ticks where allowed; refused on view-only and private copies, where the owner saves in the app) and `test/page-templates.test.ts` (slots, ids, ranked). Browser: tick in the app and reload; view only on the link; the sign-in link; guest unticks after **Allow…**.
3. The same browser test: the line at 390 and 1280 px; none for a view grantee, with the setting on, or on a page with no saved data.
4. The same test by the new words.
5. Checks below.

## Checks

- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, `scripts/work-check lint`: pass.
- workers: 75 files, 1880 passed. view: 18 files, 475 passed. smoke: 1 file, 55 passed.
- Full browser suite: 41 files, 373 passed, 3 skipped (all in files this task does not touch). Run as `npx vitest run --config vitest.browser.config.ts`, without the `playwright install` step of `npm run test:browser`. The two new tests add about 6 s.
- Not run: `scripts/*.test.sh` (no script changed). No smoke step added.

## Existing assertions changed

- `app-comment-view.test.ts`, `app-page-state.test.ts`: the frame's exact header set gains the new header.
- `page-templates.test.ts`: "only rsvp has starting slots" now excepts `list` too.
- `app-templates.test.ts`: the expected slots are sorted before comparing with rows read `ORDER BY key` (the list's are not made in key order).
- `signed-in-changes-react.test.mjs`: the link's name, three places.

## Not covered

- A copy of a checklist writes one slot per item, one D1 batch each. Browse copies only the 5-item example. A future agent filling in up to 60 items through that path would need the writes batched (Workers Free limits).
- Safari and Firefox not tried.
