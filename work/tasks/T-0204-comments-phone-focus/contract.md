---
id: T-0204
title: Comments view on a phone: a page that grabs focus does not scroll the app
status: cancelled
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
A backlog note from the reviews of the Comments view: at phone width, when the page inside the frame takes focus (an `autofocus` field, or a script calling `focus()` or `scrollIntoView()` on load), the browser scrolls the app's own document to bring the frame's focused element into view, so the app's top bar or the comments panel jumps out of place. Find the earlier notes with `grep -ril "grabs focus\|grab focus" work/tasks` and read what they say.

## Scope
1. First reproduce it: a test page whose script focuses a field far down the page on load, opened in the Comments view (`/pages/<id>`) at a phone size (390 by 844, touch). Record whether the app's document scrolls (`window.scrollY`, or the scroll position of the app's scrolling container). If it does not reproduce in Chromium, say so with what you tried, stop, and write the result: no change is made on a guess.
2. If it reproduces: stop the app's document from scrolling for a focus or scroll inside the frame, with layout or CSS (for example a fixed-height, non-scrolling app shell at that width, `overflow: clip`, `overscroll-behavior`), in `workers/api/app/src/routes/page-comments.tsx` and the app's styles. The frame's own scrolling, the comment popover, the still copy while writing a comment (T-0185) and the desktop layout stay as they are.
- No `useEffect`, no timers (FDN-027). No change to what the frame is allowed to do (its sandbox and policy are untouched).

## Acceptance criteria
1. With the test page above at phone size, the app's document does not scroll when the page takes focus on load, and the top bar stays at the top.
2. A person can still scroll the page inside the frame, open a bubble's popover, and write a comment at phone size.
3. One assertion in an existing phone-width test of the Comments view (no new file unless none exists; say which).
4. `npm run lint:react`, `npm run check` pass; `npm run build:app` after the last source change, THEN every browser file that opens the Comments view passes (`app-comments-react`, `app-comment-write-react`, `page-view-react`, `page-invites-react`, `no-sideways-scroll-react`, and any other you find by grep).

## Budget / stopping condition
About 60 tool steps. Stop and report if it does not reproduce, or if the fix needs an effect or a timer.
Review rounds: 0
