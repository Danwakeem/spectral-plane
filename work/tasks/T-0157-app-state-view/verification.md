---
task: T-0157
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: e186348fd0866d1b00c2a366de7ec572175116f7
verdict: pass-with-notes
---

# T-0157 verification

One review round, risk `boundary`. I reviewed e186348 (branch `t-0157-final`), one commit on origin/main 9eace65; `git diff origin/main` is the whole change. I did not rely on `result.md`: I read the code and ran the checks myself. I changed no tracked file; the only change in the worktree is this file. Scratch root: `$TMPDIR/spectral-plane/T-0157/review/` (empty).

## Criteria

1. **The owner's board in the app shows cards from state: pass.** `page-state-react.test.mjs` copies the Board (public), opens `/pages/<id>`, waits for a card button inside the frame and asserts that the frame's text has no "Open the public link". The board template change is the removed gate line plus one comment line (`board.ts`, script only). The look and the prompt, including "(paste this page's public link here)", are unchanged.
2. **A restricted page works for its owner, and the viewer still answers it as unknown: pass.** The same test reads a value an agent saved, clicks the page's own POST (to `https://speck.page/s/<id>`, another host), reads it back, and checks the stored row (`updated_by = user:<account>`). Every link of the page still gets 404 at `${view}/s/` and `${view}/a/`. The workers test checks `viewState` for the restricted link too.
3. **Workers tests cover the Scope and the threats: pass.** `app-page-state.test.ts` covers owner read and write at both visibilities, conflict with setState's words, idempotent repeat, `null` removes, 413 and 400 cases, stranger and unknown answered identically on both routes (headers aside), archived → 404 on both, key alone, key beside session, no session (401), wrong, none and viewer Origin, cross-site, wrong, missing and other-session csrf, oversize body, no CORS or set-cookie, the guest checkbox still refusing, and the frame document (shim present, headers equal `frameHeaders`, CSP `sandbox allow-scripts` with `connect-src 'none'`, no key, token or csrf in the body).
4. **Headers unchanged, only state crosses: pass.** `frameRoute`, `frameHeaders`, `framePolicy` and the shell's policy are untouched by the diff. The only change in the frame document is the shim, inserted after `FRAME_SCRIPT` through the new optional `compose` argument.
5. **FDN-027 and checks: pass.** The added lines contain no `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout` or `setInterval`. The shim waits on a Promise that the `message` event resolves.

## Commands run (results on e186348)

- `npm run build:app`: exit 0. `npm run check`: exit 0. `npm run lint:react`: exit 0.
- `npx vitest run --project workers` with app-page-state, app-comment-view, app-react, app-templates, guest-state and state: 6 files, 65 passed. Then the whole `--project workers`: 52 files, 1370 passed.
- `npx vitest run --config vitest.browser.config.ts` with page-state-react, app-comments-react and browse-react: 3 files, 15 passed, 15.3 s wall for the three in parallel.
- `scripts/work-check lint`: 153 tasks ok.

## What I checked

- **App side (`state-bridge.ts`, `comment-view.ts`).** The handler sits behind the existing `event.source !== frame.contentWindow` check. `acceptStateAsk` takes only `{id: positive safe integer, method: GET|HEAD|POST, body: string for POST / null otherwise}`. `answerStateAsk` uses the view's own `artifactId` and calls only `/_api/pages/<id>/state` and `/_api/pages/state`. It never takes a page id, route, method of the app or host from the frame. Before any request it checks the body size (4096), JSON, key type and length, `baseSeq`, and value size (2048). The csrf comes from `getSession()` and goes only into the app's own same-origin POST. The reply posted back is `{id, status, body}`: the 200 JSON of the route, or `{error:{code,message}}`. A reply is dropped if the frame was redrawn meanwhile (`frame === sender`).
- **What reaches the page's script.** `readMyPageState` maps every slot's `by` to `"agent"`, and `visitorsCanChange` is the owner's own setting. So `user:<account>` never reaches the frame, and the read answer has exactly `/s/`'s keys (`seq`, `visitorsCanChange`, `slots`). The workers test compares them for a public page. No new exposure.
- **Frame shim (`state-shim.ts`).** It intercepts only `new Request(input, init)` whose URL path matches `^/s/[^/]+$` with GET, HEAD or POST. Everything else goes to the original `fetch`, which `connect-src 'none'` blocks as before. It accepts answers only where `e.source === window.parent`, and only for an id it is waiting on. It is injected only by `app-react.ts`'s `composed()`. `page-preview.html` calls `compose` with five arguments (no shim), and `workers/view` does not use `compose`. Navigating the frame away to collect answers elsewhere is limited by the shell's `frame-src ${app}/_frame/`, and any such document is still the owner's own.
- **Capabilities.** `myStatePage` uses `personOf` (session, csrf on the write), `stateOf(...).live` (an owner's or founder's take-down revokes the links, so the page is not found) and `mayActOn`. A miss is `noSuchArtifact()`, the same answer as an unknown id. The write delegates to `setState` with the person's principal, so the slot, size and `baseSeq` rules are the same code. The viewer's `viewState`, `writeState` and `changeSlotAsGuest` are not touched.
- **Routes.** Both go through `apiRoute`'s existing rules: `Authorization` refused before anything else, cookie, Origin and `Sec-Fetch-Site` in `jsonBody`, an 8192-byte cap on the write, and `refusal` with no CORS header. `stateError` maps `unauthorized` and `refused` to 403 and the rest to the viewer's statuses.
- **Hostile-page assertion.** Only `fetchState` changed, from `failed` to `status 200`. The page asked for `${view}/s/x` and got its own page's data, which is exactly what the contract asks for. `fetchApi`, `postApi`, `fetchEvil`, the beacons, the navigation, top-URL and popup assertions are unchanged and pass.

## Blocking findings

None.

## Suggestions (not blocking)

1. `readMyPageState` reports a slot that a guest last changed as `by: "agent"`, where `/s/` would say `"guest"`. A page that shows who changed a slot would read differently in the app than on the public link. Passing `"guest"` through (`s.by === "guest" ? "guest" : "agent"`, as `viewState` does) would make the shapes identical.
2. The contract names the README's "Restricted pages" section for the docs. It still says "a restricted page has no state ... State for restricted pages is not built here" (README, Restricted pages, "What a publish starts as"). That is still true for agents and the viewer, but one clause such as "its owner's page view in the app reads and writes it (T-0157)" would keep it accurate. `RESTRICTED_STATE_WORDS` for agents can stay until the Browse task.
3. A page's own script can make the app call `/_api/pages/<id>/state` in a tight loop. It can only reach its own page, and that is accepted under threat 6, but it is unthrottled. Note it for when invited editors or other people's pages come in.
