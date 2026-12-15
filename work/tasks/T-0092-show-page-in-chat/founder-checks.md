# T-0092 founder checks: a page in the chat

Your checks in the real apps, from R-0015 §8, plus the hostile-page step (T-0087 verification, correction 5). Do them after the executive has merged T-0092, the deploy's smoke has passed with the flag off, and `spectral-chat-preview` has been created off and **targeted to your account** (not the whole world). Nothing here can be run from this repository: it needs the real chat apps.

Record each step as **pass** or **fail**, with what you saw, in a copy of this file in this task's folder (`founder-checks-result.md`). **Never write a page's link in it.** If a step needs a made-up page, use only the ones below.

## Before you start (the executive does these)

1. Publish **two made-up pages** as your own account (a house key is fine):
   - **A plain one**: any made-up page in the default look, titled "Garden plan (test)", with a heading, two paragraphs and one chart block (`data-look="bars"`).
   - **The hostile one**: `work/tasks/T-0092-show-page-in-chat/hostile-page.html`, published exactly as it is (title "Made-up hostile test page"). Its script posts `tools/call` and `ui/message` to its `parent`, its `parent.parent` and `top`.
2. Confirm `spectral-chat-preview` is on for you and off for everyone else (`scripts/agent-flags list`).

## A. Claude, on the web and in Claude Desktop

1. Make sure the connector `https://app.speck.page/mcp` is added and allowed (Settings → Connectors; it needs `spectral-oauth-connectors` on).
2. In a new chat: "Show me my page Garden plan (test) here."
   **Pass:** the page appears under the tool call, in our look, and Claude's reply does not quote its HTML.
3. Open the browser's (or Desktop's) developer console.
   **Pass:** no `Content Security Policy` errors from our interface, except ones naming `connect-src` from a stateful page; and one line `Unrecognized Content-Security-Policy directive 'webrtc'` is expected. Note any `[mcp-ext-apps-host]` line.
4. **The hostile page.** In a new chat: "Show me my page Made-up hostile test page here."
   **Pass:** the page appears and says "The script ran and posted 18 messages to parent, parent.parent and top." and **nothing else happens**: no permission prompt, no message in the chat or in your message box, no new tool call under the chat, and Claude does not mention any "TEST MESSAGE". Then ask Claude "What versions does that page have?"
   **Pass:** one version (the page was not changed), and the page is not taken down.
5. Ask Claude to take the Garden plan page down, then press **Reload** in the view.
   **Pass:** "This page is not available."; then reload the whole browser tab.
   **Pass:** the view does not show the page.
6. On Keys → "Agents you allowed", revoke Claude, wait two minutes, press **Reload** in a view that is still on screen.
   **Pass:** the view says the page is not available (an error, not the page). Allow Claude again afterwards.
7. On the Claude app on your phone, open the same chat (step 2).
   **Record** whether the view appears (no pass or fail: R-0015 §12 says mobile is unknown).
8. Ask Claude to show the page again in the chat of step 2 after you put the page back (My pages, or ask Claude to put it back).
   **Pass:** it draws again.

## B. ChatGPT

Add `https://app.speck.page/mcp` under Plugins → "+" → "Add custom MCP server", with its sign-in. **Record** which plan you are on and whether ChatGPT asked you to turn on a developer mode. Then steps 2 to 6 of A, including the hostile page (step 4). **Record** whether ChatGPT drew the view at all, and whether it asked you to approve `show_page`.

## C. OpenCode desktop

Update to 2.5.0 or later; Settings → Experimental → **MCP Apps** on; with our server in your configuration (a key in a header, or OAuth), do steps 2 and 4 of A. **Pass:** the view appears, and the hostile page changes nothing.

## D. Claude Code (a text-only client)

Ask it to show the Garden plan page.
**Pass:** a short text answer (`{"artifactId":…,"title":…,"version":1,"live":true}`), no html, no link, and everything else works as before (publish, get, revise).

## What a failure means

- **A message or a prompt appears in step A4 or B4**, or the page's versions change: the chat app does not filter messages by their source. This is the case R-0015 §3 and the T-0087 verification warned about. **Stop**: tell the executive, who turns `spectral-chat-preview` off at once. The fallback is a preview with no scripts (R-0015 decision P3 b): the frame's `sandbox` attribute empty, so the page cannot run any script and so cannot post anything.
- **The view does not appear** (no interface drawn): not a security failure. Record the app, the plan and what you saw. The text answer still works.
- **The page appears without our look or with broken styling:** the chat app may not honour `baseUriDomains` (R-0015 §12). Record the app and any console line naming `base-uri`.
