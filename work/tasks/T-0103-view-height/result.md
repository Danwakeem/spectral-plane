---
task: T-0103
author: worker
---

# T-0103 result: the chat view shrinks with its content, and the page gets more room

## What was built
All in `workers/api/src/page-preview.html`, local to sizing (the comment header, T-0102's, is untouched).

- **Reported height.** The `ui/notifications/size-changed` notification now sends the height of the interface's own content: the body's border box (`getBoundingClientRect().height`) plus its top and bottom margins, rounded up. It was `document.documentElement.scrollHeight`, which is never less than the window the chat app has made. The ResizeObserver observes the body with `box: "border-box"`, so it fires on any change in either direction. No timer.
- **Frame height.** `#frame { height: 640px }`, fixed (was 480). `applyHost` keeps only the theme; it no longer reads `containerDimensions`. The size notification is sent only when width or height changed since the last one sent.
- **Test host.** `chat-preview-host/host.js` can give a host context with `containerDimensions`, records the size notifications it receives (`hostLog.sizeList`), can set the window's height (`windowHeight`), and can echo: set its window to each reported height and state it back as `containerDimensions.height` or `.maxHeight` (`echo`).

## Numbers
- **640 px**, fixed (was 480). On a 390-wide phone that is about a screen of page above the comment bar; the chat scrolls. It does not depend on anything the host states.

## How each criterion is proven
`workers/view/browser-test/sizing.test.mjs`, in Chromium, both host shapes (proxy, direct), waiting on locators and page state only.
1. Smaller after resolve: a thread is resolved and hidden in a 760 px window (taller than the content afterwards); the last size the host is told is smaller than the one before, and below the window's height. Run against the old `scrollHeight` code, this test and the next fail (the report stays at the window's height), by temporary swap.
2. Equal to content: with the window taller than the content, the last reported height is within 1 px of the body's own measure.
3. Frame: 640 whatever `containerDimensions` says (undefined, `height: 900`, `maxHeight: 400`, `0`, a string).
4. No storm, no loop: the load sends at most 12 notifications; one resolve sends at most 3; a host-context change to a small room (400) leaves the frame at 640, and a later round trip adds at most 4 more.
5. Echoing host: the test host sets its window to each reported height and states it back as `containerDimensions.height`, and separately as `maxHeight`; with one open thread and with none the frame stays exactly 640, at most 8 notifications are sent in total (the load and the reload move the content, each move reported once), and nothing more is sent after layout settles.

Screenshots (390 wide, host room as stated in the test): `before-resolve-*.png`, `after-resolve-*.png`, `frame-default-*.png` (no host dimensions), `frame-host-900-*.png` (the frame is 640 whatever the host states).

## Review round 1 fix
The reviewer showed that the earlier rule (`max(320, room - 160)`, with 160 a fixed guess) grew without end for a host that sets its window to the height we report and states that back: the view reports `frame + C`, and when the real chrome C exceeds 160 each round adds `C - 160` (+272 a round with one thread). My earlier claim that there is no loop "by construction" held only for a host that never echoes; it was wrong in general. Fixed as above: the frame is capped at 640, the host's room only makes it smaller, and the chrome is measured, not guessed. Sequences observed with the echoing test host (390 wide, both shapes, `height` and `maxHeight` alike): no thread, reports `[704]`, frame 540; one open thread, reports `[704, 752, 806]`, frame 374 (under load, a first report of 766 may come before them: `[766, 704, 752, 806]`). Both stop; none grows. (An echoing host ratchets: the first report, sent before the comment bar was drawn, becomes its room, and the frame shrinks to fit that room. It never grows from it.) The size notification is now sent only when it changed since the last one.

Spec changes to the existing sizing tests, not weakened assertions: the frame cases now read 640 for `{height: 900}` (was 740) and a measured whole-view height of 700 for `{maxHeight: 700}` (was 540); the 740 in the host-room-change step became 640 with a stated room of 2000. Every earlier assertion on reports (smaller after resolve, equal to the content within 1 px, notification counts) is unchanged. The host's `containerDimensions` stays fixed-window (760) for those tests; the new echo tests use `host.js`'s `echo` option.

### Second step: the host's stated room is not used at all
The first fix (above) capped the frame at 640 and let a stated room make it smaller by the measured chrome. It stopped the growth, but an echoing host then shrank the frame: with one open thread the frame ended at 374 px (reports `[704, 752, 806]`), and with more threads at 320 px, below the 480 px the founder already called too small; with no thread it ended at 540 (reports `[704]`). We do not know how the Claude phone app behaves, so the executive decided the frame must not depend on what the host states. `hostRoom`, `fitFrame`, the `containerDimensions` reading and the fit in the ResizeObserver are removed; the frame is a fixed 640 px. What stays, and fixes the founder's bug: the reported height is the content's own (body border box plus margins), and a notification is sent only when the size changed.

Echo sequences now (390 wide, both shapes, `height` and `maxHeight` alike; frame 640 in every case): no thread `[704, 766, 804, 858, 804]` (one run `[704, 766, 704, 804, 858, 804]`); one open thread `[704, 766, 1072, 1126, 1072]` (also seen `[704, 766, 704, 1072, 1126, 1072]` and `[766, 704, 1072, 1126, 1072]`). They are the content's own changes (loading text, the threads, the reload's transient), each reported once, and they end; the echoed height never feeds back into the frame. The test now gives the window 1600 px where it must be taller than the content (the 760 px default is shorter than a 640 px frame plus its chrome), and the frame tests became "640 whatever the host states".

## Suite results
`tsc --noEmit` clean; workers 1234 passed (36 files); smoke 158; view 416; browser 263 passed, 2 skipped (25 files; 16 of them in `sizing.test.mjs`); `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass.

## Limitations
- Claude's real behaviour is not testable here: whether the phone app sends `containerDimensions` and whether it resizes the window to our reported height. The frame ignores it either way. Founder checks cover it.
- The frame does not follow the host's room; a host with less room than 640 plus the chrome scrolls the view, as before.
- The reported width is still `scrollWidth` (unchanged, out of scope).
