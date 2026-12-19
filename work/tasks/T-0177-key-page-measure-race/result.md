# T-0177 result

## Verdict: mechanism shown

The key-page test could measure the document before `/app.css` had arrived.

### Probe (scratch, deleted; held `**/app.css` with `page.route` on the response to "Make a key", 390 wide)

```
held:  {"seen":true,"held":true, "sw":1182,"cw":390,"sheets":0,"ready":"interactive","paints":[]}
after: {"after":false,"sw":390, "cw":390,"sheets":1,"paints":["first-paint","first-contentful-paint"]}
```

- While the stylesheet is held, `pre` is in the document, `sideways()` returns **true** (scrollWidth 1182 > 390, no stylesheet applied). This is the failure seen on main.
- After the stylesheet arrives and `waitForLoadState("load")` resolves, `sideways()` returns **false** (390 = 390).

## Changed

`workers/view/browser-test/no-sideways-scroll-react.test.mjs`, key-page case: after `waitForSelector("pre")`, `await page.waitForLoadState("load")` before measuring. (`pre` exists means the current document is the new one, so "load" is its load, not the old form page's.) No timeout, retry or sleep. Nothing else in the file changed.

Fixed test with `/app.css` delayed 1500 ms in a scratch copy (probe may use a timer): passes.

## Other click-then-measure places checked (same file)

- "home page has nothing scrolling sideways": `page.goto` (waits for load), then measures. Fine.
- All React cases (23 total): `goto`/`waitForURL` (both wait for load; the sign-in click ends in `waitForURL`), then `see(...)` a locator that only exists after React has rendered from the built stylesheet-linked shell, then `noSideways`. Clicks that only change in-page state (menus, dialogs, drag) do not navigate. The commenting view clicks then `waitForURL`, a client-side route change with no new document. Nothing else navigates to a new server-rendered document after a click.

## Can a real person see the unstyled, sideways state? No

`/app.css` is a `<link rel="stylesheet">` in the `<head>` (`app.ts` page shell), which is render-blocking. Checked with the same probe: while the stylesheet was held, `performance.getEntriesByType("paint")` was empty (no first-paint), and a screenshot attempt timed out after 3 s because no frame was produced; first-paint and first-contentful-paint appear only after release, and the screenshot then showed the styled page. Only script that measures during the gap (the test) sees the unstyled layout. Limitation: checked in this session's older Chromium; the render-blocking rule is standard behaviour.

## Verification

- `npx vitest run --config vitest.browser.config.ts no-sideways-scroll-react` x10: all 10 runs `Test Files 1 passed (1)  Tests 23 passed (23)`.
- `scripts/work-check lint`: passes.
- CI's Chromium is the final browser check.
