---
task: T-0181
author: worker
---

# T-0181 result

## Summary
Making an invite link no longer leaves the page view. Sharing's "Make a link" sends `POST /_api/pages/access/invite`; the link is shown in place inside the Sharing dialog (Copy, role, the facts, Done), held only in the dialog's component state and dropped when it closes. The old form post `POST /pages/<id>/invite` and its "Your invite link" page are removed. The sign-in name taken on accept is now written in the accept's own D1 batch and only where the account has no display name. No migration, no new dependency, no publish-key path touched.

## What changed
- `workers/api/src/app-react.ts`: new route `POST /_api/pages/access/invite` (in `KNOWN`, so every `/_api/` write rule applies) over `makePageInvite`; answers `{link, role, expiresAt}`, `no-store`.
- `workers/api/src/app.ts`: removed `makeInvite`, `shownInvite`, the `POST /pages/<id>/invite` route and the `makePageInvite` import; comment updated. `GET`/`POST /invite/<secret>` untouched.
- `workers/api/app/src/lib/api.ts`: `makeInvite()` (one call, keeps no copy).
- `workers/api/app/src/components/sharing.tsx`: role choice, Make a link, in-place link panel (readonly input, Copy, Done), refusal in the capability's words, revalidate for the Live invites list.
- `packages/core/src/store.ts`, `workers/api/src/store.ts`, `packages/core/src/capabilities.ts`: `acceptInvite` takes `takeName`; the store adds a fourth statement to the same batch (`UPDATE accounts … WHERE display_name IS NULL AND EXISTS (invite spent by this account at this instant)`); the separate `setDisplayName` call after the accept is gone.
- `scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`: the three old-route checks are replaced by `/_api/pages/access/invite` in the access-routes loop (no session 401, foreign Origin 403, key 403, JSON headers, no cookie); mutation cases and one expected echo line updated.
- `workers/api/README.md`: invite bullets.
- Screenshots: `dialog-desktop.png` (1280x800), `dialog-phone.png` (390x844), made from a local run with a throwaway link (a local dev origin and a random secret from a throwaway database).

## How each threat-model point is met
- The frame cannot read it: the link exists only in `SharingDialog` state (`components/sharing.tsx`, `MadeLink`), rendered in the app document; the frame (`/_frame/…`) is never given it and no message is posted to it.
- Cross-site / no-origin / no token: the route is in `KNOWN` in `app-react.ts`, so `apiRoute` runs `jsonBody` (Origin, `Sec-Fetch-Site`, JSON) first, then session, then the capability's form-token check; tested in `page-invites.test.ts` ("is a same-origin write with the form token": 401 no session, 403 wrong/missing token, foreign/missing Origin, cross-site `Sec-Fetch-Site`, key).
- No persistence/leak: `jsonAnswer` is `no-store`; `makeInvite` in `lib/api.ts` returns the link to the click handler and keeps nothing; the component does not use a fetcher/action/loader for it (so no router data), no URL/history/storage/cookie writes; errors carry only the capability's fixed words. Browser test asserts the secret is absent from DOM, URL, `history.state`, `localStorage`, `sessionStorage` and `document.cookie` after close, and after reopening Sharing. Closing: `close()` clears state; a render-time reset (no effect) clears it if the dialog closes by Back (`access === null`).
- Non-owner answer unchanged: the capability is untouched; the route uses `errorAnswer(…, true)` as other routes do. Tested: viewer, editor, stranger and an unknown page get one identical 404.
- Link returned once: only `makePageInvite` returns a secret; the access list holds ids only (asserted: the access list has the invite id and not the secret).
- Publish keys: nothing about keys changed; the route refuses `Authorization`; `makeKey` and `shownKey` in `app.ts` are untouched.

## Proposed AGENTS.md wording (not edited)
Replace the `workers/api/src/app.ts`, `oauth.ts` row text with:
"The server-rendered pages of `app.speck.page`, with no script: sign-in, the Allow screen, the join question, the key shown once, the invite accept pages, error pages. A change that creates or shows a publish key or any other secret stays a plain form post to one of these. The one exception (FDN-087) is a new page invite link: `POST /_api/pages/access/invite` answers it once to the app, whose Sharing dialog holds it in component state only."

## Checks run (after the last source change, in this order)
1. `npm run lint:react`: clean.
2. `npm run build:app`: built.
3. `npm run check` (tsc, both configs): clean.
4. `npx vitest run --project workers`: 58 files, 1518 tests passed.
5. `npx vitest run --config vitest.browser.config.ts`: 35 files, 349 passed, 3 skipped (skips pre-existing, none added by me); no sign-in timeout seen.
6. `npx vitest run --project smoke`: 55 passed (first run failed on one expected echo line I had renamed; fixed in the test and rerun green). That fix is a test file, not source.

## Tests changed
- `workers/api/test/page-invites.test.ts`: every old-route call moved to the new route through a `making()` helper; statuses follow the JSON adapter (bad role 400, limits 429, not found 404, conflict 409). Added: cross-site `Sec-Fetch-Site` refused, old route is 404, access list never holds the secret, and a store-level test that the sign-in name is never written over a name set meanwhile (acceptance 6). Nothing deleted or skipped. The route tests are in this file (the existing home of the invite tests) rather than an `app-*.test.ts`.
- `workers/view/browser-test/page-invites-react.test.mjs`: the main path now makes the link in the dialog, checks Copy puts exactly the link on the clipboard, the Live list, and the secret absent from DOM/URL/state/storage after closing; the rest is unchanged.
- `workers/api/smoke-test/smoke.test.mjs`: mutations for the removed route folded into the access-routes ones (plus a new cookie-refusal mutation for the new path).

## Not checked
- Copy's refusal branch (clipboard blocked) is not exercised automatically; it is a plain catch that shows the hand-copy sentence.
- Only Chromium, one width in the test; screenshots at two sizes by hand.
- The smoke ran against local Workers, not production.
- The docs history (`docs/research/R-0020`, `R-0024`) still describes the old form post; left as history.

## Notes for the reviewer
- The Live invites list refreshes through `useRevalidator`; the loader's data has no secret.
- The link panel stays open while other Sharing actions run; Done or closing clears it.
- Sign-in name: the capability still decides from the session read before the batch; the batch only writes when `display_name IS NULL`, so a late name wins and the accept still succeeds.
