---
id: R-0023
task: T-0150
title: What each test protects, what it costs, and what to cut
author: architect
date: 2026-12-16
revision: 1
status: research (proposals and seven decisions for the founder)
aps: [AP-017]
---

# R-0023 What each test protects, what it costs, and what to cut

The founder, 2026-12-16: tests cost time on every change, and end-to-end or integration tests should exist only for what is absolutely critical. This audit measures where CI time goes, classes every test file, and proposes a cut list. It removes no test. Every recommendation below is a **proposal**.

**In short.** One normal CI run takes **12.5 minutes**. **6.9 minutes** of it is one file, `smoke.test.mjs`, the tests of the post-deploy smoke script (tooling, not product). The browser tests take **4.7 minutes**, and 17% of their time goes to appearance tests. The proposed cuts bring a normal run to **about 6 minutes**, and no security boundary loses its cover.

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
| script suites (`scripts/*.test.sh`) | 15 | run only when their script changed | not run on 193 | `deploy-guard` 583 cases, 4 at a time, beside `npm test` |

**The smoke file is the whole `npm test` step.** Its wall time (415 s) equals the step (416 s, vitest "Duration 416.15s"). The workers and view projects finish in its shadow.

The 15 most expensive files (ci193, file time):

| # | File | Tests | Time | What its time goes to |
| ---: | --- | ---: | ---: | --- |
| 1 | `api/smoke-test/smoke.test.mjs` | 201 | 415 s | about 200 runs of `scripts/smoke`; median 9.6 s (of the 197 timed), 30 runs over 17 s (the run stops at the broken check, and app checks come late) |
| 2 | `browser-test/comments.test.mjs` | 45 | 148 s | the whole file in 2 host shapes; 4 anchor-accuracy tests take 80 s (27 + 26 + 13 + 13) |
| 3 | `browser-test/no-sideways-scroll-react.test.mjs` | 42 | 64 s | 7 screens × 3 widths × 2 looks |
| 4 | `browser-test/pins-react.test.mjs` | 9 | 45 s | 3 tests of 8 to 9 s (phone, archived, failed write) |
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

**Script suites (15 `scripts/*.test.sh`)**: tooling. They run only when their script changed, beside the other steps, so they add no wall time. They do take CPUs: on ci194, `deploy-guard.test.sh` ran 581 cases 4 at a time on a 4-CPU runner while the smoke cases ran.

**Repetition through HTTP, MCP and the app.** Most of it is in the workers project, which costs 110 s of work in all and finishes in the smoke file's shadow. AGENTS.md requires both adapters to answer the same way. Cutting it saves almost nothing. No cut proposed.

## 3. The cut list (proposals)

Ordered by time saved per risk taken. "File time" is work; the browser step's wall time is about 0.36 of its file time today (277 s / 767 s).

| # | Proposal | Saves | Protection lost | Still covered by |
| ---: | --- | --- | --- | --- |
| C1 | **Smoke: keep about 25 of 201 cases.** Keep the passing run; the 2 "when deployed" cases (the key goes to the API only); the 3 version-wait cases (rollback trigger); one failure case per helper (`want`, `check`, `header_is`, `json_headers_are`, `view_headers`, `app_headers_are`); and every case on a publish key, take-down, the viewer's CSP, bytes or unknown-link answer, and the no-session `/_api` refusal. Drop the rest (OAuth details, favicon, look, photo variants, each app route's own refusal). | `npm test` from 6:57 to about 1:30 wall (**about 5.5 min**). Estimate: the workers and view projects need 222 s of work on 4 CPUs, about 1 min, plus start-up. | Proof that about 170 individual checks can fail. A check with a filter that is too loose would pass unseen. | The passing run (every check runs against the real code); the helper cases (143 `want`, 69 `check` and 44 `header_is` calls share one failure path each); review of any change to `scripts/smoke`; and the workers/view tests of the same rules. |
| C2 | **No sideways scroll: 2 combinations, not 6.** Keep 390 wide dark Arcade and 1180 wide light Normal; drop 820 and the two mirror looks. | 43 s file time (~15 s wall) | the tablet width | the two kept widths; the founder's own use |
| C3 | **Comments: anchor accuracy in one host shape.** Run "gives each revision its stated answer" and "finds a part again by its layers" in the proxy shape only. | 32 s, on the step's longest file (148 s to about 116 s), so close to 32 s wall | accuracy in the direct shape | the same algorithm runs in both shapes; every other comments test still runs in both |
| C4 | **Detail files out of the browser step.** Delete `profile-picture`, `app-design`, `favicon-policy`; fold `look` and `charts` into one file with one page in each scheme; `sizing` keeps only the no-loop test, in one shape. | about 57 s file time (~20 s wall) | how pictures, the look, chart blocks and the frame height draw in Chromium | `workers/api/test/profile-picture.test.ts`, `app-design.test.ts`; `view/test/look*.test.mjs` (frozen bytes, headers); smoke's favicon and page-policy checks; the founder's eye |
| C5 | **Pins: 5 of 9 tests.** Drop "archived page leaves and returns", "puts the pin back when the write fails", "strip in a folder", "strip scrolls sideways". | 24 s file time (~9 s wall) | those flows in a real browser | `workers/api/test/pins.test.ts` (archived, another account, refusals) |
| C6 | **Delete `stack-port-taken.test.mjs`.** It tests the harness. The T-0138 fix stays in `stack.mjs`. | 15 s file time | proof of the port retry | every other browser file starts a stack through the same code |
| C7 | Smaller trims, for a follow-up: the screenshot test of `google-sign-in` ("looks right, light and dark, at 390 and 1280"); the "fits a phone, light and dark" tests in `comments` and `pins` run in one scheme. | about 10 s | appearance | the founder's eye |

**Totals (estimate).** C1 saves about 5.5 minutes. C2 to C7 save about 180 s of browser file time, about 1 minute of wall time: the browser step goes from 4:41 to about 3:40. A normal run goes from **12.5 to about 6 minutes**; a slow run from about 19 to about 9, inside the 15-minute limit.

**What is not proposed.** No cut to `isolation`, `no-key-from-pages`, `images`, `restricted-pages`, the sign-in files, or any workers or view test of keys, take-down or the viewer. They are the boundaries' cover. `isolation` (37 s) is the main proof that Chromium enforces the viewer's headers on a page's script; it stays whole.

**A fuller fix for C1, if the founder wants every check's failure proven (decision 2).** Today `scripts/smoke` stops at its first failure (`die` exits). A mode that records a failure and goes on, used only by the tests, would let one run carry many independent broken answers and assert each named failure. About 10 runs would replace about 195. It changes the deploy gate itself, so it costs a careful task. I do not recommend it now.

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

1. A browser, view or smoke test is added only for a critical behaviour: the three boundaries, sign-in and sessions, data loss, rollback, or the charge cap. Then one test per rule, at one width and one colour scheme, in one host shape, unless the shapes really differ.
2. Tricky logic gets a unit test in the workers project; a feature's main path gets one end-to-end test; appearance, wording, layout at more widths, and edge cases no real client sends get no automated test. A smoke check gets a failure case only when it uses a new helper.
3. Budget: CI on a normal runner stays **under 7 minutes**. A contract that adds more than **15 s** of browser or smoke file time says why in its Scope, and the reviewer reads the added time from the CI log.

## 6. Decisions for the founder

1. **Target CI time.** (a) under 7 minutes on a normal runner; (b) under 10; (c) no target. **Recommend (a).** It needs C1 to C4.
2. **Smoke tests (C1).** (a) keep about 25 cases now; (b) restructure `scripts/smoke` to go on after a failure and keep all cases in about 10 runs; (c) keep all 201. **Recommend (a)**; (b) only if a smoke check is ever found that could not fail.
3. **Size and theme matrices (C2, C7).** (a) one width and one scheme per check, plus a phone width where the screen changes on a phone; (b) two combinations; (c) keep all. **Recommend (a) for new tests, (b) for `no-sideways-scroll-react` now.**
4. **Detail browser files (C4).** (a) delete or fold as listed; (b) keep. **Recommend (a).** You see appearance on every real use.
5. **Tests of the test harness (C6).** (a) delete `stack-port-taken`, and add no new harness tests; (b) keep. **Recommend (a)**, in line with "tests of tests don't block".
6. **The rule in §5.** (a) the executive adds it to AGENTS.md and the contract template as written; (b) adjust it first. **Recommend (a).**
7. **A test that fails twice for machine speed.** (a) cure it at once with §4's cheapest cure, or delete it if it is not the only cover of a boundary; (b) re-run and move on. **Recommend (a).**

Proposed follow-up build tasks, after the decisions: B1 = C1 plus the script-suite ordering; B2 = C2 to C7; B3 = §4's cures for wall-clock bounds and fixed sleeps. Each reports the CI times it reached.

## Founder decisions, 2026-12-16

The founder: "All as proposed, but keep a tablet size for sideways scroll". So:

1. **Target CI time:** under 7 minutes on a normal runner (a).
2. **Smoke tests:** keep about 25 cases now, as C1 lists (a).
3. **Size and theme matrices:** for new tests, one width and one scheme per check, plus a phone width where the screen changes on a phone (a). **Changed for `no-sideways-scroll-react` now:** three combinations, not two: 390 wide dark Arcade, **820 wide light Normal**, 1180 wide light Normal. The tablet width takes light Normal because that is the look a person gets by default. This drops 3 of 6 combinations: it saves about **32 s** of file time (64 s × 3/6, about 12 s of wall time), not the 43 s that C2 proposed. The tablet width stays covered.
4. **Detail browser files:** deleted or folded as C4 lists (a).
5. **Tests of the test harness:** delete `stack-port-taken` and add no new harness tests (a).
6. **The rule in §5:** the executive adds it to AGENTS.md and the contract template as written (a).
7. **A test that fails twice for machine speed:** cure it at once with §4's cheapest cure, or delete it if it is not the only cover of a boundary (a).

**Totals after this change (estimate):** C2 to C7 now save about 170 s of browser file time instead of about 180 s. That is still about 1 minute of wall time, so the browser step goes to about 3:45. A normal run still takes **about 6 minutes**, and a slow one about 9.
