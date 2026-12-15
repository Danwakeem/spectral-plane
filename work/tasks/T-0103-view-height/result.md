---
task: T-0103
author: worker
---

# T-0103 result: the chat view shrinks with its content, and the page gets more room

## What was built
All in `workers/api/src/page-preview.html`, local to sizing (the comment header, T-0102's, is untouched).

- **Reported height.** The `ui/notifications/size-changed` notification now sends the height of the interface's own content: the body's border box (`getBoundingClientRect().height`) plus its top and bottom margins, rounded up. It was `document.documentElement.scrollHeight`, which is never less than the window the chat app has made. The ResizeObserver observes the body with `box: "border-box"`, so it fires on any change in either direction. No timer.
- **Frame height.** `#frame { height: var(--frame-height, 640px) }`. `applyHost` (called with the `ui/initialize` answer's `hostContext` and with each `host-context-changed` that carries `containerDimensions`) reads only that field from the spec's `McpUiHostContext` (a fixed `height`, else a `maxHeight`) and stores it; `fitFrame` (also run on every ResizeObserver callback) sets `--frame-height` to `min(640, max(320, floor(room - chrome)))`, where `chrome` is measured: the view's content height less the frame's own height. No stated room (or a bad value) leaves the 640 default. The size notification is sent only when width or height changed since the last one sent.
- **Test host.** `chat-preview-host/host.js` can give a host context with `containerDimensions` and records the size notifications it receives (`hostLog.sizeList`); nothing else changed there.

## Numbers
- **Default and maximum 640 px** (was 480). On a 390-wide phone that is about a screen of page above the comment bar; the chat scrolls. The frame is never taller than this.
- **Minimum 320 px.** Never less, even when the host states a small room (then the host's own scroll takes over).
- **A stated room can only make the frame smaller**, by the measured chrome (title row, comment bar, messages, thread cards; about 64 px on load, about 164 px with the comment bar drawn, more with threads): `{height: 900}` gives 640; `{maxHeight: 700}` gives about 540 (so the whole view is 700 tall); `{maxHeight: 400}` gives 320.
- **Fixed point (no loop).** The chrome does not depend on the frame (the frame is one fixed-height box), so for a fixed room the frame has one value. A host that sets its window to the height we report and states that back (room = chrome + frame) gets `min(640, max(320, frame)) = frame`: the frame it already has, so nothing moves. A large chrome (a long thread list) pushes `room - chrome` below 320, and the frame then sits at 320 and no lower; the report is `chrome + 320`, the echoed room `chrome + 320` gives `max(320, 320) = 320` again, so it does not oscillate. Only a change of the chrome (a thread added, resolved) moves the frame, once.

## How each criterion is proven
`workers/view/browser-test/sizing.test.mjs`, in Chromium, both host shapes (proxy, direct), waiting on locators and page state only.
1. Smaller after resolve: a thread is resolved and hidden in a 760 px window (taller than the content afterwards); the last size the host is told is smaller than the one before, and below the window's height. Run against the old `scrollHeight` code, this test and the next fail (the report stays at the window's height), by temporary swap.
2. Equal to content: with the window taller than the content, the last reported height is within 1 px of the body's own measure.
3. Frame: default 640; `{height: 900}` 640 (never above); `{maxHeight: 700}` makes the whole view 700 tall within 1 px, the frame between the bounds; `{maxHeight: 400}` 320 (minimum); `maxHeight: 0` and a non-number leave 640.
4. No storm, no loop: the load sends at most 12 notifications; one resolve sends at most 3; a host-context change to a new room (2000, so 640) moves the frame once and sends at most 4 more, and a later round trip adds none beyond that.
5. Echoing host (round 1 fix, below): the test host sets its window to each reported height and states it back as `containerDimensions.height`, and separately as `maxHeight`; with one open thread and with none the reports stop after at most 4 distinct values, the frame ends between 320 and 640, and nothing more is sent after layout settles.

Screenshots (390 wide, host room as stated in the test): `before-resolve-*.png`, `after-resolve-*.png`, `frame-default-*.png` (no host dimensions), `frame-host-900-*.png` (regenerated; now 640, not 740).

## Review round 1 fix
The reviewer showed that the earlier rule (`max(320, room - 160)`, with 160 a fixed guess) grew without end for a host that sets its window to the height we report and states that back: the view reports `frame + C`, and when the real chrome C exceeds 160 each round adds `C - 160` (+272 a round with one thread). My earlier claim that there is no loop "by construction" held only for a host that never echoes; it was wrong in general. Fixed as above: the frame is capped at 640, the host's room only makes it smaller, and the chrome is measured, not guessed. Sequences observed with the echoing test host (390 wide, both shapes, `height` and `maxHeight` alike): no thread, reports `[704]`, frame 540; one open thread, reports `[704, 752, 806]`, frame 374 (under load, a first report of 766 may come before them: `[766, 704, 752, 806]`). Both stop; none grows. (An echoing host ratchets: the first report, sent before the comment bar was drawn, becomes its room, and the frame shrinks to fit that room. It never grows from it.) The size notification is now sent only when it changed since the last one.

Spec changes to the existing sizing tests, not weakened assertions: the frame cases now read 640 for `{height: 900}` (was 740) and a measured whole-view height of 700 for `{maxHeight: 700}` (was 540); the 740 in the host-room-change step became 640 with a stated room of 2000. Every earlier assertion on reports (smaller after resolve, equal to the content within 1 px, notification counts) is unchanged. The host's `containerDimensions` stays fixed-window (760) for those tests; the new echo tests use `host.js`'s `echo` option.

## Suite results
`tsc --noEmit` clean; workers 1234 passed (36 files); smoke 158; view 416; browser 16 sizing tests (8 per shape, 4 of them the new echo tests) pass, whole browser suite 263 passed, 2 skipped (25 files), twice in a row; `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass.

## Limitations
- Claude's real behaviour is not testable here: whether the phone app sends `containerDimensions` and whether it resizes the window to our reported height. If it sends nothing the default 640 applies. Founder checks cover it.
- A very long thread list makes the whole view taller than a stated room (the frame bottoms out at 320); that is the host's to scroll, as before.
- The reported width is still `scrollWidth` (unchanged, out of scope).
