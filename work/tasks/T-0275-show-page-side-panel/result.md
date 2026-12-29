---
task: T-0275
author: worker
---

## Summary

`show_page`'s view now asks for Claude's side panel and lays itself out when it gets one; elsewhere it is inline as before.

- `ui/initialize` declares `availableDisplayModes: ["inline", "fullscreen"]`.
- The resource read carries `_meta.ui.preferredDisplayMode: "fullscreen"`.
- **Expand** beside **Reload** sends `ui/request-display-mode` from its click.
- `applyHost` reads the display mode, the offered modes, the container height and the insets, each only when present.
- Fullscreen is CSS only. The body is as tall as `containerDimensions.height` (else `100vh`), padded by 0.5rem plus each inset. The frame is the flex item that takes what the title bar and comment bar (and the comment form, while open) leave, at least 12rem. The threads have zero height in the flex column, so they take nothing from the frame and continue below the first screen.
- `scripts/smoke` compares the resource's `_meta` exactly, so it had to change too: without that the deploy would have rolled back.

**Documentation** (both pages read 2026-12-29): it agrees with the contract. `preferredDisplayMode` goes in `_meta.ui` on the content item of `resources/read`; the request is `{mode}` and answers `{mode}`, the existing mode when refused. Claude also needs focus in the view and a recent click. `containerDimensions` is `{width, height}` in fullscreen and `{width, maxHeight}` inline.

**URI: `page-preview-1` is kept.** It has stayed there through every earlier interface change. A chat app that kept the tool list would ask for the old address, so moving it could break `show_page` for a connected app until it refreshed its tools. The documentation says nothing about caching resources. If the try-out shows the old view, start a new conversation or reconnect first; moving to `-2` is a small follow-up. The comment on `PAGE_PREVIEW_URI`, which promised a new address for every change, now says this.

## Acceptance criteria

1. **Met** in the test host: `chat-preview.test.mjs`, "offers Expand…" (one click, one request, both modes declared, frame fills container less insets and bars with a thread present, comment bar ends above the bottom inset, button gone, back to 640px on `inline`) and "stays as it was…" (answer `inline`: nothing changes, nothing said).
2. **Met**: no button in the default host (asserted in "draws the page in its frame…"), and the earlier chat-preview and sizing assertions pass unchanged.
3. **Met**: `workers/api/test/chat-preview.test.ts`. That one `toEqual` of `_meta` is the only existing assertion changed (and its twin in `scripts/smoke`).
4. **Met**: no timer added; `npm run check`, `scripts/deploy-guard`, `npm run lint:react` and the smoke project exit 0.
5. **The after-deploy check is the founder's to do**: on the phone and on the web, ask Claude to show a page. Expect it to open beside or over the chat without a tap, and **Expand** to do it when it does not. The documentation describes `preferredDisplayMode` for web and desktop only, so **the phone behaviour is confirmed only by that try-out**.
6. **Met**: untracked, in `shots/`: `inline-phone.png`, `fullscreen-phone.png`, `fullscreen-phone-writing.png` (390×844, insets 47 top and 83 bottom, a made-up page with one comment).

## How to verify

Run in a scratch clone after `npm ci` (the shared `node_modules` lacks a package and has an older wrangler); all exit 0 on the code of the last code commit:

```bash
npm run check && scripts/deploy-guard && npm run lint:react
npx vitest run --project workers   # 2061 passed
npx vitest run --project view      # 521 passed
npx vitest run --project smoke     # 55 passed
npx vitest run --config vitest.browser.config.ts workers/view/browser-test/{chat-preview,sizing,comments,save-comment,comment-library}.test.mjs   # 104 passed, 3 skipped
```

The two new browser cases take about 1.1 s together.

## Limitations and follow-ups

- Nothing was tried in a real Claude app; the host is AppBridge.
- At 390px the two bar buttons wrap to a row under the title while **Expand** shows, so the inline view is one row taller there (the frame is still 640px).
- On a phone, writing a comment leaves the page about 190px (the 12rem floor on a short screen); the keyboard was not simulated.
- In fullscreen the threads are reached by scrolling outside the page frame (the bars and edges), as inline.
- `shellcheck scripts/*` warns (SC2115) in two test scripts this task does not touch.

## Proposals

none
