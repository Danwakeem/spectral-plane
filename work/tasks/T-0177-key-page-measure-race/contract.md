---
id: T-0177
title: The key-page sideways-scroll test measures after the page has loaded
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
`workers/view/browser-test/no-sideways-scroll-react.test.mjs`, "the key shown once is in a block that fits, with no sideways scroll", failed once on main on 2026-12-17 (run 50063952731: `expected true to be false` at the `sideways()` check, 429 ms into the test) and has passed since. The executive's reading of the code gives a likely cause, to be shown or refuted:

The test clicks "Make a key" (a form post that navigates), waits for a `pre` to exist, and measures at once. The page's styles come from one linked stylesheet, `/app.css` (`workers/api/src/app.ts`, the page shell). Playwright's click does not wait for the new document's load event, and a `pre` can be in the document before `/app.css` has arrived; measuring then forces layout with no styles, where a `pre` does not wrap and the long `claude mcp add …` line is wider than 390. With the stylesheet in the browser's cache this window is almost never hit.

## Scope
- Show the mechanism or refute it: in a scratch probe (not committed), hold back the response for `/app.css` on the key page with `page.route` and confirm that the measure returns true while it is held and false after it arrives. (A probe may use timers; product code may not.)
- If shown: make the test wait for the event that says the page has loaded (`page.waitForLoadState("load")`, or waiting for the navigation the click starts) before measuring. No timeout raised, no retry, no sleep. Look for the same click-then-measure pattern in the other cases of this file and fix those the same way; list what you checked.
- Also answer in result.md: can a real person see the unstyled, sideways-scrolling state? (Expected: no, the browser does not paint before a stylesheet in the head has loaded; say how you checked.) If a person can, stop and report instead of changing the test.
- If refuted: change nothing, write what you found.
- Out: product changes, other test files.

## Acceptance criteria
1. result.md shows the probe's output for both states, or says plainly that the mechanism was refuted.
2. If the test changed: the file passes 10 runs in a row here (`npx vitest run --config vitest.browser.config.ts no-sideways-scroll-react`), and with the probe's delayed stylesheet applied to the fixed test in a scratch copy it still passes.
3. `scripts/work-check lint` passes. This session's Chromium is older than CI's: CI is the final browser check.

## Budget / stopping condition
About 40 tool steps.
Review rounds: 1
