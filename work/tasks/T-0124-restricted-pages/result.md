# T-0124 result: restricted pages for the Personal space, and new pages start restricted (R-0020 B1)

## What was built
- **Two nullable columns, one add-only migration** (`workers/api/migrations/0021_visibility.sql`): `artifacts.visibility` (NULL is public, `'restricted'`) and `accounts.new_pages` (NULL is restricted, `'public'`). Every existing page stays public. The code deployed before reads and writes neither column and keeps working (`rollback.test.ts` lists the migration).
- **The viewer answers a restricted page as a link that never existed.** `workers/api/src/store.ts`: `readLinked`, `readLinkedPage`, `readLinkedScreenshot`, `isLinkLive`, `readLinkedSlots` and both parts of `changeSlotAsGuest` carry `visibility IS NULL`. `workers/view` source is unchanged (a null answer from the resolver is already its fixed not-found), so `/a/<link>`, `preview.jpg` and `/s/<link>` (read and write) are byte-identical to a link that never existed. Every viewer answer is `no-store`, so no cache can hold a restricted page's bytes past a switch. A take-down still wins and a switch never puts a taken-down page back. `/i/<imageId>` is unchanged (R-0020 B2 fallback, as the contract says).
- **Screenshots**: `screenshotCandidates` and `screenshotTargetOf`'s `live` skip restricted pages, so a restricted page gets no Browser Run call at publish or in the catch-up; a page made public is taken by the catch-up.
- **Publish** (`packages/core/src/capabilities.ts`, both adapters): a person's key publishes with the account's setting (restricted unless the person chose public); `visibility:"restricted"` is always allowed; `visibility:"public"` is refused (`invalid_request`) with the fixed words in `CANNOT_MAKE_PUBLIC`; other values are `invalid_request`. A restricted publish answers `viewUrl` = `<APP_ORIGIN>/pages/<id>`, no `speck.page` link; the answer carries `visibility`. `get_artifact` adds `visibility` and `appUrl`. House and `e2e` keys publish public unless they ask for restricted. Agent-facing words (R-0020 §7.3) are in `publish_artifact`, the server instructions, `set_state`, `read_state`, `get_artifact` and `wait_for_state` (a restricted page has no state).
- **Only a signed-in person can switch**: `POST /_api/pages/visibility` and `POST /_api/account/new-pages` (session, form token, exact `Origin`, `Sec-Fetch-Site`, no `Authorization`); `GET /_api/pages/<id>` reads one page; `GET /_api/account` gains `newPages`. No `/v1` route and no MCP tool can make a page public or change the default; a revision cannot widen. Another account's page is the one `404 not_found`.
- **The app**: a Private/Public badge on the card and the page view; "Make public..." / "Make private..." (with the R-0020 §8.4 warnings, asked first); the restricted card's title opens `/pages/<id>` in the same tab; "Open page" only for public pages; Account, **New pages** (Only people with access / Anyone with the link). Signed out, `/pages/<uuid>` is the T-0123 hop for a link from another site, otherwise a redirect home with the one `__Host-authorize` cookie holding `page=<uuid>`; `resumeTarget` takes exactly that text to `/pages/<uuid>` after sign-in (the old authorize-query behaviour is unchanged).
- **Docs**: `workers/api/README.md` (publish and get rows, new "Restricted pages" section, `/_api` lists), `workers/view/README.md` (the three answer rows say a restricted page is an unknown link; the `/i/` row says its pictures are still served by address).
- **Smoke** (`scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`): a restricted publish (app address, exact key set, no `/a/` link), a `visibility:"public"` ask refused with the exact words, `get` with visibility and `appUrl`, and the signed-out `/pages/<id>` step (303 to `/`, exactly one `__Host-authorize` cookie). One passing run and three failing cases (a restricted page given a public link, a key that may ask for public, no return cookie).

## Checks (in this worktree)
- `npm run check`: clean. `npm run lint:react`: clean.
- `npx vitest run --project workers`: 45 files, 1263 tests passed (1244 before + 19 new: 18 in `restricted-pages.test.ts`, 1 in `allow.test.ts`).
- `npx vitest run --project view`: 15 files, 432 passed (no `workers/view` source change).
- `npx vitest run --project smoke`: 199 passed (196 + 3 new failing cases).
- `npm run test:browser`: 31 files, 333 passed, 3 skipped (not this task's), including the 7 new Chromium tests.
- `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
- `scripts/work-check lint`: 120 tasks ok.

## Existing tests touched, and why (no assertion loosened or removed)
Because a person's new pages now start restricted, every test that publishes with a person's key and then expects a public link needed the account to choose "Anyone with the link" first. I added that to the setup only; the assertions are as before.
- `workers/api/test/helpers.ts`: new helper `publicNewPages(accountId)`.
- Setup call to `publicNewPages`: `accounts.test.ts`, `limits.test.ts`, `oauth.test.ts`, `app-react.test.ts`, `screenshots.test.ts`, `my-pages.test.ts`, `chatgpt-assertion.test.ts`.
- Expected answers extended with the new field or words (additions only): `api.test.ts` (`visibility:"public"` in the publish answer), `read.test.ts` (`visibility`, `appUrl` in the get answer), `app-react.test.ts` and `my-pages.test.ts` (`visibility` in a page object and a key's list), `app-access-account.test.ts` (`newPages:"restricted"`), `look.test.ts` (server instructions now end with `VIEW_URL_WORDS`), `rollback.test.ts` (migration `0021_visibility.sql` in the list).
- `allow.test.ts`: one new test for the `page=<uuid>` resume text; existing assertions untouched.
- `workers/view/browser-test/app-react.test.mjs`, `folders-react.test.mjs`, `app-comments-react.test.mjs`, `screenshots.test.mjs`: one setup line each (`UPDATE accounts SET new_pages = 'public'`), because they publish pages with a person's key and test public cards, links and screenshots.
- `workers/api/smoke-test/smoke.test.mjs`: three failing cases added.
- `workers/view/test/preview.test.mjs` and `suspension.test.mjs`: a helper `publicAccount()` makes the new account's pages public (these tests publish with a person's key and look at the public link); assertions untouched.
New tests: `workers/api/test/restricted-pages.test.ts` (18, workerd) and `workers/view/browser-test/restricted-pages.test.mjs` (7, Chromium).

## What was not verified
- **Smoke cannot read a restricted page's link back** (the API never returns it), so on speck.page it proves the app address, the refused public ask and the signed-out app behaviour, not what the link answers. That answer (byte-identical to a never-existing link, for `/a/`, `preview.jpg`, `/s/` read and write, public to restricted and back, taken down) is proved in workerd and in Chromium, where D1 is readable.
- Real Cloudflare (D1, the viewer on speck.page, Browser Run): nothing was called; the stand-in was used.
- Real phone, Safari and Firefox. The resume-after-sign-in path was tested in Chromium with the GitHub stand-in.
- The `founder` key (`mayReach`) can still reach any non-e2e page, restricted or not; this task did not change it.
- Restricted pages show "Preview not ready yet" on cards (no screenshot is taken). Previews already posted in chats are not recalled (the dialog says so). Pictures of a restricted page still load from `/i/` by address until R-0020 B2. State for restricted pages is not built; agents are told so.

## From this deploy
From this deploy, **the founder's own new pages are restricted**, and a page that uses saved state (the guest's `/s/` reads and writes) needs "Anyone with the link" in Account, New pages, or the person making that page public. Existing pages are unchanged and stay public.

## The founder's steps
1. Have an agent publish a page (for example "publish a page that says hello"). It answers an address at app.speck.page, not speck.page.
2. Open that address on the phone: signed in, you see the page with a Private badge.
3. Open the same address in a private window: you are sent to sign in, and after signing in you land on that page.
4. In the app, press "Make public...", confirm, and open the link (speck.page/a/...): it serves. Press "Make private...": the link answers "Not found" again.
5. Account, New pages: choose "Anyone with the link" and have an agent publish another page: it gets a speck.page link as before. Choose "Only people with access" to go back.

## Founder proof

2026-12-16, the founder, after the deploy: "Restricted pages look good".
