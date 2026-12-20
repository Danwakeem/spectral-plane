# T-0206 result

## What changed
A page view now answers at most 120 state asks in any 60 seconds (reads and writes together). An ask over the limit gets status 429 and `{"error":{"code":"rate_limited","message":…}}` at once in the app, with no request to the server. The window is computed from `performance.now()` at each ask: no timer, no effect. The count lives in the comment store, which is made per page view, so it starts again with another page or a new view. Nothing is stored.

## Files
- `workers/api/app/src/lib/state-limit.ts` (new): pure `stateAskCounter(limit, windowMs).allow(now)`.
- `workers/api/app/src/lib/state-bridge.ts`: `answerStateAsk` takes the counter and refuses first.
- `workers/api/app/src/lib/comment-view.ts`: one counter per `createCommentStore`.
- `workers/api/test/state-limit.test.ts` (new): the counter's rules, with given times.
- `workers/view/browser-test/page-state-react.test.mjs`: one case added to the existing test.
- `workers/api/README.md`: limit documented under "A page's data inside the app".

## Acceptance criteria
1. A frame fetching 121 times at once: the 429 is shown in the browser case. The page's own load already used one ask, so the loop of 121 gets 119 answers (200) and 2 refusals (429 `rate_limited`). That is 120 answered and the 121st refused. The refused ask returns before `stateAnswer`, so no request is made for it (by reading the code; the browser test does not count requests).
2. Window moving on: `state-limit.test.ts` (an ask at 61,000 ms is answered after 120 asks from 1,000 ms).
3. Existing `page-state-react` test (Board and restricted page) passes with the new case in it; no existing assertion changed.
4. `npm run check`, `npm run lint:react` and `npm run build:app` pass.

## Commands
- `npx vitest run --project workers workers/api/test/state-limit.test.ts`: 1 file, 1 test passed.
- `npm run check`, `npm run lint:react`, `npm run build:app`: passed.
- `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/page-state-react.test.mjs`: 1 file, 1 test passed (about 9 s).
- `scripts/work-check lint`: see the final report.

## Not done
Nothing out of scope was touched. The full workers project and other browser files were not run (only what changed).
