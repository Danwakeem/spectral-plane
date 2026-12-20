# T-0193 result

## What I saw before the change
- Note 2 (pin, open a folder before the save lands): **reproduced.** With the pin request held, the strip had the new tile; after opening a folder it was gone (the pending pins lived in state of `Screen`, which is keyed by place and search, so a folder change threw them away).
- Note 1 (quick pins drop a tile): **not reproduced** in three variants with held requests: pin saves released one by one; list reads held as well; all saves released at once. A MutationObserver recorded the fewest tiles and cards on screen: never below 3 tiles, no card lost. The code did have a way to do it (the choice was dropped after `revalidate()` resolves, which a newer revalidation can cut short before the list has the pin), so the fix covers it, but I could not make it show.

## Change
`workers/api/app/src/routes/pages.tsx` only. Pending pins moved up into `Component`, above the keyed `Screen`, as `Choice {at, saved}` per page. A pin is applied on top of the list until the saved answer has come AND the list itself agrees (dropped while rendering, no effect, no timer, no `startTransition`). A refused pin removes its entry and shows the existing notice. No `/_api/` or capability change.

## Criteria
1. Three quick pins, request held: tiles stay (3 tiles, cards unchanged, observed); strip ends with 3. Met (test).
2. Pin, open folder before save: strip shows the pin throughout, and after release. Met (test; failed before the change).
3. Refused pin (held route answers 404 `not_found`) goes back unpinned with "Nothing was changed: that page is not among yours." Met (test).
4. One test in `pins-react.test.mjs`, one width, held routes released by the test, no timers. Met.
5. `npm run check` and `npm run lint:react` clean; `build:app` after last source change; `vitest --project workers` 1522/1522; browser: pins-react 7/7, folders-react 12/12, app-react 12/12, bulk-react 6/6, no-sideways-scroll-react 23/23.

## Files
- workers/api/app/src/routes/pages.tsx
- workers/view/browser-test/pins-react.test.mjs
- this file

Not done: nothing outstanding; note 1 unreproduced (above).
