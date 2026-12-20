# T-0184 result

## What changed
- `workers/api/app/src/routes/pages.tsx`: the list's loader reads `?sharing=<pageId>`; only for a published page among the person's own does it call `getAccess` (same as the page view: only for pages they manage) and return `{pageId, access}`. `Screen` opens `SharingDialog` over the list. Opening navigates to the same path with `sharing` added to the current params (other params kept, scroll kept); closing navigates (replace) with only `sharing` removed. The action now handles `remove-person` and `revoke-invite`.
- `workers/api/app/src/components/page-card.tsx`: "Sharing…" is a menu item calling `onShare(page)` (was a link to `/pages/<id>?sharing=1`). Same condition as before (`state === "published"`).
- `workers/api/app/src/lib/sharing-change.ts` (new): `sharingChange`, the two writes and their wording, used by both the page view's action and the list's action (`page-comments.tsx` now calls it; wording unchanged).
- `workers/view/browser-test/page-invites-react.test.mjs`: one added main-path segment on the list.
- `sharing.tsx`, `/_api/` routes, capabilities: untouched.

## Acceptance criteria
1. Menu → Sharing… opens the dialog; the test asserts path `/pages` and `?q=Plan` kept.
2. The dialog posts its fetcher to the current route's action (the list's), which now handles remove/revoke; make-link uses the same `makeInvite`; revalidating reloads the list loader, so the lists refresh (test: live invites 1 → 2 after making a link). Remove/revoke from the list are not browser-tested (same code path as the page view's, shared helper); remove was exercised only on the page view.
3. Closing (Escape) returns to `/pages?q=Plan`; reopening shows no link (tested).
4. Condition unchanged (published pages of the owner; shared tiles and archived have no such menu item).
5. Public sentence comes from the unchanged `SharingDialog`; the list passes the same `page`. Not separately tested on the list.
6. Browser test added (one width, light).
7. See below.

## Tests (run in this order)
- `npm run lint:react`: pass.
- `npm run check` (tsc root + app): pass.
- `npx vitest run --project workers`: 58 files, 1518 tests pass.
- `npm run build:app` (after last source change), then `npx vitest run --config vitest.browser.config.ts`: 35 files, 349 passed, 3 skipped, 0 failed (the phone flake did not occur).

## Invite link never in router data / address / storage
`sharing.tsx` is unchanged, so the link stays in its `useState`. The loader returns only `access` (people and invites, no link). The address holds only the page id. The browser test checks, after making a link on the list: the URL does not contain the link's secret; after closing and reopening, no "Invite link" textbox and the DOM does not contain the secret.

## Not done / unsure
- Test cleanup deletes the extra invite row by SQL so a later assertion stays as it was.
- If `?sharing=<id>` names a page that is not published or not the person's, nothing opens and the parameter stays in the address until the next navigation.
