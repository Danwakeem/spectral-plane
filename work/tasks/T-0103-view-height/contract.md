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
- **Give the page more room.** The page frame is a fixed 640px (480px before), and does not depend on anything the host states, because a host that echoes our reported height back would otherwise shrink or grow it.
- Tests (Chromium, both host shapes; waits on locators and events only): after a thread is resolved and hidden, the next size notification is smaller than the one before; the reported height equals the content's height within a pixel when the host has made the window taller than the content; the frame is 640px whatever the host states, also for a host that echoes our height back; no notification storm (a bounded number of notifications after one change).
- Screenshots in the task folder (390 wide: before/after resolving; frame height with and without host dimensions). README if it describes the view's sizing. Founder steps in this task's folder.
- **T-0102 (pictures) is changing `page-preview.html` in parallel (the comment header only).** Keep changes local to sizing.
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name.
- Out: the frame's sandbox, policy and byte-0 order; tools; the server; the public viewer; governance files.

## Acceptance criteria
1. Resolving a comment so the list gets shorter makes the view report a smaller height (browser test, both host shapes).
2. The page frame is 640px tall whatever the host states; an echoing host settles (browser test, both host shapes).
3. `npx tsc --noEmit -p .`, the workers, smoke and view projects, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened. After merge: the deploy's smoke passes and the founder sees no blank space after resolving in the Claude phone app.

## Budget / stopping condition
About 70 tool steps. Stop and report if the host gives no usable room information and a taller default would clearly hurt another host shape.
Review rounds: 2
