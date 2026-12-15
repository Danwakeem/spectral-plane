---
task: T-0103
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: af2b2ca648b5f3f6800f51994bd73e99f685603c
verdict: pass-with-notes
---

# T-0103 verification

Round 2 (the final round). HEAD af2b2ca, three commits on `origin/main` 9ceaf8d. Risk `standard`. I read the contract before `result.md`. There are no blocking findings.

## History: round 1 (8e90acb), fail
Round 1 sized the page frame from the host's stated room (`room − 160`). A host that sets its window to the height we report and states that height back (as `containerDimensions.height` or `maxHeight`) made the view grow without end: +272 px a round with one open thread, +4 px a round with none (frame 2916 px after 8 echoes). Criterion 2's "no feedback loop" failed.

What changed since: 7a62cb2 capped the frame and measured the chrome; af2b2ca, per the executive's decision, removes every use of the host's stated size. The frame is a fixed 640 px; `applyHost` keeps only the theme.

## 1. Checks on this head (run by me)
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 36 files, 1234 passed.
- `npx vitest run --project view`: 14 files, 416 passed.
- `npx vitest run --project smoke`: 1 file, 158 passed.
- `npx vitest run --config vitest.browser.config.ts`: 25 files, 263 passed, 2 skipped (the existing skips). `sizing.test.mjs`, comments, bubbles, "Ask the agent", theme and pictures pass in both host shapes. The run rewrote the screenshots; `git status` stayed clean.
- `shellcheck scripts/*`: exit 0.
- `scripts/deploy-guard`: ok (2 wrangler configs).
- `scripts/work-check lint`: 100 tasks ok.

## 2. Criterion 1: reported height drops after a resolve: pass
- `page-preview.html` reports the body's border box plus its margins (`contentHeight()`), from a ResizeObserver on the body (`box: "border-box"`). It sends `ui/notifications/size-changed` only when width or height changed since the last send.
- Reproduced myself (below): resolving one of two threads takes the report from 1328 to 1126 px; one of one, from 1072 to 866 px. There is a brief step up of 54 px first (the "Resolved." alert appears before the hidden thread leaves), then the drop. The final report equals the body's measure exactly. In a 1600 px window the report is 1126 too, so it no longer sticks at the window's height.
- The browser test proves it in both shapes, in a window taller than the content.

## 3. Criterion 2: frame 640 px; an echoing host settles: pass
- `#frame { height: 640px }`. Nothing in the view reads `containerDimensions`, `innerHeight`, `clientHeight` or any other host size; `applyHost` reads only `theme` (`grep` over the file).
- **Can reporting body height loop with a host that sets the window to our report?** No. The body's height does not depend on the window's height: `html` and `body` have no height, min-height, `vh` or percentage height; no element uses `vh` or a percentage height; the only media query is on width (`max-width: 40rem`, button min-height). Nothing is fixed or sticky. So a change of the window's height cannot change what we report. The report is `Math.ceil`, so the echoed window is never shorter than the content and no vertical scrollbar appears to change the width.

### Reproduced with my own script
Scratch script outside the repo, using the same harness, Workers, `host.js` (its `echo`, `containerDimensions` and `windowHeight` options) and Chromium at 390 wide. After the load and after a resolve I watched 1.5 s for anything more; after settling I also sent a host-context change stating `height: 3000, maxHeight: 3000`.

| Host | Threads | Reports during load | After resolving one | After the 3000 poke | Frame |
| --- | --- | --- | --- | --- | --- |
| echo `height` | 0 | 704, 766, 704, 804 | (none to resolve) | nothing sent | 640 |
| echo `height` | 1 | 704, 766, 704, 1072 | 1126, 866 | nothing sent | 640 |
| echo `height` | 2 | 704, 766, 704, 1328 | 1382, 1126 | nothing sent | 640 |
| echo `maxHeight` | 0, 1, 2 | the same as `height` | the same | nothing sent | 640 |
| states `maxHeight: 400`, window 400 | 1 | 704, 766, 704, 1072 | 1126, 866 | — | 640 |
| states nothing | 2 | 704, 766, 704, 1328 | 1382, 1126 | — | 640 |
| states nothing, window 1600 | 2 | 704, 766, 704, 1328 | 1382, 1126 | — | 640 |

Both shapes (proxy, direct) gave the same sequences (one proxy run started at 704, 1328 without the transients). Every sequence is the content's own changes (loading text, threads, the "Resolved." alert), each reported once, and then stops. In the direct shape the view's window followed each echo (866, 1126) and stayed there.

## 4. Nothing that worked before breaks: pass
- The only product change is the frame's CSS height and the size notification. Comments, bubbles, "Ask the agent", the host's theme (`applyHost` still sets `data-theme`) and the page's rendering are unchanged in code, and their browser tests pass.
- `host.js` changes are optional test-host options; existing callers pass none of them and get the old 760 px window and no host context.

## 5. FDN-027 and scope
- No `setTimeout`, `setInterval` or polling added (`git diff origin/main HEAD` has none). The tests wait on locators and page state; one test waits two animation frames inside an evaluate, which is allowed in tests.
- The frame's sandbox, policy and byte-0 order are unchanged. Only `T-0103-view-height/` changed under `work/tasks`. `workers/api/README.md` does not describe the view's sizing, so no doc change was due.

## 6. Security boundaries: untouched
Publish keys, take-down and what the public viewer serves are not touched: no change to `workers/view/src`, capabilities, the store or the API. The view sends no new kind of message; `size-changed` has the same `{width, height}` shape, now sent less often. No `postMessage` line changed.

## Suggestions (not blocking)
- In the proxy shape the test sandbox (`chat-preview-host/sandbox.js`) gives the view a fixed 680 px window, so the echo tests only reach the view's own window in the direct shape. The proxy shape still covers the echoed `containerDimensions`. A sandbox that follows the outer frame's height would make the proxy echo test complete.
- With no threads the view is 804 px at 390 wide (640 frame plus chrome), taller than many phone screens; the chat scrolls. That is the contract's choice; the founder checks will show whether it suits.
- The reported width is still `scrollWidth` (out of scope).

## Verdict
Pass with notes. Criteria 1 and 2 hold in real use in both host shapes, including the round-1 echo cases. Criterion 3's local suites all pass; the deploy smoke and the founder's phone check remain after merge.
