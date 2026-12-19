---
id: T-0180
title: The in-app page view: one toolbar on top, the page fills the rest, comments open on request
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
Founder, 2026-12-19: "I also dislike the design of the in-app comment and view page button. I think the page needs to be bigger and the comment box needs to be more out of the way. Maybe we can just have a toolbar at the top and then the app takes the whole width of your page, the whole rest of the width and height of the page below."

Today `workers/api/app/src/routes/page-comments.tsx` draws, inside the app's padded layout: a back link, a large title block, a wrapping row of buttons and checkboxes, then a grid with the page in a frame 70vh tall and a 22.5rem comments column always open beside it (tabs on a phone).

AP-009: no capability changes; this is the screen only. AP-017: one browser test of the main path.

## Scope
The page view route (`/pages/:artifactId`) only.
- **One toolbar** across the top, one row high at desktop width: back to the folder, the title (one line, cut with an ellipsis, full title available to assistive technology), small facts (version, private or public), then the actions. "Comment" and a "Comments" toggle with the count of open threads are always visible. Less used controls (show pins, show resolved, Sharing, change who can see it, open the public link) go in one menu, built from the app's existing shadcn/ui parts. Every control that exists today is still reachable, with the same accessible name where a test or a person relies on it.
- **The page fills the rest**: the frame takes the full width of the window and all the height below the toolbar (no outer padding, no max width, no border box around it, no second scrollbar on the window). The app's global top bar is not drawn on this route; the toolbar's back link is the way out. Change `layout.tsx` only as far as that needs.
- **Comments are closed by default.** The toggle opens a panel on the right at desktop width that sits beside the page (the page narrows, so pins and threads are visible together); at phone width it covers the page as a sheet that closes back to the page. It replaces the phone tabs. The panel opens by itself when the person starts a comment, picks a pin, or follows a link to a thread; its state is not remembered across visits.
- The hint while picking a part ("Click the part of the page you mean…") and the copied-request notice stay, drawn so they do not push the page down by more than one row.
- A page that is not framed (the cases that today show no frame) keeps working: its comments are shown as the main content.
- FDN-027: no `useEffect`, `useLayoutEffect`, `setTimeout` or `setInterval`. No new dependency. No change to what is sent to `/_api/`, to the frame's messages, or to the frame's sandbox and source.
- Out: the public viewer; the chat preview; the server-rendered pages; comment rules; Sharing's own contents.

## Acceptance criteria
1. At 1280×800 the frame's width equals the window's width with comments closed, and its bottom edge is the window's bottom edge; the window itself does not scroll.
2. At 390×844 the same holds, and the toolbar is at most two rows.
3. Comments are closed on arrival. The toggle opens and closes them. Starting a comment, clicking a pin, and saving a comment all end with the right thread or the compose form visible.
4. Everything the old screen could do is still possible: comment on a part or the whole page, reply, resolve and reopen, show or hide pins and resolved threads, "Ask the agent" copy, Sharing, change visibility, open the public link, go back.
5. No sideways scroll at 390 wide (the existing `no-sideways-scroll-react` check covers this route or is extended to).
6. Existing browser tests of this screen are updated to the new layout, not deleted or skipped; the result lists each changed test and why. One new browser test of the main path: arrive, the page fills the window, open comments, write a comment on a part, see it.
7. `npm run lint:react` passes. The app is rebuilt (`npm run build:app`) after the last source change, THEN the whole browser suite is run (`npx vitest run --config vitest.browser.config.ts`), and the result reports that order. Known here: the phone case of `app-comment-write-react` fails in this session's older Chromium on main too; say whether it still fails the same way.
8. Four screenshots in the task folder: desktop and phone, comments closed and open, of a page with at least two threads.

## Budget / stopping condition
About 150 tool steps. Stop and report if the layout cannot be done without `useEffect` or a timer, or without changing the frame's sandbox or messages.
Review rounds: 2
