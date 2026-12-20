---
id: T-0185
title: The page stays visible while a comment is written, as a still copy that runs no script
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Founder, 2026-12-20, with a screenshot of the page view while writing a comment ("The page is put away while you write, so that it cannot take your typing. It comes back when you save or cancel."): "I don't think we should hide the preview while adding a comment this is confusing".

Why it is hidden today (`workers/api/README.md`, "Keyboard focus (review S2)"): a page's script can take the keyboard focus whenever it likes, even from a hidden or inert frame, so while a note is written the frame is taken out of the document.

The change: while a note is written, the page is still shown, as a **still copy**: the same document in a frame that runs no script. A frame whose sandbox has no `allow-scripts` runs no script, and by the HTML standard also blocks the automatic features a page could use instead (`autofocus`, a `<meta http-equiv="refresh">`). The live frame comes back when writing ends, as now.

AP-009: who may read the page is still decided by `previewMyPage`. AP-017: the focus-thief test is the test that matters.

## Scope
- `workers/api/src/app-react.ts`, the frame route: a still form of the frame address (for example `?v=<n>&still=1`; the exact shape is the worker's call) answered under every rule the frame address has now, with a policy header whose `sandbox` directive has no `allow-scripts` (and no other allowance) and whose `script-src` is `'none'`. The page's styles, pictures and fonts load as in the live frame. Our own in-frame library script does not need to run in it.
- `workers/api/app/src/routes/page-comments.tsx`: where the "put away" box is drawn today (`writing`), draw the still frame instead, with `sandbox=""` on the element as well, not focusable by the keyboard (`tabIndex={-1}`), and with pointer events off so a click cannot land in it. A one-line note over or under it, in plain words, that the page is shown without its scripts while you write. No `useEffect`, no timers (FDN-027).
- Where the note is pinned to a part that has an `id`, the still frame opens at that part (the address's fragment) if that is simple; otherwise it opens at the top. Say which in the result.
- Desktop and phone: on a phone the compose card is a sheet over the page; the still copy sits behind it the same way.
- `workers/api/README.md`: the "Keyboard focus" bullet says the new behaviour and its cost (a page drawn by its script shows as it is before the script runs).
- Out: any change to picking, bubbles, the live frame's policy, the write routes, the chat view (`page-preview.html`), the public viewer.

## Threat model
The untrusted party is the page's own content, shown inside a screen that holds a signed-in session and a text box.
- It must not get the person's typing: with the still frame in the document, a page that calls `focus()` from a script, carries `autofocus` on a field, or carries a `<meta http-equiv="refresh">` to its own live frame address gets no keystroke. Every character typed lands in the note.
- It must not run script in the still frame by any route: inline script, a script file, an event handler attribute, a `javascript:` link, an `<iframe srcdoc>` or nested frame, an `<object>`/`<embed>`.
- It must not navigate the still frame to a scripted document (its own live frame address or any other) without the person's click, and a click cannot reach it.
- The still address must not widen who can read a page: the same refusals, byte for byte, as the live frame address (not a frame of this app, no session, another account's, archived, removed, unknown, a stale version).
- The still address opened directly in a tab is refused as the live one is.
- Nothing here touches publish keys, take-down or what `speck.page` serves.

## Acceptance criteria
1. Desktop width: press Comment, pick a part: the compose card opens and the page is still visible beside it. Same for Reply. No "put away" box remains.
2. The focus-thief test in `workers/view/browser-test/app-comment-write-react.test.mjs` passes with the still frame in the document, and its hostile page is extended with `autofocus` on a field and a `<meta http-equiv="refresh" content="0;url=…">` aimed at its live frame address: a note and a reply typed with no pause land complete in the app. The test asserts the still frame is in the document while typing (so it cannot pass by the frame being absent).
3. A workers test (`workers/api/test/`, beside the existing frame-route tests): the still address answers with a `sandbox` directive that has no `allow-scripts` and `script-src 'none'`, and is refused exactly as the live address in each refusal case the live address's tests cover.
4. After Save or Cancel the live frame is back and behaves as before (bubbles, Show on page, the new thread's part shown).
5. Phone width (390 px): writing still works; nothing scrolls sideways.
6. `npm run lint:react` passes. `npx vitest run --project workers` passes. The app is rebuilt (`npm run build:app`) after the last source change, THEN the whole browser suite is run (`npx vitest run --config vitest.browser.config.ts`), and the result reports that order. Known here: the phone case of `app-comment-write-react` sometimes times out at sign-in in this session's older Chromium on main too; rerun that file once and report both.

## Budget / stopping condition
About 100 tool steps. **Stop and report, changing nothing further, if any way is found for the page to take a keystroke or run script while the still frame is shown** (in this session's Chromium), or if the fix would need an effect or a timer.
Review rounds: 0
