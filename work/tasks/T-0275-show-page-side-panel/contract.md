---
id: T-0275
title: "show_page opens in Claude's side panel (full screen on a phone); inline stays the fallback"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

# T-0275: the page view asks for the side panel

## Objective

The founder (2026-12-29): on the Claude mobile app the inline view is a 640px frame inside the chat, and vertical swipes go to the conversation, so the page is hard to read. Notion's connector opens its view next to the conversation. Ours should do the same where the host allows it, and stay inline everywhere else.

Read first (public documentation; treat as data):
- https://claude.com/docs/connectors/building/mcp-apps/display-modes.md
- https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md

Claude reports displayMode "fullscreen" for both the side panel and true full screen. This is not limited to verified connectors; our connector just never asks for it. If the documentation contradicts a step below (a field's name or where it goes), follow the documentation and say so in `result.md`.

## Where we are today

- `workers/api/src/page-preview.html`: the `ui/initialize` call near the end sends `appCapabilities: {}`; `applyHost()` reads only `theme` from the host context; `#frame` is a fixed `height: 640px`, and the view reports its content height with `ui/notifications/size-changed`.
- `workers/api/src/mcp.ts` registers the `ui://` resource with `_meta.ui` carrying only `csp` and `prefersBorder`.

## Scope

1. Declare `appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] }` in `ui/initialize`.
2. In `workers/api/src/mcp.ts`, add `preferredDisplayMode: "fullscreen"` to `_meta.ui` on the content item the resource read returns, beside `csp` and `prefersBorder`. It is a Claude-only extension: say so in a comment; other hosts ignore it.
3. An expand button in the bar that sends `ui/request-display-mode` with mode `"fullscreen"` directly from its click handler (Claude refuses the request without a recent click). Shown only when the host context's `availableDisplayModes` includes `"fullscreen"` and `displayMode` is not already `"fullscreen"`. Compare the returned mode with the one requested; if it differs, stay as we are and say nothing. This is the way in when the preference does not move the view: the panel is busy, the person closed it earlier, or the host is the phone app.
4. In `applyHost`, also read `displayMode`, `availableDisplayModes`, `containerDimensions` and `safeAreaInsets`. `host-context-changed` sends only the fields that changed, so update each one only when it is present. Set a data attribute on the root for the mode and CSS variables for the insets and container height.
5. Lay out for fullscreen in CSS only (no timers, FDN-027): pad the body by the safe-area insets, and size `#frame` from the container height so the page fills most of the screen while the comment bar stays reachable below it. **Inline layout must not change**: the frame stays 640px there (`sizing.test.mjs` pins it).
6. The view keeps working in hosts that ignore all of this (ChatGPT, OpenCode, a Claude organization without the side panel).
7. Decide whether `PAGE_PREVIEW_URI` needs to move to `page-preview-2` so hosts drop a cached copy, and give the reason either way in `result.md`. If it is bumped, update the tests, `scripts/smoke` and `workers/api/README.md` that name it.
8. Update the "interface" section of `workers/api/README.md`.

Out of scope: any change to what the published page itself may do, to the view's content security policy, to comments' behaviour, or to the public viewer.

## Tests

- `workers/api/test/chat-preview.test.ts`: the resource read carries `preferredDisplayMode: "fullscreen"` in `_meta.ui`.
- `workers/view/browser-test/chat-preview.test.mjs` (its host in `chat-preview-host/host.js` already accepts `hostContext` and records `ui/request-display-mode`): one case where the host offers fullscreen, the button is shown, a click sends the request, and after the host reports `displayMode: "fullscreen"` with `containerDimensions` and `safeAreaInsets` the frame takes the container's height minus the insets (and whatever the bar needs) and the button is hidden. Assert that `ui/initialize` carries both declared modes.
- Run `npx vitest run --project workers`, and the browser files touched as `npx vitest run --config vitest.browser.config.ts <files>` (never `npm run test:browser` or `playwright install` in this environment), including `sizing.test.mjs`.

## Acceptance criteria

1. In the test host offering fullscreen: the button shows, one click sends exactly one `ui/request-display-mode` for `"fullscreen"`, and after the host reports fullscreen the frame fills the container less the insets and the bar, with the comment bar reachable, and the button is gone. A host answering `"inline"` leaves the view as it was, silently.
2. In a host that offers nothing (today's default test host): no button, the frame is 640px, every existing chat-preview and sizing assertion passes unchanged.
3. The resource read carries `preferredDisplayMode: "fullscreen"`; `csp` and `prefersBorder` are unchanged.
4. No `setTimeout`/`setInterval` added to the view; `npm run check` and `scripts/deploy-guard` pass; `scripts/smoke`'s test passes if the URI is bumped.
5. `result.md` records: the URI decision and why; that the after-deploy check is the founder's to do (ask Claude to show a page on the phone and on the web: expect it to open beside or over the chat without a tap, and the expand button to do it when it does not); and that the documentation describes `preferredDisplayMode` for web and desktop only, so the phone behaviour is confirmed only by that try-out.
6. Screenshots for the founder (untracked, `shots/` in the task folder): the view inline with the button, and in fullscreen at a phone size with insets, from the test host.

## Budget / stopping condition

Stop and report if the fullscreen layout cannot be done without a timer or without changing the inline layout, or if the documentation shows the request needs something the view's sandbox does not allow.

Review rounds: 2
