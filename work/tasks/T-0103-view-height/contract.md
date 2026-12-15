---
id: T-0103
title: The chat view shrinks when its content does, and the page gets more room
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-15, in the Claude phone app (screenshot): after resolving a comment the view "leaves a bunch of blank space and the window for the iframe … still pretty small".

Two causes in `workers/api/src/page-preview.html`:
1. The view reports its height with `document.documentElement.scrollHeight`. Once the chat app has made the view's window tall, that value is never less than the window's own height, so the view grows but never shrinks (a resolved thread leaves blank space).
2. The page's frame (`#frame`) is a fixed 480px tall.

## Scope
- **Report the content's height.** The size notification sends the height of the interface's own content (for example the body's border box, including its margins), not the document's scroll height, and is sent whenever that height changes in either direction (ResizeObserver on the element measured). No timers (FDN-027).
- **Give the page more room.** The page frame's height follows the room the chat app says it has when it says so (the MCP Apps host context's container dimensions: read the spec text the repo already cites in R-0015 and the `ui/initialize` answer the view already receives; use only fields that exist there), within these bounds (never more than 640px; the host's stated room can only make it smaller, by the measured room the rest of the view needs; never less than 320px); with no such information, a taller default than today's that still suits a phone. State the numbers chosen and why in the result. The frame must not grow without bound or fight the host's own sizing (no feedback loop between our reported height and the frame's height: prove it with a test).
- Tests (Chromium, both host shapes; waits on locators and events only): after a thread is resolved and hidden, the next size notification is smaller than the one before; the reported height equals the content's height within a pixel when the host has made the window taller than the content; the frame takes the host's stated room when given and the default otherwise; no notification storm (a bounded number of notifications after one change).
- Screenshots in the task folder (390 wide: before/after resolving; frame height with and without host dimensions). README if it describes the view's sizing. Founder steps in this task's folder.
- **T-0102 (pictures) is changing `page-preview.html` in parallel (the comment header only).** Keep changes local to sizing.
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name.
- Out: the frame's sandbox, policy and byte-0 order; tools; the server; the public viewer; governance files.

## Acceptance criteria
1. Resolving a comment so the list gets shorter makes the view report a smaller height (browser test, both host shapes).
2. The page frame is taller than today on a phone-sized host and follows the host's stated room when given, with the bounds above; no feedback loop.
3. `npx tsc --noEmit -p .`, the workers, smoke and view projects, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened. After merge: the deploy's smoke passes and the founder sees no blank space after resolving in the Claude phone app.

## Budget / stopping condition
About 70 tool steps. Stop and report if the host gives no usable room information and a taller default would clearly hurt another host shape.
Review rounds: 2
