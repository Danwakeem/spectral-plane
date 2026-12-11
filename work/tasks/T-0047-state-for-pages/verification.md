---
task: T-0047
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: abc020d0665491e6d1d540895bdb3fbb296f4f0a
verdict: pass-with-notes
---

## Scope of the review

Head `abc020d0665491e6d1d540895bdb3fbb296f4f0a` (`git rev-parse HEAD`): the worker's commit 474b82e plus a merge of `origin/main`. `git status --short` was empty before this file. I read AGENTS.md, the contract, then `result.md`, then R-0007 §4, §5, §9 and §11 "Task S2", and reviewed `git diff origin/main...HEAD` (23 files, +1405/−25). I did not call the production API or speck.page. My own probes are under `/tmp/spectral-plane/T-0047/review/`.

## Commands and real results

All in `/home/user/spectral-plane/.worktrees/T-0047`.

```
npm run check                            -> tsc -p tsconfig.json, no errors
npx vitest run --project workers         -> Test Files 12 passed (12); Tests 475 passed (475)
npx vitest run --project view            -> Test Files 10 passed (10); Tests 395 passed (395)
npx vitest run --project smoke           -> Test Files 1 passed (1);  Tests 38 passed (38)
                                            (908 in total, as expected)
bash scripts/deploy-guard.test.sh </dev/null 2>&1 | tail -2
                                         -> deploy-guard.test: running 533 cases, 4 at a time (4 CPUs)
                                            deploy-guard.test: 535 passed, 0 failed
shellcheck scripts/smoke scripts/deploy-guard -> no output, exit 0
npm run test:browser                     -> Test Files 7 passed (7); Tests 66 passed (66)
```

The browser run was the plain `npm run test:browser`, run twice, with the environment's `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`. `playwright install` could not download (the proxy refused the host), but it exited 0 because `/opt/pw-browsers` now holds a `chromium_headless_shell-1248` entry, and vitest then ran all 7 files. So I ran criteria 1, 2 and 4 myself. The symlink directory `/tmp/spectral-plane/T-0047/browsers` from the worker was present, and I did not need it.

Reviewer probes:

- `review/csp-probe.mjs`: a Node server serving a page with `sandbox allow-scripts; … connect-src <origin>/s/` in Chromium, a cookie set for that origin, and fetches to many paths. Results below.
- `review/g-origin-main/*` and `review/g-HEAD/*`: `git archive` copies of `origin/main` and `HEAD`, each with one line added to a viewer or API source, checked by that tree's own `scripts/deploy-guard`. Results below.

## Acceptance criteria

1. **Read, change and show; a second browser sees it: met (run by me).** `browser-test/state.test.mjs` "criterion 1" passed in the run above. It covers the read, the click, the new value shown as `by guest`, a second Chromium process, and a reload. "The example in the tool descriptions" runs `STATE_PAGE_EXAMPLE` as written.
2. **Two pages change one slot at once: met (run by me).** `browser-test/state.test.mjs` "criterion 2": one 200 and one 409, and the loser shows the conflict message. `test/state.test.mjs` "two requests at once" covers the same in workerd.
3. **Take-down and put-back: met.** `test/state.test.mjs` "take-down" runs with the flag `on`, `off` and `down`, each in its own Workers. `GET`, `POST` (valid and invalid body) and `HEAD` on a taken-down link equal the never-issued answer in status, body and headers (`sameAsUnknown`). The agent still reads the state, and after put-back the state is there. The test "a link revoked behind the capability" revokes the row directly, then writes: still the 404, and no row is added. Reading the code, `changeSlotAsGuest` puts `l.revoked_at IS NULL` into the `INSERT … SELECT FROM links` itself, and the slot update and the trim run in the same `batch()`. Take-down revokes every link of the artifact (`store.ts:200`), so the `/s/` check matches the one `/a/` uses (`store.ts:182`).
4. **Isolation: met in Chromium (run by me); there is no second browser.** `browser-test/isolation.test.mjs` "criterion 3(f)" passed, together with all the older blocked-channel tests. The `fetch`, `xhr`, `websocket`, `eventsource` and `beacon` channels to another origin are still blocked under the wider `connect-src`. My probe confirmed and extended this in Chromium:
   - blocked: `/i/x`, `/_sdk/x.js`, `/S/x`, `/s`, `/sx/x`, `/a/x`, `/s/../a/x`, `/s/%2e%2e/a/x`, `/s/%2E%2E/i/x`, and another origin's `/s/ok`;
   - allowed, and harmless because the viewer gives a 404 for it: `/s/x/..%2f..%2fa`;
   - no `/s/` request carried the cookie set for the origin.

   Only Chromium is installed, so Firefox and WebKit are not run. `result.md` says so, as the contract asks.
5. **Guest limits, headers, paths, cap: met.** `test/state.test.mjs`:
   - a guest can't create a slot (a missing slot is 404 `not_found`, and `baseSeq: 0` is 400) or remove one (`null` is stored as a value);
   - the 2,048-byte value boundary and the 4,096-byte body cap give 413, 2 MB included;
   - after 200 guest changes the 201st is 413, an agent's change still lands and doesn't free the day, and guest changes older than 24 hours stop counting;
   - every answer passes `judged()`: JSON, the full header set with the new CSP, `nosniff`, exactly one `access-control-*` header, no `Set-Cookie`, no `Location`;
   - `/s%2F<id>`, `/s/..%2Fa%2F<id>`, a trailing slash, an extra segment, `%00`, upper case, `/S/`, `//s/` and others get the plain 404 (a POST to them gets the usual 405);
   - `PUT`, `PATCH`, `DELETE` and `OPTIONS` get 405 with `Allow: GET, HEAD, POST`.
6. **Smoke steps: met as far as possible before deploy.** `scripts/smoke` adds:
   - an unknown `/s/` link over GET and POST, byte-equal to an unknown page;
   - a guest read of a slot an agent made (`by: "agent"`);
   - a guest change, a read of it, a conflict, a repeat, a create that is refused, `null` as a value and a bad body;
   - the agent reading `by: guest`;
   - take-down (GET and POST equal to an unknown link) and put-back.

   `smoke.test.mjs` has the passing run, with the new `ok` lines, and six new failing cases. Each fails with the expected message, for example a missing CORS header, `Access-Control-Allow-Credentials`, an ignored old `baseSeq`, a guest create, and a taken-down page still showing state. The file also has a passing run with only guests switched off. While the flag is off for `guest`, the smoke still checks the unknown link and the guest read through `/s/` on speck.page. For the first guest write it accepts the exact "page state is switched off right now" 404 (after its retries), prints `smoke: state: guest writes OFF, not checked`, and passes.

   **If the flag is turned on for `guest` before merge:** the smoke then really does a read and a write through `/s/` on speck.page. Any wrong status, body or header on the read, the change, the conflict, the create refusal, `null`, the bad body, the agent's read, the take-down or the put-back calls `die`, so the deploy fails and rolls back. The one gap is the pattern every flagged step of the smoke already shares: if guest writes regress to answering exactly the "switched off" 404, the smoke passes with the OFF line. So whoever checks the deploy log must look for `smoke: ok: state: guest change` and `smoke: ok: state: taken down: …`, not only `smoke: PASS`. Note also that `spectral-state` for `guest` is the same flag every agent label not matching `e2e|agent:…` gets, so "on for guest" in practice means on for everyone, as `result.md` says.

## Threat model, line by line

| Line | Status | Evidence |
|---|---|---|
| `/s/` takes no key and never acts with one | holds | The viewer passes only `linkId` and the capped body bytes to `ViewResolver.readState`/`writeState` (`workers/view/src/index.ts`, `state()`), so no request header reaches the API. `writeState` and `viewState` take no `Context.principal`; their context is `{store, now, writesEnabled}`. |
| A guest write reaches nothing but changing an existing slot's value | holds | `ViewResolver` exposes only `resolve`, `resolveImage`, `readState` and `writeState`. `changeSlotAsGuest` requires the slot at `baseSeq` (`?5 > 0`, slot seq `= ?5`), and its upsert runs only if the slot `EXISTS`. A value is always JSON text, never SQL NULL, so it can't remove. Tests: "never creates or removes a slot", `guest-state.test.ts` "never creates a slot". |
| Limits; 200 guest changes a day; agents neither count nor are limited; recorded as `guest` | holds | `created_by = 'guest'` is a literal in the INSERT, and the count is in the same statement. The agent path (`changeSlot`) is unchanged and has no guest count. Tested (see criterion 5). |
| Take-down answers as never-existed, flag on or off | holds | `writeState` checks the link before the body and the flag. `stateAnswer` maps `NO_SUCH_LINK` to `null`, and the viewer answers `notFound()` for it, the same as for an unknown link. Tests cover the flag on, off and down. |
| No write between check and write | holds | One `INSERT … SELECT FROM links l WHERE l.revoked_at IS NULL …` in one `batch()` with the upsert and the trim (`workers/api/src/store.ts`, `changeSlotAsGuest`). Tested by revoking behind the capability. |
| After put-back the state is back | holds | Tested in workerd and in Chromium. |
| JSON, full header set, nosniff, no redirect, no HTML | holds | `Response.json` and then `withSecurityHeaders`. The unknown-link answer is the existing `text/plain` 404, as the contract asks. The one exception is a 500, which is the existing `text/plain` "Internal error" without the CORS header: not HTML. |
| Encoded paths get the usual 404 | holds | Matched on `new URL().pathname`, `^/s/([^/]+)$`, and the id must pass `LINK_ID`. Tested. |
| Over-cap body refused before parsing | holds | `cappedBody` reads at most 4,097 bytes and cancels the stream, and the core checks `byteLength > 4096` before `TextDecoder`/`JSON.parse`. An unknown or taken-down link answers 404 first. |
| Other methods refused | holds | 405 with `Allow: GET, HEAD, POST`. Tested. |
| Wider CSP can't reach `/a/`, `/i/`, `/_sdk/`, the API or another origin | holds in Chromium | Isolation tests and my probe (criterion 4). **Redirect residual:** in my probe, a same-origin 302 from `/s/redir-a` to `/a/x` was followed and read, because CSP matching ignores the path after a redirect. This is not reachable today. The viewer never answers a redirect under `/s/` (tests check `Location` is absent on all `/s/` paths), and `run_worker_first: true` keeps asset serving, which does redirect, out of `/s/`. `/a/` answers carry no CORS header, so even a followed redirect would be unreadable. A guard against future change is suggested below. |
| `/s/` requests carry no cookie | holds | Isolation "criterion 3(f)" with a seeded cookie and a control page that does receive it. My probe agrees. The viewer sets no cookie (`judged()` and smoke `forbidden_headers`). |
| `Access-Control-Allow-Origin: *` only on `/s/` | holds | Set only in `state()` from `STATE_ANSWER_HEADERS`. It is not on `/a/` (tested), and not on `/s/` 405s or 500s. `/_sdk/` keeps its own, which is older. The smoke rejects any other `access-control-*` on `/s/` and any on other viewer paths. |
| Flag: guest writes behind `spectral-state` as `guest`, failing closed; authorization, validation, limits and take-down not behind it | holds | `isFlagEnabled(env, "spectral-state", null)` gives the distinct id `guest` (`flags.ts:124-126`) and fails closed (the `down` mode test). The flag is asked after the link, body and size checks. Reads never ask. `guest-state.test.ts` shows the flag is not asked for a gone link. |
| `scripts/deploy-guard` change | holds; not weakened elsewhere | Probes on copies of `origin/main` and `HEAD`. At HEAD, ACAO named in `security-headers.ts`, `index.ts` or `workers/api/src/view.ts` is rejected. In `origin/main`, ACAO in `security-headers.ts` passed through the older "shared name" logic, so HEAD is stricter there. For every other SDK-only name and value, the result is the same on both trees (CORP `cross-origin`, the immutable `Cache-Control` value and the SDK `sandbox` CSP are all accepted in `header-constants.ts` on both: an older hole, see suggestions). The only loosening: `header-constants.ts` may name ACAO with any value, not only `*`. The lint doesn't check that value, but `judged()` (`*` and nothing else) and the smoke (`access-control-allow-origin: *` exactly, no other `access-control-*`) do. |
| T-0043 rule untouched | holds | `context.ts` and `http.ts` are not in the diff. `mcp.ts` changes only two description strings. |
| Example uses textContent, not innerHTML | holds | `STATE_PAGE_EXAMPLE` (`packages/core/src/state-example.ts`) uses only `textContent`. Both tool descriptions also say "Show a value with textContent, never as HTML". |

## Blocking findings

None.

## Suggestions

1. **Smoke, once guests are on:** after the flag is on for `guest`, make the first guest write in `scripts/smoke` (`revise guest_set "state: guest change"`) require success rather than accept "switched off", or have the executive's deploy-log check look for `smoke: ok: state: guest change`. Otherwise a regression that makes every guest write answer "switched off" still passes the deploy. The smoke's unknown-link and guest-read steps sit inside the agent-state `else`, so they are also skipped whenever state is off for `e2e`, even though reading is never behind the flag.
2. **Pin the "no redirect under `/s/`" assumption:** the CSP's path limit lasts only as long as no `/s/` answer redirects (a same-origin redirect is followed, as shown above). Add a line to `workers/view/README.md` (or a comment at the `/s/` route) saying a redirect under `/s/` would let pages reach any speck.page path. Optionally add an over-cap and an encoded-path step to the smoke.
3. **deploy-guard:**
   - Add `deploy-guard.test.sh` cases for the new exception: ACAO named in `security-headers.ts` is rejected, and a non-`*` ACAO value in `header-constants.ts` is rejected (or document that the tests and the smoke own the value).
   - Separately, and older than this task: any SDK-only name and value written into the viewer's header module becomes "shared" and passes the lint.
4. Minor:
   - A guest's `null` is stored as the text `null`, and an agent's removal as SQL NULL, but both show as `value: null` in `read_state` `changes`. Only `slots` tells them apart.
   - Agent changes can trim guest rows out of the last 1,000 and so free up the guest day (abuse accepted at this stage).
   - A key labelled `guest` would count as a guest (as `result.md` notes).
