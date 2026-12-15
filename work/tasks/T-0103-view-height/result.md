---
task: T-0103
author: worker
---

# T-0103 result: the chat view shrinks with its content, and the page gets more room

## What was built
All in `workers/api/src/page-preview.html`, local to sizing (the comment header, T-0102's, is untouched).

- **Reported height.** The `ui/notifications/size-changed` notification now sends the height of the interface's own content: the body's border box (`getBoundingClientRect().height`) plus its top and bottom margins, rounded up. It was `document.documentElement.scrollHeight`, which is never less than the window the chat app has made. The ResizeObserver observes the body with `box: "border-box"`, so it fires on any change in either direction. No timer.
- **Frame height.** `#frame { height: var(--frame-height, 640px) }`. `applyHost` (called with the `ui/initialize` answer's `hostContext` and with each `host-context-changed`) reads only `containerDimensions` from the spec's `McpUiHostContext` (a fixed `height`, or a `maxHeight`) and sets `--frame-height` to `max(320, room - 160)`. Anything else (no field, not a finite positive number) leaves the default.
- **Test host.** `chat-preview-host/host.js` can give a host context with `containerDimensions` and records the size notifications it receives (`hostLog.sizeList`); nothing else changed there.

## Numbers
- **Default 640 px** (was 480). On a 390-wide phone that is about a screen of page above the comment bar; the chat scrolls. It is a CSS default, used when the host states nothing.
- **Comment room 160 px** (the title row, about 40, the comment bar with its 40 px controls and gap, about 80, and the body padding and margins). The frame is `room - 160`, so the title row and the comment bar fit in the room the host stated.
- **Minimum 320 px.** Never less, even when the host states a small room (then the host's own scroll takes over). Maximum is the host's stated height or maximum less 160, never more.
- With a fixed `height: 900` the frame is 740; `maxHeight: 700` gives 540; `maxHeight: 400` gives 320.

## How each criterion is proven
`workers/view/browser-test/sizing.test.mjs`, in Chromium, both host shapes (proxy, direct), waiting on locators and page state only.
1. Smaller after resolve: a thread is resolved and hidden in a 760 px window (taller than the content afterwards); the last size the host is told is smaller than the one before, and below the window's height. Run against the old `scrollHeight` code, this test and the next fail (the report stays at the window's height), by temporary swap.
2. Equal to content: with the window taller than the content, the last reported height is within 1 px of the body's own measure.
3. Frame: default 640; `{height: 900}` 740; `{maxHeight: 700}` 540; `{maxHeight: 400}` 320 (minimum); `maxHeight: 0` and a non-number leave 640.
4. No storm, no loop: the load sends at most 12 notifications; one resolve sends at most 3; a host-context change to a new room moves the frame once and sends at most 4 more, and a later round trip adds none beyond that. The frame's height depends on the host's field only, never on what we report, so there is no loop by construction; the test shows it.

Screenshots (390 wide, host room as stated in the test): `before-resolve-*.png`, `after-resolve-*.png`, `frame-default-*.png` (no host dimensions), `frame-host-900-*.png`.

## Suite results
`tsc --noEmit` clean; workers 1211 passed (35 files); smoke 152; view 416; browser 242 passed, 2 skipped (23 files, 8 of them the new `sizing.test.mjs`); `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass.

## Limitations
- Claude's real behaviour is not testable here: whether the phone app sends `containerDimensions` and whether it resizes the window to our reported height. If it sends nothing the default 640 applies. Founder checks cover it.
- The 160 px comment room is a fixed estimate. A very long thread list makes the whole view taller than the frame plus 160; that is the host's to scroll, as before.
- The reported width is still `scrollWidth` (unchanged, out of scope).
