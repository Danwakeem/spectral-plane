# T-0130 result

## What was built

- **Data:** migration `workers/api/migrations/0022_page_pins.sql` (add-only; 0021 was the last on this branch, so 0022 is the next free number; another task in flight, T-0126, may also add a migration, so the executive should check the numbers at merge). Table `page_pins (owner, artifact_id, pinned_at, PRIMARY KEY (owner, artifact_id))`. A pin belongs to the account, not to the page.
- **Core** (`packages/core/src/capabilities.ts`, `store.ts`, `index.ts`): `pinMyPage`, `unpinMyPage` (session and form token; the page must be in the person's own Pages list, else the one `not_found`; pinning twice keeps the first time). `listMyPages` / `readMyPage` give each page `pinnedAt`. Store: `setPin`, and `listMine` joins `page_pins` for the owner.
- **Route** (`workers/api/src/app-react.ts`): `POST /_api/pages/pin` `{csrf, artifactId, pinned: boolean}` under every existing rule; `pinnedAt` on every page of `GET /_api/pages` and `GET /_api/pages/<id>`. No MCP tool, no `/v1` route, no change for any key or the viewer, no policy or header change.
- **App** (`workers/api/app/src/`): "Pinned" section (heading with pin icon and count, same `PageCard` in the same grid) above folders and pages on the top level, published tab, not in a folder, not in a search; most recently pinned first; pinned pages also stay below. Card: "Pin"/"Unpin" in the menu and a pin button (`aria-pressed`, named "Pin <title>"/"Unpin <title>", shown on hover and focus, always on touch and when pinned, which is also the pin mark). A pin shows at once and rolls back with "Nothing was changed. Please try again." when the write fails; on success the list is read again.
- **Smoke** (`scripts/smoke`): the pin route refuses no session (401, fixed error), a stranger's Origin (403) and a key (403); three failing cases added in `workers/api/smoke-test/smoke.test.mjs`.
- **Docs:** `workers/api/README.md` (new "Pinned pages" section and routes line), `workers/api/DESIGN.md`.
- **Tests:** `workers/api/test/pins.test.ts` (workerd, 6 tests), `workers/view/browser-test/pins-react.test.mjs` (Chromium, 8 tests).

## Decision: tick boxes and dragging in the Pinned section

They work the same as on the page's own card, since it is the same page. Ticking either card ticks the page (the selection is keyed by page id, so both cards show it), and dragging the card in the Pinned section moves the page into a folder (the second card is a second draggable with id `pinned:page:<id>`, mapped back to the page's key). After a move the page stays in the Pinned section (it is still pinned) and leaves its old place. Tested.

## Other choices to know

- A pinned page that is archived or removed does not show in the Pinned section; its pin is kept and shows again when the page is restored. The pin button and menu item are on archived cards too (Unpin works there).
- Only the pin that was just changed is dropped from the on-screen overrides when the list has been read again, so a quick second pin is not hidden by the first one's read (found by the first screenshot).

## Screenshots (not committed; under the task's scratch folder, made by the browser test with `T0130_SHOTS`)

- `/tmp/spectral-plane/T-0130/shots/pins-wide-light.png`
- `/tmp/spectral-plane/T-0130/shots/pins-wide-dark.png`
- `/tmp/spectral-plane/T-0130/shots/pins-phone-light.png`
- `/tmp/spectral-plane/T-0130/shots/pins-phone-dark.png`

## Checks (all pass)

- `npm run check`: pass. `npm run lint:react`: pass.
- `npx vitest run --project workers`: pass (after updating three tests for the new `pinnedAt` field and migration 0022: `app-react.test.ts`, `my-pages.test.ts`, `rollback.test.ts`); `pins.test.ts` has 6 tests.
- `npx vitest run --project smoke`: 202 of 202 pass (needs a raised test timeout when the machine is loaded: with other workers running, the default 30 s timed out; with `--testTimeout=300000` all pass).
- `npm run test:browser`: pass; `pins-react.test.mjs` 8 of 8 (a phone-height check was made to poll until layout settles after one flaky run).
- `bash scripts/deploy-guard.test.sh`: pass. `shellcheck scripts/*`: pass. `scripts/work-check lint`: pass.

## Founder's steps

1. After the deploy, open Pages, open a card's menu and choose Pin (or press the pin on the card); a "Pinned" section appears at the top with that card, and the card is still below too.
2. Pin a page inside a folder: it shows in Pinned at the top level, not inside the folder.
3. Unpin the last one: the section goes. Reload to see the choice stays.
4. The defaults for you to change after using it (from the contract): Pinned shows on the top level only; no limit; no drag to reorder (most recently pinned first); app only, no agent can pin.

## Founder proof (2026-12-16)
The founder, after pinning pages in production: "Pins look good so far".
