# T-0173 result

**Outcome: no cause found. Nothing in the test or the product was changed.**

## What the failed run shows

- The run is `work-check` 50048220060 on main, merge commit `0ef7c11` (T-0161, pull request #214), 2026-12-17 12:02 UTC; job `browser-tests` 154287631528. The logs were still readable through `gh api`.
- The failure: `app-comment-write-react.test.mjs > on a phone`, `locator.click: Timeout 8000ms exceeded`, call log `waiting for getByRole('button', { name: 'Whole page' })`, at the line after the `Comment` click that follows the reply (`:564`).
- The log says only "waiting for"; it never says "resolved to ... not visible". So no element with the role button and the name "Whole page" was in the accessibility tree for the full 8 s. The `Comment` click before it did succeed (Playwright would have reported a blocked or disabled button).
- The phone case took 12.4 s in that run: about 4.4 s to reach the step plus the 8 s wait. The same case took 7.1 s in a passing run (13:29 UTC, run 50063952731), so the runner was not slow before the step.
- The other failed `work-check` run on 2026-12-17 (50063952731, T-0165) is a different test (`no-sideways-scroll-react`, the key shown once). It is not this issue.
- `comment-view.ts`, the test file and `page-comments-lib.js` are unchanged between `0ef7c11` and this branch, so the code read below is the code that failed.

## What was read and ruled out

The hint with the "Whole page" button is drawn only while `view.mode === "picking"`, in the "Your page" section, which is hidden on a phone unless `view.tab === "page"`. After the `Comment` click, `startPick` sets `mode: "picking"` and `tab: "page"` in one emit. Paths that would end `picking` or hide the hint, and why none is shown to apply:

- `setPage` with a changed html (`stale`, then `end()`): the page html does not change with a reply.
- `setPage(null)`: this happens only when `getPreview` answers non-OK. That is a real, unguarded path (a transient 5xx on `/_api/pages/<id>/preview` during the post-reply reload would remove the whole commenting view, hint included). No evidence that it happened in the failed run; the log carries no server output.
- `speckPick: "cancel"` from the frame, Escape, or `cancel()`: none is sent by the test at that step.
- `choose()` run late by `settle()` after the reply (it sets `tab: "page"` only; it does not touch `mode`).
- Radix `aria-hidden` left by a closed Sheet: no Sheet is open at that step.
- `getByText("I will.")` matching early: a textarea's typed value is not text content.

## Reproduction attempts (this session; Chromium here is older than CI's, so CI is the real browser check)

- Whole file `npx vitest run --config vitest.browser.config.ts app-comment-write-react`: the phone case failed 5 of 5 times here, each at a different step (sign-in link, the frame's `h1`, `#risks h2`), with the page frame taking about 3 s to load. That is this sandbox's slow dev servers, not the CI failure. It shows that this environment cannot give the 20-run check.
- A copy of the file with only the first test plus the phone case (6 tests): 14 of 14 passed with a diagnostic dump armed at the "Whole page" click. It never fired.
- The same with Chromium CPU throttled 8x: 4 of 4 passed. Throttled 4x: 1 of 4 failed, but at `see(getByText("I will."))` (the reply text never appeared within 8 s), not at "Whole page"; the next 8 runs at 4x all passed. A guess is that the test types right after clicking `Reply` without waiting for the textarea to have focus (the sheet case in the same test does wait with `focused(...)`), but this was not shown: the diagnostic output of that guess was not captured on a failing run, and it is a different step from the CI failure. It is not claimed as the cause.
- The temporary diagnostic copy of the test was deleted; `git status` is clean apart from this task's files.

## What to capture next time (so the next occurrence can be diagnosed)

1. On failure of this step, dump in the test (catch around the click, rethrow): whether `[data-hint]` exists, `aria-selected` of both tabs, `[data-frame-paused]`, the number of iframes, and `document.body.innerText`. That separates "picking never started" from "picking ended" from "hint hidden".
2. Keep Playwright's trace on first retry for `browser-tests` (`trace` on failure), and print the dev server's log for the failed file. A 5xx on `/_api/pages/<id>/preview` (the `setPage(null)` path) would show there.
3. If it recurs at this step with no 5xx, the next thing to test is the click-before-render window: a `Comment` click handled before the post-reply re-render (the button is enabled in the interval after `replied` and before the reload ends).

## Acceptance criteria

1. Met in the "none found" form: the cause is not shown; what was ruled out is above.
2. Not applicable (nothing changed).
3. `scripts/work-check lint`: passes ("work-check: 169 task(s) ok").

## Proposals

- Optional, not a decision: make `setPage` ignore a failed preview read (keep the last good page) rather than dropping to null, because a transient preview error currently collapses the picking state. Not done: no evidence it caused this failure.

## Executive addendum (close-out)

No test or product code changed. The worker also reported, outside this file, one failure in 12 runs at 4x CPU throttle at a different step (`getByText("I will.")`); it was not diagnosed and is not a finding. A second, different browser test failed once the same day on main (`no-sideways-scroll-react`, "the key shown once", run 50063952731); it is not investigated here. If either recurs, capture the items listed above before changing anything.
