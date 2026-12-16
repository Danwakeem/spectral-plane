---
id: R-0023
task: T-0150
title: What each test protects, what it costs, and what to cut
author: architect
date: 2026-12-16
revision: 2
status: research (proposals and seven decisions for the founder)
aps: [AP-017]
---

# R-0023 What each test protects, what it costs, and what to cut

The founder, 2026-12-16: tests cost time on every change, and end-to-end or integration tests should exist only for what is absolutely critical. This audit measures where CI time goes, classes every test file, and proposes a cut list. It removes no test. Every recommendation below is a **proposal**.

**In short.** One normal CI run takes **12.5 minutes**. **6.9 minutes** of it is one file, `smoke.test.mjs`, the tests of the post-deploy smoke script (tooling, not product). The browser tests take **4.7 minutes**, and 17% of their time goes to appearance tests. The proposed cuts bring a normal run to **about 6.5 to 7.5 minutes** (estimate). Every case that is the only proof of a boundary check stays. Two boundary checks have no failing case today; the build task adds one for each (§3, C1).

## How the numbers were taken

- Logs: `/tmp/spectral-plane/T-0150/ci193.log` (normal runner, PR run, 2 browser files failed) and `ci194.log` (slow runner; `npm test` failed with 55 tests, so the browser step never ran).
- Step times: the gap between consecutive `##[group]Run` timestamps (`sed 's/\x1b\[[0-9;]*m//g' LOG | grep '##\[group\]Run'`).
- Per file: vitest's result lines `✓ <project> <file> (N tests) <ms>` (`grep -E '\.test\.(ts|mjs) \([0-9]+ tests?'`). Per test: the slow-test lines vitest prints under each file (ms at line end), parsed by a scratch awk script.
- Project totals are sums of file times. Files run in parallel (4 CPUs), so a sum is "work", not wall time. Wall time is the step time.
- Counts of fragile patterns: `grep -rE` over `workers/*/test`, `workers/view/browser-test`, `workers/api/smoke-test` (patterns in §4).
- Times after the cuts are **estimates** (method stated with each). The first build task's CI run confirms them.

## 1. Where CI time goes

| Step (job `work-check`) | ci193 normal | ci194 slow |
| --- | ---: | ---: |
| Set-up, checkout, node, tofu install | 0:09 | 0:06 |
| Task records, contracts and review gate | 0:08 | 0:12 |
| Shellcheck, YAML, guards, infra validate | 0:17 | 0:38 |
| `npm ci` | 0:11 | 0:22 |
| Build app, types, React lint | 0:03 | 0:07 |
| **`npm test`** (workers, view, smoke projects) | **6:57** | **10:40** (failed) |
| **`npm run test:browser`** | **4:41** | not run |
| Script suites (started earlier, run beside the tests) | 0:00 | 0:00 |
| **Whole job** | **12:28** | 12:05 without browser |

On the slow runner, `npm test` took 1.53 times as long. With the browser step at the same ratio (about 7 minutes), that run would have needed about 19 minutes and hit the job's `timeout-minutes: 15` (estimate).

| Project | Files | Tests (ci193) | Sum of file times ci193 | ci194 |
| --- | ---: | ---: | ---: | ---: |
| workers (workerd, `workers/api/test`) | 49 | 1335 | 110 s | 179 s |
| view (both Workers, `workers/view/test`) | 15 | 437 | 112 s | 183 s |
| smoke (`smoke.test.mjs`) | 1 | 201 | 415 s (wall); 1857 s summed over its concurrent tests | 637 s (54 timed out) |
| browser (Chromium, `workers/view/browser-test`) | 35 | 409 | 767 s | not run |
| script suites (`scripts/*.test.sh`) | 15 | run only when their script changed | not run on 193 | `deploy-guard` ran beside `npm test`: "running 581 cases, 4 at a time (4 CPUs)", then "583 passed, 0 failed" (ci194 lines 1393–1394) |

**The smoke file is the whole `npm test` step.** Its wall time (415 s) equals the step (416 s, vitest "Duration 416.15s"). The workers and view projects finish in its shadow.

The 15 most expensive files (ci193, file time):

| # | File | Tests | Time | What its time goes to |
| ---: | --- | ---: | ---: | --- |
| 1 | `api/smoke-test/smoke.test.mjs` | 201 | 415 s | about 200 runs of `scripts/smoke`; median 9.6 s (of the 197 timed), 30 runs over 17 s (the run stops at the broken check, and app checks come late) |
| 2 | `browser-test/comments.test.mjs` | 45 | 148 s | the whole file in 2 host shapes; 4 anchor-accuracy tests take 80 s (27 + 26 + 13 + 13) |
| 3 | `browser-test/no-sideways-scroll-react.test.mjs` | 42 | 64 s | 7 screens × 3 widths × 2 looks |
| 4 | `browser-test/pins-react.test.mjs` | 9 | 45 s | 3 tests failed at the 8 s wait on ci193 (phone, archived, failed write); their passing times are unknown |
| 5 | `browser-test/app-comment-write-react.test.mjs` | 11 | 39 s | writing comments from the app |
| 6 | `browser-test/isolation.test.mjs` | 35 | 37 s | one test per channel, about 1.3 s each |
| 7 | `view/test/view.test.mjs` | 40 | 36 s | log tests with fixed waits of 300 to 400 ms |
| 8 | `browser-test/folders-react.test.mjs` | 12 | 34 s | folders on Pages |
| 9 | `browser-test/google-sign-in.test.mjs` | 5 | 34 s | 3 join flows of 6.5 to 7.6 s |
| 10 | `browser-test/access-account-react.test.mjs` | 19 | 31 s | Access and Account screens |
| 11 | `browser-test/chat-preview.test.mjs` | 42 | 30 s | 2 host shapes × 21 |
| 12 | `browser-test/account.test.mjs` | 5 | 24 s | adding and removing sign-in ways |
| 13 | `browser-test/app-react.test.mjs` | 12 | 21 s | the Pages screen |
| 14 | `api/test/images.test.ts` | 91 | 21 s | the 101-pictures-a-day limit (2.8 s) |
| 15 | `browser-test/app-comments-react.test.mjs` | 11 | 20 s | the read-only comments view |

## 2. What each file protects

How I judged: I read each file's header and test names, and sampled the large files (`comments`, `smoke`, `no-sideways`, `pins`, `sizing`). A file is **critical** when losing it lets a boundary open unseen: publish keys, take-down, what the viewer serves; also sign-in and sessions, data loss, a deploy that cannot roll back, and the Browser Run charge cap (AGENTS.md treats it as the one cost risk). **core**: a feature the founder uses. **detail**: appearance, wording, an edge case. **tooling**: tests of our scripts and of tests. Paths are under `workers/`.

**workers project, 49 files, 110 s together: cheap. No cut proposed.**

| Group | Files | Class | If lost |
| --- | --- | --- | --- |
| Keys | `keys`, `accounts`, `my-keys`, `agents`, `limits`, `app-access-account`, `api` | critical | a key reaches what it must not; a revoked key works; both adapters answer differently |
| Take-down, viewer reads | `takedown`, `my-pages`, `restricted-pages`, `list`, `view` | critical | a taken-down or restricted page is still served or listed |
| Sign-in, sessions, OAuth | `sign-in`, `google-sign-in`, `ask-before-joining`, `account-page`, `stay-signed-in`, `oauth`, `allow`, `chatgpt-assertion`, `app-react` | critical | someone signs in as another person, or an agent is allowed without the Allow screen |
| Data loss, rollback | `rollback`, `cleanup`, `revise`, `previews-survive-revise` | critical | a rollback breaks on the migrated D1; a shared file is deleted; history is lost |
| Charge cap | `screenshots` | critical | Browser Run is called past the cap |
| Features | `read`, `share-metadata`, `state`, `guest-state`, `wait`, `comments`, `app-comment-view`, `app-comment-write`, `save-comment`, `chat-preview`, `folders`, `pins`, `list-search`, `images`, `image-fetch`, `jpeg-strip`, `picture-strip`, `profile-picture`, `profiles`, `preview-slot`, `look` | core | the feature breaks for the founder or an agent (`image-fetch` also guards fetching private addresses; `*-strip` guards GPS in photos) |
| Appearance | `comments-look`, `app-design` | detail | the interface's colours or icons drift; a style attribute appears |

**view project, 15 files, 112 s.**

| Files | Class | If lost |
| --- | --- | --- |
| `view`, `security-headers`, `sdk-only`, `origin`, `suspension`, `images`, `log-guard` | critical | the viewer serves without its header set, at the wrong origin, a suspended account's page, or a key in the logs |
| `sdk` (282 tests, 12 s) | core | the vendored SDK is served wrong or publish accepts a forbidden reference |
| `state`, `preview`, `look`, `look-0.2.0`, `robots` | core | page state, link previews, the frozen look files, crawler rules |
| `look-in-chat` | detail | the look in chat apps that block the frame's base |
| `share-example` | tooling | the documented example stops publishing |

**smoke project, 1 file, 415 s.** `smoke.test.mjs`: **tooling**, but it guards a critical thing. `scripts/smoke` is the post-deploy check whose failure rolls a deploy back. If a check could never fail, a broken deploy would stay. The passing run (23 s) proves every check passes on correct code. The other cases (about 195) prove, one at a time, that each check can fail.

**browser tests, 35 files, 767 s.**

| Files | Class | Time | If lost |
| --- | --- | ---: | --- |
| `isolation`, `no-key-from-pages`, `images`, `restricted-pages`, `old-address`, `log-guard` | critical (viewer, keys) | | a page's script reaches out, publishes with the network's key, or a picture runs |
| `sign-in`, `google-sign-in`, `account`, `allow`, `stay-signed-in`, `access-account-react` | critical (sign-in, keys in the app) | | a real browser cannot sign in, or keys are made or revoked wrongly |
| critical subtotal | 12 files | 208 s | |
| `comments`, `app-comment-write-react`, `app-comments-react`, `chat-preview`, `save-comment`, `profiles`, `comment-library` | core (comments, chat view) | | comments or the chat view break for the founder |
| `app-react`, `folders-react`, `pins-react`, `bulk-react`, `screenshots`, `sdk`, `state`, `fetched-image` | core (app, pages) | | the Pages screen or a page feature breaks |
| core subtotal | 15 files | 413 s | |
| `no-sideways-scroll-react`, `sizing`, `profile-picture`, `look`, `charts`, `app-design`, `favicon-policy` | detail | 130 s | layout at some width, frame height, a picture beside a comment, how the look draws, the tab icon |
| `stack-port-taken` | tooling | 15 s | the test harness's port retry |

Where unsure: `sizing` also checks that host and frame do not resize each other in a loop; that is core, the rest is detail. `old-address` (viewer on its `workers.dev` address) may duplicate `view/test/origin.test.mjs`; I did not prove it. `log-guard` exists in both projects; the browser one checks the Wrangler bundle, the view one the runtime.

**Script suites (15 `scripts/*.test.sh`)**: tooling. They run only when their script changed, beside the other steps, so they add no wall time. They do take CPUs: on ci194, `deploy-guard.test.sh` ran beside the smoke cases ("running 581 cases, 4 at a time (4 CPUs)", then "583 passed, 0 failed", ci194 lines 1393–1394; the log does not say why the counts differ). One suite is **critical**, not tooling: `deploy-rollback.test.sh`, since a rollback that does not work is a deploy that cannot roll back. It stays.

**Not in CI:** `experiments/T-0004/` holds 18 test files (`find experiments -name '*.test.*'`): the language-matrix experiment's runs and its `matrix.test.sh`. No CI step runs them. They cost nothing and are out of this audit.

**Repetition through HTTP, MCP and the app.** Most of it is in the workers project, which costs 110 s of work in all and finishes in the smoke file's shadow. AGENTS.md requires both adapters to answer the same way. Cutting it saves almost nothing. No cut proposed.

## 3. The cut list (proposals)

Ordered by time saved per risk taken. "File time" is work; the browser step's wall time is about 0.36 of its file time today (277 s / 767 s).

| # | Proposal | Saves | Protection lost | Still covered by |
| ---: | --- | --- | --- | --- |
| C1 | **Smoke: keep 56 of 201 cases, plus 2 new ones.** The list is below the table. | `npm test` from 6:57 to about 2:30–3:00 (**about 4 to 4.5 min**). Estimate below the list. | Proof that about 145 checks can fail. Each is either an exact helper comparison that a kept case proves, or not a boundary check. | The passing run (every check runs against the real code); the kept helper cases; review of any change to `scripts/smoke`; the workers and view tests of the same rules. |
| C2 | **No sideways scroll: 3 combinations, not 6** (decided). Keep 390 wide dark Arcade, 820 wide light Normal, 1180 wide light Normal. | 32 s file time (64 s × 3/6; ~12 s wall) | the dark Arcade look at 820 and 1180, light Normal at 390 | the three kept combinations; the founder's own use |
| C3 | **Comments: anchor accuracy in one host shape.** Run "gives each revision its stated answer" and "finds a part again by its layers" in the proxy shape only. | 32 s file time; ~12 s wall by the 0.36 ratio. Up to 32 s if this file (148 s, the longest) sets when the step ends. | accuracy in the direct shape | the same algorithm runs in both shapes; every other comments test still runs in both |
| C4 | **Detail files out of the browser step.** Delete `profile-picture` and `favicon-policy`. Move `app-design`'s one check that the server-rendered home page and the "key shown once" page do not scroll sideways at 390 into `no-sideways-scroll-react`, then delete the rest of `app-design`. Fold `look` and `charts` into one file with one page in each scheme. `sizing` keeps only the no-loop test, in one shape. | about 55 s file time (~20 s wall) | how pictures, the look, chart blocks, the tab icon and the frame height draw in Chromium | `workers/api/test/profile-picture.test.ts`, `app-design.test.ts`; `view/test/look*.test.mjs` (frozen bytes, headers); smoke's passing run, which checks the favicon is served with its headers. C1 drops the favicon's failing cases, so a favicon check that could not fail would go unseen. That is a detail (the tab icon), and I accept the loss. |
| C5 | **Pins: 6 of 9 tests.** Drop "archived page leaves and returns", "puts the pin back when the write fails", "strip in a folder". Keep "scrolls sideways inside the strip … without the page scrolling sideways". | about 3.5 s, plus the two failing tests' passing times. Those are unknown: both failed at the 8 s wait on ci193. | those flows in a real browser | `workers/api/test/pins.test.ts` (archived, another account, refusals) |
| C6 | **Delete `stack-port-taken.test.mjs`.** It tests the harness. The T-0138 fix stays in `stack.mjs`. | 15 s file time | proof of the port retry | every other browser file starts a stack through the same code |
| C7 | Smaller trims, for a follow-up: the screenshot test of `google-sign-in` ("looks right, light and dark, at 390 and 1280"); the "fits a phone, light and dark" tests in `comments` and `pins` run in one scheme. | about 10 s | appearance | the founder's eye |

**C1, the cases kept.** Titles as in `smoke.test.mjs`; "API" and "viewer" say which table a case is in.

- *Deploy and rollback (6):* "passes against both Workers, runs every step, and prints no link or key"; "waits out two answers from the previous API and viewer"; "fails when the API never serves the deployed version"; "fails when the viewer never serves the new headers"; "reaches the viewer at https://speck.page, the API at its workers.dev URL, and sends the key to the API only"; "sends nothing anywhere when the deploy reports another API host".
- *One failing case per helper and per branch of `forbidden_headers` (10, plus 1 new):* `want`: API "a publish error". Exact `check`: API "a whoami that names another label". `forbidden_headers`, cookie branch: API "a cookie" and viewer "a cookie". General CORS branch: API "a /_api answer with a CORS header". `/s/` branch: viewer "a state answer that allows credentials". `header_is` and `view_headers`: viewer "no CSP". `json_headers_are`: API "a /_api answer with a looser policy". `app_headers_are`: API "an app script readable by other sites". The body comparison (`cmp`): viewer "changed bytes". **New:** an SDK-only header on a page's answer. The SDK-only branch of `forbidden_headers` has no failing case today.
- *Publish keys, checks with their own condition (17):* "publishing without a key"; "an e2e key that suspends an account"; "an e2e key that lists all pages"; "an e2e key that makes an account"; "a list that carries a link"; "a /_api route that takes a key"; "a pin that takes a key"; "a folder list that takes a key"; "a keyed lookup from a web page answered"; "a key that may ask for a public page"; "a route that carries people, and so a picture, to a key"; "an app key made without a session"; "a /_api/keys/revoke from another site that is accepted"; "a /_api/agents/revoke that revokes with no session"; "a /_api/keys that answers without a session"; OAuth "a value with colons that is let in"; OAuth "a token endpoint that issues".
- *Take-down (6, plus 1 new):* "a screenshot address that answers after a take-down"; "a taken-down page that still shows its state"; "a taken-down page that is still shown" (chat preview); "a page that is down that takes a comment"; "a /_api take-down from another site that is accepted"; "no take-down route". **New:** one cheap case for "take-down: view the link: 404 as an unknown link" (`scripts/smoke` lines 967–971). That check has no failing case today.
- *What the viewer serves (9):* "a weaker CSP"; "an unknown link answering 200"; "an unknown state link answering 200"; "a guest who may create a slot"; "an image of another type"; "a restricted page given a public link"; "changed SDK bytes"; "links on the old workers.dev viewer"; "a frame address that answers without a session".
- *Sign-in and sessions, one sign-in case per provider (8):* "a React shell that shows without a session"; "a /_api session that answers without a session"; "a /_api answer that sets a cookie"; "a note write from another site that is accepted"; "a restricted page whose address leaves no return cookie"; "a sign-in that sets a session"; GitHub "a sign-in with another callback"; "a Google sign-in with another callback".

Dropped: the other OAuth, favicon, app-icon, look, photo, picture-by-address, profile, comment-tool, folder and pin refusals, the hop and the per-route no-session refusals of screens. Each of these is either an exact helper comparison that a kept case proves, or not one of the three boundaries.

**C1, the estimate.** On ci193, the 53 kept cases that vitest timed took 476 s summed (the 3 others took under 0.3 s each). 14 of them took over 17 s, and the longest took 23 s. Today they took 1857 s. Add the workers and view projects (222 s), and `npm test` would have about 700 s of work. Today the step does about 2080 s of work in 416 s, about 5 jobs at once. At 4 to 5 jobs at once, the step takes about 140 to 175 s, plus Worker start-up: **about 2.5 to 3 minutes** (it was 6:57).

**Totals (estimate).** C1 saves about 4 to 4.5 minutes. C2 to C7 save about 150 s of browser file time, about 55 s of wall time: the browser step goes from 4:41 to about 3:50. A normal run goes from **12.5 minutes to about 7 to 7.5**; with C1's option (b) below, **about 6.5 to 7**. A slow runner (×1.53 on the tests) takes about 11 to 11.5 minutes, inside the 15-minute limit. The "under 7 minutes" target is met only with option (b), and then only just.

**What is not proposed.** No cut to `isolation`, `no-key-from-pages`, `images`, `restricted-pages`, the sign-in files, or any workers or view test of keys, take-down or the viewer. They are the boundaries' cover. `isolation` (37 s) is the main proof that Chromium enforces the viewer's headers on a page's script; it stays whole.

**C1 option (b): every case, without paying the whole script each time.** Today `scripts/smoke` stops at its first failure (`die` exits), so each case pays every step up to its check. Proposal:
- **The mode.** Add a mode in which `die` records the failure, prints it, and goes on; the script exits 1 at the end. Only the tests set the variable that turns it on. The script refuses the mode unless `SMOKE_LOCAL_URL` is set, so the deploy's run cannot use it. **Production behaviour does not change:** with the variable unset, `die` exits at once, as today.
- **The tests.** Group the failure cases into runs whose broken answers do not break each other's flow, and assert that every expected message is in the output. A case that breaks the flow runs alone (a publish error stops every step after it).
- **The time.** About 10 to 15 runs of about 20 s replace about 195. That is about 200 to 300 s of work instead of 476 s, so `npm test` takes about 2 minutes. Fewer processes also run at once, which lowers the risk of timeouts.
- **The cost.** One careful build task: change `die` and rewrite the case tables. The risk is that a broken step leaves a value empty and later checks fail in a cascade. Asserting each expected message catches a missing message, and a mode-off test proves the old exit-at-once behaviour.
- **The verdict.** On the corrected numbers, (b) beats "keep 56". It is about 0.5 to 1 minute faster, keeps every failing case, and runs fewer processes at once. It costs one larger task. **Question for the founder (§ Founder decisions).**

## 4. Fragile by construction

Beyond the font swap (T-0144) and the T-0147 and T-0149 fixes:

| Kind | Count (grep) | Example | Cheapest cure |
| --- | ---: | --- | --- |
| Fixed 30 s test timeout on concurrent smoke runs | about 200 cases | 54 timed out on ci194 | C1 (fewer concurrent runs); also start the script suites after `npm test`, or run them 1 at a time |
| A wall-clock bound in an assertion | 3 (`share-metadata` < 200 ms; `view/test/sdk` 2 × < 10 s) | ci194: "expected 207 to be less than 200" | delete the bound, or count work done instead of time |
| A fixed sleep to prove that nothing happened | 10 (`view.test` 4 × 300–400 ms, `log-guard` 400 and 1000 ms, `old-address` 1500, browser `sdk` 2000, `folders-react` 400, `isolation` 1500) | a slow machine logs after the wait: a false pass, not a failure | after the action, make one more request that must log, and wait for its line |
| Short fixed waits in browser tests | 65 (`setDefaultTimeout(8_000)` 28, `timeout: 8_000` 37) | ci193: `pins-react` "locator.waitFor: Timeout 8000ms exceeded" | one shared constant in `stack.mjs`, 20 s; a passing test pays nothing for it |
| Pixel positions | 59 lines in 18 files; most are "fits" or "no sideways" (≤ / ≥) | ci193: `stay-signed-in` nav place, "expected … to deeply equal { x: 8, y: 50, width: 374 … }" | compare with 2 px of slack, after `document.fonts.ready`; or drop the test if it is detail |

## 5. A rule for new tests (proposal for AGENTS.md and contracts)

1. **Critical behaviour gets the tests it needs, at any level.** Critical means the three boundaries, sign-in and sessions, data loss, rollback, and the charge cap.
2. **A core feature gets one browser test of its main path,** at one width, one colour scheme and one host shape, unless they really differ. Its rules are tested in the workers project. Tricky logic gets a unit test.
3. **Appearance, wording, extra widths and edge cases no real client sends get no automated test.** A new smoke check gets a failing case only if it guards a boundary or its condition is not an exact helper comparison.
4. **Budget.** CI on a normal runner stays **under 7 minutes**. A contract that adds more than **15 s** of browser or smoke file time says why in its Scope, and the reviewer reads the added time from the CI log.

The AGENTS.md lines this amends, with proposed replacements (the executive edits AGENTS.md):

| Line now | Proposed |
| --- | --- |
| "- Test the product end to end (AP-017, FDN-034): a product change is proven against the real system (the post-deploy smoke on speck.page, and browser tests of what a person sees and does). Write unit tests only where the logic is genuinely tricky. Engineering-team tooling (scripts, CI helpers) gets light tests on its main path. No trivial or coverage-only tests." | "- Test what matters, end to end only where it is critical (AP-017, FDN-034, R-0023). Critical behaviour (publish keys, take-down, what the viewer serves, sign-in and sessions, data loss, rollback, the Browser Run cap) gets the tests it needs. A core feature gets one browser test of its main path, at one width, one scheme and one host shape, and its rules are tested in the workers project. Appearance, wording, extra widths and edge cases no real client sends get no automated test. Unit tests only where the logic is genuinely tricky. Tooling gets light tests on its main path. No trivial or coverage-only tests. CI on a normal runner stays under 7 minutes; a contract that adds more than 15 s of browser or smoke time says why." |
| "\| What the React app shows and does \| `workers/view/browser-test/*react*.test.mjs` \| `npm run test:browser` \|" | "\| The main path of a React screen (one test; more only for critical behaviour) \| `workers/view/browser-test/*react*.test.mjs` \| `npm run test:browser` \|" |
| "\| A step in `scripts/smoke` \| one passing and one failing case in `workers/api/smoke-test/smoke.test.mjs` \| `npx vitest run --project smoke` \|" | "\| A step in `scripts/smoke` \| its line in the passing case; a failing case only if it guards a boundary or its condition is not an exact helper comparison, in `workers/api/smoke-test/smoke.test.mjs` \| `npx vitest run --project smoke` \|" |
| "To add a capability: … add the HTTP route and the MCP tool, add a step to `scripts/smoke`, and document it …" | "To add a capability: … add the HTTP route and the MCP tool, add a step to `scripts/smoke` if the capability touches a boundary or is one the founder uses end to end, and document it …" |

## 6. Decisions for the founder

1. **Target CI time.** (a) under 7 minutes on a normal runner; (b) under 10; (c) no target. **Recommend (a).** It needs C1 to C4.
2. **Smoke tests (C1).** (a) keep about 25 cases now; (b) restructure `scripts/smoke` to go on after a failure and keep all cases in about 10 runs; (c) keep all 201. **Recommend (a)**; (b) only if a smoke check is ever found that could not fail. *(Revision 1's wording, which the founder answered. Revision 2 corrects (a) to 56 cases and re-weighs (b): see C1 and the question under Founder decisions.)*
3. **Size and theme matrices (C2, C7).** (a) one width and one scheme per check, plus a phone width where the screen changes on a phone; (b) two combinations; (c) keep all. **Recommend (a) for new tests, (b) for `no-sideways-scroll-react` now.**
4. **Detail browser files (C4).** (a) delete or fold as listed; (b) keep. **Recommend (a).** You see appearance on every real use.
5. **Tests of the test harness (C6).** (a) delete `stack-port-taken`, and add no new harness tests; (b) keep. **Recommend (a)**, in line with "tests of tests don't block".
6. **The rule in §5.** (a) the executive adds it to AGENTS.md and the contract template as written; (b) adjust it first. **Recommend (a).**
7. **A test that fails twice for machine speed.** (a) cure it at once with §4's cheapest cure, or delete it if it is not the only cover of a boundary; (b) re-run and move on. **Recommend (a).**

Proposed follow-up build tasks, after the decisions: B1 = C1 plus the script-suite ordering; B2 = C2 to C7; B3 = §4's cures for wall-clock bounds and fixed sleeps. Each reports the CI times it reached.

## Founder decisions, 2026-12-16

The founder: "All as proposed, but keep a tablet size for sideways scroll". So:

1. **Target CI time:** under 7 minutes on a normal runner (a).
2. **Smoke tests:** keep about 25 cases now (a). **Question for the founder (review round 1):** a review found that revision 1's keep list contradicted itself. Honoured as written, it keeps 56 cases (C1 now lists them by title), not 25, and saves about 4 to 4.5 minutes, not 5.5. On these numbers, option (b) beats it: every failing case is kept, `npm test` takes about 2 minutes, and production behaviour does not change. It costs one larger build task. Do you keep (a), now meaning 56 cases, or take (b)? My recommendation is now **(b)**. Until you answer, (a) stands as decided.
3. **Size and theme matrices:** for new tests, one width and one scheme per check, plus a phone width where the screen changes on a phone (a). **Changed for `no-sideways-scroll-react` now:** three combinations, not two: 390 wide dark Arcade, **820 wide light Normal**, 1180 wide light Normal. The tablet width takes light Normal because that is the look a person gets by default. This drops 3 of 6 combinations: it saves about **32 s** of file time (64 s × 3/6, about 12 s of wall time), not the 43 s that C2 proposed. The tablet width stays covered.
4. **Detail browser files:** deleted or folded as C4 lists (a).
5. **Tests of the test harness:** delete `stack-port-taken` and add no new harness tests (a).
6. **The rule in §5:** the executive adds it to AGENTS.md and the contract template as written (a).
7. **A test that fails twice for machine speed:** cure it at once with §4's cheapest cure, or delete it if it is not the only cover of a boundary (a).

**Totals after these decisions (estimate, revised in review round 1; see §3):** with (a) as 56 cases, a normal run takes **about 7 to 7.5 minutes**; with (b), **about 6.5 to 7**. Decision 1's target of under 7 minutes is met only with (b), and only just. If you keep (a), the target needs more browser cuts or a looser target. A slow run takes about 11 to 11.5 minutes.
