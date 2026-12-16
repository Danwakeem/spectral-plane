# T-0154 result: browser test cuts from the audit

Tests and docs only. No product file changed. Every "still covered by" below was checked against the files as they are on this branch (based on origin/main after T-0145, T-0147, T-0148, T-0151).

## What was cut, what it protected, what still covers it

| Cut | Protected | Still covered by (verified) |
| --- | --- | --- |
| C2 `no-sideways-scroll-react`: 6 combinations to 3 (390 dark Arcade, 820 light Normal, 1180 light Normal) | no sideways scroll of every app screen at three widths, two looks | the three kept combinations walk the same screens; tablet 820 and laptop 1180 stay |
| C3 `comments`: "gives each revision its stated answer" and "finds a part again by its layers" in the proxy shape only | anchor accuracy in the direct (srcdoc) shape | same algorithm in both shapes; every other comments test still runs in both |
| C4 `profile-picture.test.mjs` (6 tests x 2 shapes) deleted | the picture beside a comment in the chat view: `data:` address, own origin blocked, `data:` blocked (initials fallback), refusal of non-PNG/JPEG | `workers/api/test/profile-picture.test.ts` (what the server puts in `people`, none for agents) and `access-account-react.test.mjs` (the picture loaded under the policy on the Account screen). The chat-view drawing and its fallback are no longer tested in a browser: accepted by the founder as detail. Lost on purpose: the browser check that the chat view refuses to draw a picture address that is not a small PNG or JPEG in base64; the server only builds PNG/JPEG data addresses, which the workerd test covers |
| C4 `favicon-policy.test.mjs` (3 tests) deleted | the page policy's `img-src` names exactly the two icon addresses; Chromium loads them; Chromium refuses 15 other paths and another site's picture | the exact `img-src` string: `view/test/security-headers.test.mjs`, `view/test/view.test.mjs`, `view/test/origin.test.mjs`, and `scripts/smoke` line 115 on production; the served icons and the 404s of look-alike paths: `view/test/preview.test.mjs` "the planet favicon"; Chromium enforcing `img-src` against another site's picture: `browser-test/images.test.mjs` "cannot load a picture from another site"; page isolation: `isolation.test.mjs`. Lost: Chromium's own path matching of those two exact addresses, which follows from the exact string. **Judged not the only cover of the viewer boundary** (string tested in four places, enforcement in two browser files); see "To check" below |
| C4 `app-design.test.mjs` deleted (3 tests) | home page and key-shown page do not scroll sideways at 390; every button on the home page at least 40 px; the React Pages screen keeps a 200-character title in its card | sideways checks MOVED into `no-sideways-scroll-react` (new describe "the server-rendered pages at 390 wide": home page, key shown once). The React Pages 390 check: `no-sideways-scroll-react` Pages screen has a long title and fails on any element past the screen or sticking out of its box (stronger than "inside its card"). Lost: the 40 px button height on the home page (detail) |
| C4 `charts.test.mjs` folded into `look.test.mjs` | chart blocks in Chromium | one file, one stack, one browser. "Looks right" was 3 pages x 2 schemes x 2 sizes: now article light 1280 and form dark 360. Chart blocks were 2 schemes x 2 sizes: now light 1280 and dark 360. Every other look and chart test kept (own rules win, light/dark pin, 44 px controls and focus ring, reduced motion, wide table, served address, stress, share block, 0.1.0 and no-stylesheet pages) |
| C4 `sizing` keeps the no-loop test and, after review, ONE echo case (host echoes the height back, 1 open thread), proxy shape; before review it kept only "sends a bounded number of notifications ... does not set up a loop", proxy shape | height reporting after resolve, content-not-window height, 640 frame for 5 host states, host echoing the height back as `height` and `maxHeight` with 0 and 1 threads | the kept test (load, one change, host's small room, reload: bounded counts, frame stays 640). Lost: the four echo cases, which also tested the loop. The kept no-loop test never feeds the height back, so the review restored one echo case (`echo = height`, 1 thread); the `maxHeight` echo and the 0-thread cases stay cut |
| C5 `pins-react`: "archived page leaves and returns", "puts the pin back when the write fails", "strip in a folder" deleted | those flows in a browser | `workers/api/test/pins.test.ts` "keeps the pin of an archived page, flagged ... shows it again when put back", the refusals test; the phone test still goes into a folder, checks the path above the strip and T-0145's "strip at the same height inside a folder and at the top level" (390 wide). T-0145's check on a wide screen, the strip never in a search or on Archived, and the roll-back of a failed pin are no longer tested in a browser. The phone test made its own "Work" folder (it used the one the cut test made). Kept: the sideways scroll inside the strip test |
| C6 `stack-port-taken.test.mjs` deleted | retry on a taken port (T-0138) | the code in `stack.mjs` is unchanged and every browser file starts a stack through it |
| C7 `google-sign-in` screenshot test deleted | the "Is this your account?" page at 390 and 1280, light and dark: button 40 px, no sideways scroll | the question page is still opened and answered in three other tests of the file (Yes, No, left unanswered); sign-in and sessions are covered by those, `sign-in`, `stay-signed-in`, `allow`, `account` and the workers project. Not the only cover of sign-in |
| C7 `comments` and `pins` phone tests in one scheme | dark appearance on a phone | comments: light only (the other direct/proxy shapes still run it); pins: the dark switch and its screenshot were removed |

Titles that could not be found: none. All named tests exist.

## To check (one judgment call)

`favicon-policy` is the closest to a boundary (what the public viewer serves). I deleted it because the header string is asserted exactly in `security-headers`, `view` and `origin` tests and in `scripts/smoke`, and Chromium's refusal of another site's picture stays in `images.test.mjs`. If the reviewer reads "Chromium refuses `/favicon.ico/` and other look-alike paths" as a boundary check, restore `workers/view/browser-test/favicon-policy.test.mjs` from `git show origin/main:...` (101 lines, 15 s).

## Measurements (`npm run test:browser`, this machine, shared)

| | Files | Tests | Wall time | Load average at start (1/5/15 min) |
| --- | ---: | ---: | ---: | --- |
| Before | 36 | 415 (409 passed, 3 failed, 3 skipped) | 297 s (4:57) | 9.22 / 4.45 / 2.74; about 13 / 9 during the run |
| After | 31 | 344 (341 passed, 3 skipped) | 258 s (4:18) | 7.06 / 6.57 / 5.34 |

The 3 failures before were `bulk-react.test.mjs` timing out at 8 s under load; re-run alone it passed (6 of 6), so it is load, not these cuts. Skipped tests are the three screenshot suites that need `T0105_SHOTS`, `T0097_SHOTS` or `T0098_SHOTS`. The after run was clean. The conditions differed (load was lower for the before run's start but higher during it), so the saving of 39 s is only a rough figure. The reviewer's run: 344 tests, 195 s, at lower load (so about 100 s under the before run, but not like for like); the saving is rough; the audit estimated about 55 s.

The first after run failed for a mistake of mine (a guard that swallowed the next test, leaving the "direct shape" describe empty); fixed and run again in full.

## Checks

`npm run check`, `npm run lint:react` and `scripts/work-check lint` pass. `git diff --stat` shows only `workers/view/browser-test/`, `workers/view/README.md`, `workers/api/README.md` and this task's files.

## Docs that named a deleted file

Updated: `workers/view/README.md` (the favicon note and the test table: `charts` folded into `look`), `workers/api/README.md` (profile picture tests, pins tests). `package.json`, `vitest.browser.config.ts` (a glob) and `workers/api/DESIGN.md` (it names the workerd `app-design.test.ts`, which stays) needed nothing. Older task records under `work/tasks/` that name the deleted files are history and were left as they are.

## AGENTS.md

It names no deleted file: its code map points at `workers/view/browser-test/` and `browser-test/*react*.test.mjs` only. No change proposed.

## Not done

Nothing in scope was skipped. Not touched, as asked: `visitors-react.test.mjs` (T-0153), `browse-react.test.mjs` (T-0152).
