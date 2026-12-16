---
task: T-0154
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 090a5af56df332480be299157bdf4c077739959d
verdict: pass-with-notes
---

# T-0154 verification

One review round, risk `standard`.

- **The review** was done on 4e292cf (branch `t-0154`).
- **The final record is 090a5af** (branch `t-0154-final`). It is one commit on origin/main cf99bcb.
  - `git diff origin/main...HEAD --stat` lists only `workers/view/browser-test/`, `workers/view/test/look-0.2.0.test.mjs` (one comment line), `workers/api/README.md`, `workers/view/README.md` and the task's files. No product file changed.
  - I compared the patch of 4e292cf with the patch of 090a5af. They differ only in the review's suggestions:
    - one echo test restored in `sizing.test.mjs`;
    - the stale `charts.test.mjs` comment in `look-0.2.0.test.mjs`, which now points at `look.test.mjs`;
    - two notes in `result.md`.
  - `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/sizing.test.mjs` on 090a5af: 2 passed, in 3.9 s.

I changed no tracked file; the only change in the worktree is this file. Scratch files are under `/tmp/spectral-plane/T-0154-review/`.

## Criteria

1. **Each cut is made, and the coverage table is in `result.md`: pass.** I checked each "still covered by" claim by reading the test that remains:
   - **C2.** The full run shows 3 combinations × 7 tests: 390 dark Arcade, 820 light Normal, 1180 light Normal. The tablet size stays.
   - **C3.** From the run's JSON results, the proxy shape runs 20 comments tests and the direct shape 18. The direct shape lacks exactly "finds a part again by its layers" and "gives each revision its stated answer". Every other direct-shape test ran and passed. The diff adds no `.skip`, `.only`, `skipIf` or `todo`. The worker's earlier guard mistake, which swallowed a test, is fixed.
   - **C4, `app-design`.** The two server-rendered sideways checks now run in `no-sideways-scroll-react`, under "the server-rendered pages at 390 wide" (home page, key shown once), with the original assertions. Both passed.
   - **C4, `look` and `charts`.** `charts` is folded into `look`. Every chart and look test title is kept, with one page in each scheme.
   - **C4, `profile-picture`.** Deleted. The server side is in `workers/api/test/profile-picture.test.ts`, and the Account screen in `access-account-react.test.mjs`. Not a boundary.
   - **C5, `pins-react`.** The phone test now makes its own "Work" folder and passes.
   - **C6.** `stack-port-taken` is deleted. It tested tooling only.
   - **C7.** The `google-sign-in` screenshot test is removed. The sign-in tests in `google-sign-in`, `sign-in`, `stay-signed-in`, `allow` and `account` all remain and pass. The phone tests now run in one scheme.
   - **No only-cover of a boundary was cut.** That covers publish keys, take-down, what the public viewer serves, and sign-in and sessions.
2. **The full browser run passes: pass.** I ran `npm run test:browser` on 4e292cf: 31 files, 344 tests (341 passed, 3 skipped).
   - Wall time: 195 s by vitest, 3:16 by `time`. Load average when the run ended: 3.9 / 9.0 / 8.1.
   - The 3 skipped tests are the comments screenshot suites, which need an environment variable. No test timed out.
   - The final head adds one sizing test, and I ran that file alone (above).
3. **Checks: pass.** `npm run check`, `npm run lint:react` and `scripts/work-check lint` pass. I ran the first two on 4e292cf; the final head changes only test and doc lines.
4. **No product file changed: pass.**

## The two judgment calls

1. **`favicon-policy.test.mjs` may stay deleted.** Nothing it asserted was the only cover of the viewer boundary.
   - The exact `img-src` string is asserted in `workers/view/test/security-headers.test.mjs`, `test/view.test.mjs` and `test/origin.test.mjs`, and on production in `scripts/smoke` (lines 115 and 1121).
   - The served icons, and the 404s of paths that look like them, are covered by `test/preview.test.mjs` "the planet favicon".
   - Chromium enforcing `img-src` under the real headers is covered by `browser-test/images.test.mjs`: "cannot load a picture from another site…", and "cannot read the bytes of /i/ through a canvas, or fetch them". Isolation is covered by `isolation.test.mjs`.
   - What was lost is Chromium's standard CSP path matching against a string we already pin exactly. That is browser behaviour, not our code.
2. **`sizing.test.mjs` needed one echo case back, and the final head has it.**
   - The view ignores `containerDimensions`. A resize loop needs a host that sets its window to the reported height and sends that height back. The kept no-loop test never does that, so on 4e292cf the loop guard was not really tested.
   - 090a5af restores "keeps the frame at 640 and settles when the host echoes the reported height back as height, with 1 open thread(s)" in the proxy shape, unchanged from origin/main. It passes.

## Blocking findings

None.

## Suggestions (not blocking)

All four suggestions from the review of 4e292cf are taken in 090a5af:
1. The echo case is restored.
2. The `look-0.2.0.test.mjs` comment is fixed.
3. `result.md` now records the lost browser check that the chat view refuses picture addresses that are not a small PNG or JPEG.
4. `result.md` now treats the time saved as rough, because the runs were under different loads.

Nothing further.
