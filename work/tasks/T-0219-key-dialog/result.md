# T-0219 result: Make a key in an in-app dialog

## What was built
- **Route** `POST /_api/keys/make` in `workers/api/src/app-react.ts`, one case over the existing `makeMyKey` (no second way to make a key). Body `{csrf, name}` (JSON). Answer `200 {"key": "<52 chars>"}` with `Cache-Control: no-store`, the app's JSON policy, no cookie. Refusals are the app's usual ones: no session `401`, foreign/missing `Origin`, bad form token, wrong body type, oversize body, a bearer key, cross-site fetch: `403 refused`; a `GET` is an unknown route (`404`). Capability refusals: bad name `400 invalid_request`, sixth key in use `409 conflict`, held session `403 held` (the only case added to the adapter, so the dialog can say the held words).
- **Dialog** `workers/api/app/src/components/make-key-dialog.tsx`: asks for the name; on success the same dialog shows the key as text (`break-all`, selectable), Copy (clipboard only on pressing it, "Copied" / by-hand fallback), the words that it is shown once and cannot be shown again, and how to use it. Mounted only while open, so closing unmounts the state. The key lives in component state only; `makeKey` in `lib/api.ts` keeps no copy. With a key on screen a click outside does not close the dialog (Done, the X or Escape do), so a stray click cannot lose the only copy.
- **Keys screen** (`routes/access.tsx`): "Make a key" opens the dialog; on success the loader is revalidated (rows only: name, date). **Empty Pages state** (`routes/pages.tsx`): the button opens the same dialog.
- Words for refusals moved from `accessResult` (`?done=`) in `notices.tsx` into the dialog; `accessResult` and the `made` loader field are deleted.

## Removed, kept
- Removed from `workers/api/src/app.ts`: `makeKey` (the form post), `shownKey` (the server-rendered page), `top`, `mcpAddress`, the `POST /keys` route and the `makeMyKey` import. `POST /keys` is now an unknown route (`404`).
- Kept: `GET /keys` redirect to `/access`; `formOf`/`refusedPage` (other flows use them); the `.top` and `pre` style rules in `app-style.ts` (unused now; left, the sheet is byte-pinned elsewhere, out of scope). `circle-check`/`log-out` icons stay in the icon table.
- MCP `create_account_key`, `/v1/accounts/.../keys` and revoke are untouched. The capability's rules are unchanged.

## Decisions beyond the contract
- Return `{key}` only (the capability returns no name; the dialog already has it).
- `held` gets its own code `403 held` in the route (default mapping would have been a generic `400`).
- No outside-click close while a key is shown.
- The dialog says "at `<origin>/mcp`" using `window.location.origin`; the key is not put into a ready-made command line.
- Test-only: `app-design.test.ts` no longer lists the `log-out` and `circle-check` icons as expected on a server page (the shown-key page was the only one drawing them).

## Acceptance criteria
1. Browser test (`access-account-react.test.mjs`, the existing keys test rewritten, no added test): name, key shown once in the dialog, Copy (clipboard read back equals the key), Done, row shown, key publishes at `/v1`, reload and reopening show no key, key not in URL, history state, local/session storage, cookie. Its "holds no publish key in anything the app was sent" test now also checks six make answers, the key is in exactly one. Added time: about 1 s (no new test; one extra reload and dialog open). Screenshots checked at 1280 and 390 (key wraps inside the dialog; no overlap).
2. Workers tests: `my-keys.test.ts` (JSON route: key once with `no-store`, no cookie, answer keys exactly `["key"]`, in no other screen or list, no log line, bad names 400, five-key limit 409 and one more after revoke, forged Origin/token/type/size/GET/no cookie/bearer refused, suspended account, `POST /keys` is 404), `app-access-account.test.ts` (route added to the every-POST refusal table, state snapshot unchanged), `ask-before-joining.test.ts` (held session: `403 held`, owner and past-the-window may; join/session secrets are no session on the route).
3. Leak search: in `make-key-dialog.tsx` and `lib/api.ts` for `localStorage|sessionStorage|document.cookie|indexedDB|console.|history.|navigate(|serviceWorker`: none. The only `localStorage` use in the app is `lib/appearance.ts` (theme, not the key). No `console.` in `app-react.ts` and none in the make route; a test spies on console.log/info/warn/error across make, list and publish and finds no key. No service worker exists (`serviceWorker` appears nowhere in `app/src` or `src`). The key is not in router data (the loader reads only the list) nor in the address.
4. Checks: see the list at the end of this file.

## Test changes and why
- `my-keys.test.ts`: the form/page assertions were moved to the JSON route (same groups of the threat model). The "header of the shown-key page" test was deleted with the page; replaced by "POST /keys is unknown and makes nothing".
- `ask-before-joining.test.ts`, `account-page.test.ts`: `POST /keys` replaced by the JSON route; expectations that were `303 /access?done=held` are now `403 held`.
- `app-design.test.ts`: the hostile-name check on the server page moved to `my-keys.test.ts` (name is a plain string in the list, absent from the answer); the 403 refusal page now comes from a wrong-Origin `POST /auth/sign-out`.
- `scripts/smoke`: the old "make a key without a session" step (POST `/keys`) is removed; `/_api/keys/make` joins the loop that checks no session `401` and a stranger's Origin `403` with the fixed JSON header set. `smoke.test.mjs`: the two fault cases for the old step now target the new route (a make that answers without a session; a make refusal that sets a cookie).
- Browser: `access-account-react`, `account`, `no-sideways-scroll-react` drive the dialog (`[data-key-text]`); the sideways-scroll case also checks the key fits inside the dialog.

## Not done / not verified
- `workers/view/test/sdk.test.mjs` fails in the worktree (known environment failure).
- Never run against Cloudflare; no deploy.

## Check results (final tree)
- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`: pass.
- `npx vitest run --project workers`: 63 files, 1605 tests pass.
- `npx vitest run --project view`: 444 pass, 1 fail (`sdk.test.mjs`, the known worktree failure; run before the last test-only edits, which touch nothing in `workers/view/test`).
- `npx vitest run --project smoke`: 55 pass.
- Browser (`--config vitest.browser.config.ts`): `access-account-react` 19 pass; `no-sideways-scroll-react` + `account.test` 29 pass; `stay-signed-in` + `app-react.test` 24 pass.
