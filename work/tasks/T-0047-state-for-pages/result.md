---
task: T-0047
author: worker
---

**Everything in the contract was run. One caveat on the browser run:** `npm run test:browser` first runs `playwright install`, and the pre-installed Chromium is revision 1243 while Playwright 1.64.1 wants 1248, so I ran the same vitest command directly (`npx vitest run --config vitest.browser.config.ts`) with `PLAYWRIGHT_BROWSERS_PATH` pointing at symlinks in `$TMPDIR/spectral-plane/T-0047/browsers` (1248 to 1243). CI's own install is unaffected.

## Summary

A page published on speck.page reads and changes its own state with `fetch` on `/s/<its link id>`. A guest's change is kept, seen by the next visitor and by the agent (as `by: guest`). The design (R-0007 §4, §5, §9, §11 Task S2) was followed as written.

- **Core** (`packages/core/src/capabilities.ts`): `viewState` and `writeState`; constants `MAX_GUEST_CHANGES_PER_DAY` (200), `MAX_STATE_BODY_BYTES` (4,096), `NO_SUCH_LINK`. `writeState` takes the link id and the request's bytes. Order: link shape, link live, body (cap, UTF-8, JSON, key, `baseSeq` of 1 or more, value size), then the flag (a callback the adapter supplies), then one write that checks the link again. A guest's `null` is stored as the value `null`; a guest never creates or removes a slot (`missing` is `not_found`).
- **Store** (`workers/api/src/store.ts`, interface in `packages/core/src/store.ts`): `isLinkLive`, `readLinkedSlots` (one batch: liveness and reads agree) and `changeSlotAsGuest`: one D1 `batch()` whose insert statement selects from `links` where `revoked_at IS NULL`, requires the slot to exist at `baseSeq`, the value to differ, and fewer than 200 `created_by = 'guest'` changes since 24 hours ago. The slot and the history trim follow in the same batch. No migration: it uses the T-0044 tables, and no new resource.
- **API entrypoint** (`workers/api/src/view.ts`): `readState(linkId)` and `writeState(linkId, body)` on `ViewResolver`. They answer `null` for "no such link" (the viewer then gives the plain 404 of `/a/`), otherwise the `Result`. `writeState` asks `spectral-state` with `isFlagEnabled(env, "spectral-state", null)`, which is the distinct id `guest`.
- **Viewer** (`workers/view/src/index.ts`): `GET`/`HEAD`/`POST /s/<one segment>` matched on the raw path, so `/s%2F…` and `/s/..%2Fa%2F…` are the usual 404. The body is read up to 4,097 bytes before anything else; the core refuses a longer one with `413`. Answers are `Response.json`, never a redirect, plus `Access-Control-Allow-Origin: *` (declared in `header-constants.ts` as `STATE_ANSWER_HEADERS`). Other methods on `/s/<id>`: `405`, `Allow: GET, HEAD, POST`. The unknown, taken-down and malformed link answer is the byte-identical plain `404 Not found` of `/a/` (with the one CORS header, so a page can read it).
- **CSP** built from `ARTIFACT_ORIGIN` as the `/_sdk/` entries are (`{state}` placeholder in `header-constants.ts`).
- **Tool descriptions:** `publish_artifact` and `set_state` carry `STATE_PAGE_EXAMPLE` (`packages/core/src/state-example.ts`, 17 lines). `browser-test/state.test.mjs` runs that exact text in Chromium.
- **`scripts/deploy-guard`:** it refused the viewer source naming `Access-Control-Allow-Origin` (a lint that SDK-only headers are set by `_headers` alone). It now lets `workers/view/src/header-constants.ts`, and no other file, name that one header; the existing cases that reject it in `index.ts`, the API and the core still pass.
- **Docs:** `workers/view/README.md` (routes, a "State" section, test table), `workers/api/README.md` (guest rules, the flag, the smoke).

## The CSP, before and after

Before: `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' https://speck.page/_sdk/; style-src 'unsafe-inline' https://speck.page/_sdk/; img-src data: blob: https://speck.page/_sdk/; font-src data: https://speck.page/_sdk/; media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'`

After: the same, with only `connect-src https://speck.page/s/` in place of `connect-src 'none'`. Written out again, independently, in `workers/view/test/view.test.mjs`, `workers/view/test/origin.test.mjs`, `scripts/smoke` and `workers/api/smoke-test/smoke.test.mjs`.

## The flag (what the smoke needs)

The design settles it: guest writes ask `spectral-state` inside `ViewResolver` with the id `guest`, so there is one switch, and it must be on for everyone. **The flag is on for `e2e` only today, so guest writes are off in production after this deploys.** Nothing breaks: reads work, guest writes answer `404` "page state is switched off right now", and the smoke prints `smoke: state: guest writes OFF, not checked` for the guest write steps and passes (tested). For the smoke to prove the writes and the take-down checks on speck.page, `spectral-state` must be on for `guest` as well: on for everyone (`scripts/agent-flags`), which the founder or executive must decide, since it opens the viewer to writes from anyone with a link. I did not change a flag. The smoke cannot turn it on itself (it has no flag access, by design).

## Acceptance criteria

| # | Met by |
|---|---|
| 1 | `browser-test/state.test.mjs` "criterion 1": the page reads `"free" by agent`, a click writes, the page shows `"taken" by guest`; a second Chromium process opens the link and shows it; the agent's `read_state` shows `by: guest`; a reload shows it. Also "the example in the tool descriptions": the published example reads its slot, shows markup as text, changes it, and is told "someone changed it first" after an agent beat it. |
| 2 | `browser-test/state.test.mjs` "criterion 2": two pages, two browsers, both loaded, both clicked at once: exactly one `answered 409`, the loser shows the conflict message, the winner's value is stored (`by: guest`). Also `test/state.test.mjs` "two requests at once". |
| 3 | `test/state.test.mjs` "take-down", run against separate Workers with the flag on, off and down: `GET`, `HEAD` and `POST` (valid and invalid bodies) on a taken-down link equal a never-issued link's answer (status, body, headers); the state is unchanged, the agent still reads it, after put-back it is there and writable. `browser-test/state.test.mjs` "criterion 3": an open page gets "no state" and a 404 on write; after put-back and reload the value is back, and the 404'd click wrote nothing. `workers/api/test/guest-state.test.ts`: a link revoked after the capability's check (store called directly) writes nothing. `scripts/smoke` repeats it on speck.page (when guest writes are on). |
| 4 | `browser-test/isolation.test.mjs` "criterion 3(f)" (35 tests in the file, all pass), with a recording proxy as the CSP's state origin: `/s/` read and write work and are readable; the request has `Origin: null`, no `Cookie` (a cookie was seeded for 127.0.0.1, and the same cookie does arrive from an unsandboxed control page with `credentials: include`), no `Authorization`, no `Referer`; a page cannot fetch `/a/<id>`, `/sx/`, `/s`, `/s/../a/<id>`, `/s/%2e%2e/a/<id>` (no request reaches the proxy), nor the API (`GET` and `POST`; no request reaches the recorder). All the old blocked-channel tests still pass. **No browser other than Chromium:** only Chromium is installed, and installing others is not allowed here; the test file launches `chromium` only, so adding Firefox or WebKit is a one-line change where they are installed, but I did not do or run it. |
| 5 | `test/state.test.mjs`: a guest can't create (`404`, and `baseSeq: 0` is `400`) or remove (`null` is stored as a value, the slot stays); a value of 2,048 bytes is accepted and one over is `413`; bodies over 4,096 bytes (including 2 MB) are `413`; bad JSON, key, `baseSeq`, non-UTF-8 are `400`; 200 real guest changes pass and the 201st is `413`, then an agent's change still works and does not use up the day, and guest changes older than 24 hours stop counting. Every answer in those tests passes `judged()`: JSON, the whole header set with the new CSP, `nosniff`, one CORS header, no cookie, no `Location`. `/s%2F<id>`, `/s/..%2Fa%2F<id>`, a trailing slash, an extra segment, `%00`, upper case, a short id, `/s/`, `/s`, `/S/` and `//s/` are all the plain `404` (POST to a non-`/s/<segment>` path is the existing `405`). |
| 6 | `scripts/smoke`: unknown `/s/` link (GET and POST, byte-equal to an unknown page); guest read of a slot an agent made; guest change, conflict, repeat, no creation, `null`, bad body; the agent reads it as `guest`; take-down (`GET`/`POST` as an unknown link) and put-back. `workers/api/smoke-test/smoke.test.mjs`: the passing run lists the new `ok` lines; failing cases: a state answer without the CORS header, one with `Access-Control-Allow-Credentials`, an unknown state link answering 200, a guest write that ignores an old number, a guest who may create a slot, a taken-down page that still shows its state; and a passing run with only guests switched off. The executive verifies the deploy log after merge. |

## Commands run, with their results

All in `/home/user/spectral-plane/.worktrees/T-0047`, after the last code change.

- `npm run check`: no output after `tsc -p tsconfig.json` (passes).
- `npx vitest run --project workers`: `Test Files 12 passed (12)`, `Tests 475 passed (475)`.
- `npx vitest run --project view`: `Test Files 10 passed (10)`, `Tests 395 passed (395)`.
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 38 passed (38)`.
- Browser (see the first line): `Test Files 7 passed (7)`, `Tests 66 passed (66)`.
- `shellcheck scripts/smoke scripts/deploy-guard`: no output (passes).
- `PATH=/usr/bin:/bin bash scripts/deploy-guard.test.sh </dev/null`: `534 passed, 1 failed`. The failure is `parsed deploy.yml: step ids and conditions`: `ruby: command not found` in this container, so it does not test my change. (Before I allowed the header module to name the CORS header, 8 cases failed, all on that lint.)
- `scripts/work-check.test.sh`: `415 checks passed, 0 failed`. `scripts/test-scripts.test.sh`: `5 checks passed, 0 failed`.

## Choices the design left open (what a caller or a guest sees)

1. **Order of checks for a guest write:** link live (404 if not), then body validation (400/413), then the flag (404 "switched off"), then the write. So a taken-down or unknown link answers 404 whatever the flag and the body say, and validation errors do not depend on the flag.
2. **`baseSeq` for a guest is 1 or more** (a guest can't create, so 0 is never right): `invalid_request`. A missing slot is `404` JSON `not_found` ("no slot … only the page's agent creates slots"), distinguishable from the plain-text unknown-link 404 only by content type, which is safe because the link is live at that point.
3. **The day is a rolling 24 hours,** counted over `state_changes.created_by = 'guest'` (the last 1,000 changes are kept, which is more than 200). The limit answers `413 too_large` (the code set has no 429).
4. **The CORS header is also on the plain unknown-link 404 of `/s/`,** so a page can read it. No other `Access-Control-*` header exists anywhere.
5. **No log event** for `/s/` (the design's `state` event is not added; the closed log set is unchanged), as in T-0044.

## Not done, and suggestions

- Firefox and WebKit (see criterion 4).
- Flag state in production (above); founder decision.
- Suggestion: a publish key labelled `guest` would count toward the guest limit and show as a guest; key labels are chosen by the founder, but `authenticate` could refuse that label.
- Suggestion: the `viewer` ordering note: a page cannot tell "link taken down" from "unknown link", by design; a page that wants to say "this page is gone" only sees "no state".
- Not touched by design: the inbox, wish list, `wait_for_state`, notifications.
