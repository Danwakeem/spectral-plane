---
task: T-0177
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 9bf796f4d8a0f43b2480ca5ee920161136b51703
verdict: pass
---

# T-0177 verification

One round, risk `standard`. I read the contract before `result.md` and ran my own probe instead of relying on the worker's. The only file I changed is this one. The probe was a temporary test file in `workers/view/browser-test/`, deleted after use; its log is under `$TMPDIR/spectral-plane/T-0177/`.

## 1. Scope of the diff

`git diff $(git merge-base origin/main HEAD)..HEAD --stat`:

```
 .../tasks/T-0177-key-page-measure-race/contract.md | 31 +++++++++++++++++++
 work/tasks/T-0177-key-page-measure-race/result.md  | 36 ++++++++++++++++++++++
 .../browser-test/no-sideways-scroll-react.test.mjs |  2 ++
```

The test change is one comment and `await page.waitForLoadState("load");` between `waitForSelector("pre")` and the `sideways()` measure. It raises no timeout and adds no retry, sleep or skip. Both assertions are unchanged.

## 2. The mechanism, with my own probe

At 390 wide, signed in: `goto /access`, then `page.route("**/app.css")` held on a promise, then fill "Name", click "Make a key", `waitForSelector("pre")`, measure. Then race `waitForLoadState("load")` against 1.5 s, release the sheet, `waitForLoadState("load")`, measure again. Output:

```
FORM PAGE {"pre":0,"ready":"complete","url":"/access"}
HELD true {"sw":1182,"cw":390,"side":true,"sheets":0,"ready":"interactive","url":"/keys","title":"Your new key","paints":[]}
LOAD WHILE HELD still-waiting-after-1500ms
AFTER {"sw":390,"cw":390,"side":false,"sheets":1,"ready":"complete","url":"/keys","title":"Your new key","paints":[]}
```

- While the sheet is held, the measure is **true** (1182 > 390). After it arrives, the measure is **false**. This is the failure seen on main, and the result's numbers match it.
- **The old document.** The form page's `readyState` was already `complete`, so `waitForLoadState("load")` called against it would return at once. The fix does not depend on that, for two reasons. The form page has no `pre` (count 0), so `waitForSelector("pre")` resolves only on the new `/keys` document. And while the sheet was held, `waitForLoadState("load")` did not resolve within 1.5 s: it waited for the new document's load. The order in the fixed test is sound.

## 3. Can a real person see the unstyled state? No

`workers/api/src/app.ts:99-100`: the page shell puts `<link rel="stylesheet" href="/app.css">` in the `<head>`, before `<body>`. `shownKey` (`app.ts:207`) renders through that shell. A stylesheet linked in the head blocks rendering, so the browser does not paint until it has arrived. In my probe the paint list was empty while the sheet was held, which agrees. After load it was also still empty at the moment of my measure, so my run does not show the paint entries appearing. The result reports that `first-paint` appeared after the sheet was released. I did not repeat the worker's screenshot check.

## 4. Runs

- `npm run build:app` was not needed: `app-dist/` and `node_modules` were present. The test setup builds the app anyway.
- `npx vitest run --config vitest.browser.config.ts no-sideways-scroll-react`, run 3 times: each gave `Test Files 1 passed (1)` and `Tests 23 passed (23)`. No port clashes or slow starts.
- `scripts/work-check lint`: `work-check: 172 task(s) ok`.
- This session's Chromium is older than CI's. CI is the final browser check.

## Findings

None blocking.

## Suggestions

1. The test's comment could say why the wait order is safe: "`pre` is only on the new page, so this load is its load". `result.md` says this; the code does not. This is optional.
