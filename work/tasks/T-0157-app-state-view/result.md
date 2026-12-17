# T-0157 result

## Built
- **Capabilities** (`packages/core/src/capabilities.ts`, exported from `index.ts`): `readMyPageState` and `writeMyPageState`. The session's owner of a live page, at any visibility; archived, removed, another person's and unknown are the one `not_found`. The read has `/s/`'s shape (`seq`, `visitorsCanChange`, `slots` with `by: "agent"`); the write is `setState` as the person (slot rules, 2,048-byte values, `baseSeq` answers, 0 creates, `null` removes).
- **`by` value:** no migration. `state_slots.updated_by` / `state_changes.created_by` are free `TEXT`; the write stores `user:<accountId>` (the label `personOf` already gives a session). The viewer still shows every non-guest `by` as `"agent"`.
- **Routes** (`workers/api/src/app-react.ts`): `GET /_api/pages/<id>/state` (added to `PAGE_READ`) and `POST /_api/pages/state` `{csrf, artifactId, key, baseSeq, valueJson}` under every existing `/_api/` rule. `valueJson` is the value as JSON text because the body check refuses fractions; body cap 8,192 bytes. Refusal statuses are the viewer's (400/404/409/413).
- **Bridge, frame side:** `workers/api/src/state-shim.ts` (script string) is passed to `compose` through a new optional 6th argument (`page-comments-lib.js`/`.d.ts`), so only the app's frame document gets it, not the chat preview. It answers `fetch` of path `/s/<x>` (GET/HEAD/POST, any host) with `postMessage` to `window.parent` and a `Response` built from the reply; the Promise is resolved by the `message` event (only from `window.parent`). Other fetches go to the real `fetch`, blocked as before.
- **Bridge, app side:** `workers/api/app/src/lib/state-bridge.ts` (shape/size checks, calls the two routes with the form token read via `GET /_api/session`, never sent into the frame), `api.ts` (`stateAnswer`), and a branch in `comment-view.ts`'s `onMessage` (already checks `event.source === frame.contentWindow`). It uses the page it shows and ignores the id in the address. Only status and the `/s/`-shaped JSON go back.
- **Board template:** the "Open the public link to see live cards" gate is removed from `board.ts`; the prompt's "(paste this page's public link here)" is unchanged.
- **Docs:** `workers/api/README.md` new section "A page's data inside the app (T-0157)", including the stated threat-6 limit. `DESIGN.md` does not describe state in the page view, so it is unchanged.

## Tests
- `workers/api/test/app-page-state.test.ts` (6): owner read/write/conflict/null/oversize/bad key on public and restricted pages; stranger = unknown id (both routes, byte-equal); archived; key alone, key beside session, no session, wrong/missing Origin, cross-site, wrong/missing/other-session token, oversized body; `/s/` unchanged (restricted unknown, guest refused without the checkbox); the frame document's header set equals `frameHeaders` + cache-control, policy and sandbox as before, shim present, no timer, no secret.
- `workers/view/browser-test/page-state-react.test.mjs` (1, about 7 s): a public Board copy at `/pages/<id>` shows cards, not the note; a restricted page reads the agent's value, a write from the page is stored (`user:<account>`) and read back; the restricted page's `/s/<link>` and `/a/<link>` answer 404.
- Changed one existing assertion, `app-comments-react.test.mjs` (hostile page): its fetch of `<view>/s/x` used to fail; by the contract it is now answered by the bridge with the page's own data (`status 200`). Every other hostile fetch still fails.

## Commands and results
- `npm run build:app`: ok. `npm run check`: clean. `npm run lint:react`: clean.
- `npx vitest run --project workers`: 52 files, 1370 tests passed. `npx vitest run --project view`: 15 files, 443 passed.
- `npx vitest run --config vitest.browser.config.ts` on `page-state-react`, `app-comments-react` (11), `app-comment-write-react`, `browse-react`, `visitors-react`: all passed (29 + the new one).
- `scripts/work-check lint`: run after this file; see the final report.
- No new timer or effect; no header or policy changed (asserted in the workers test).

## Deviations / notes
- No smoke step, as the contract says (the frame cannot be driven from `scripts/smoke`).
- Anything that runs in the owner's frame can change that page's own data (accepted, README states it). A page script's `fetch` of any `/s/…` address, on any host, reaches the page's own data.

## Founder proof (2026-12-16)
- The founder opened a board inside the app and it read and kept its cards (confirmed in the executive session; recorded from the handoff of 2026-12-17).
