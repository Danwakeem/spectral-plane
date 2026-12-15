---
id: R-0015
task: T-0087
title: Pages in the chat, as an MCP App (see, comment on and edit a page inside Claude, ChatGPT and OpenCode)
author: architect
date: 2026-12-15
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
---

# R-0015 Pages in the chat

**The answer in short.**

- **Yes, it can be done, with no new charge and no change to the viewer's headers.** The MCP Apps extension (spec `2026-01-26`, "Stable") lets a tool point at an HTML "interface" that the chat app draws in a sandboxed frame under the tool call. The interface can call our tools through the chat app and send a message into the chat. Claude (web, Desktop, mobile apps), ChatGPT and, since 8 December, OpenCode's desktop app draw these interfaces **[read, sources in §11]**. Claude Code and other terminals do not; they keep getting text **[read]**.
- **How the page gets into the frame (recommended: way B).** Our interface asks our server, through the chat app, for the page's HTML and shows it in **a frame of its own inside the interface, with `sandbox="allow-scripts"` and nothing else**, carrying the viewer's own policy as its first line. The page then runs in an opaque origin, cannot read the interface or the chat, cannot call tools or speak in the chat, and is held to both the chat app's policy and ours. I built this and ran it in Chromium against the official host half of the MCP Apps SDK, in both shapes hosts use (a sandbox proxy like Claude's; one opaque frame like OpenCode's): **51 of 51 checks pass** (§9). Framing `speck.page` itself (way A) would change the viewer's `frame-ancestors` and is **not available to custom connectors in Claude** for most organisations **[read]**; a picture (way C) needs a renderer we do not have.
- **Comment and edit.** First version: **pick a part of the page, write a note, press Send**: the note goes into the chat as the person's message, naming the page, its version and the part, for the agent to act on. Nothing new is stored. Claude asks the person to allow it or puts it in their message box **[read]**; ChatGPT accepts `ui/message` **[read]**; **OpenCode refuses it today** (it shows the text to copy instead) **[read in its source]**. Versions and "restore" use the tools we have (`get_artifact`, `revise_artifact` with `fromVersion`), with the `version` check we have. **Editing text in place** works in the prototype (a stale edit is refused as a conflict, §9), but should wait for a small server-side "replace this exact text" capability so the interface never rewrites the whole document (§6.3).
- **Boundaries.** Publish keys: the interface never sees a key or token; its tool calls go through the chat app's own connection (OAuth grant or the key in the client's config) **[read: spec; read: OpenCode source; inferred for Claude and ChatGPT]**. Take-down: the HTML is fetched live each time the interface draws and is refused once the link is taken down or the account suspended, so take-down and suspension reach the chat on the next draw; nothing of the page is written into the conversation. What the viewer serves: unchanged, not one header moves.
- **The founder's claim about OpenCode is true, with three qualifiers** **[read: PR anomalyco/opencode#68890, #69209 and the code at merge commit `1eac5b2`]**: support landed in **v2.5.0** (merged 2026-12-08), **desktop only**, **behind an experimental switch that is off in releases** (Settings → Experimental → MCP Apps, or `experimental.mcp_apps`), and it **turns down `ui/message` and `ui/update-model-context`**, so an interface cannot put words in the chat there. Issue #10884 itself was closed "as completed" by that PR; no maintainer comment in the thread states the status **[read]**.

**Decisions for you** (details in §10):

| | Decision | Options | Recommended |
| --- | --- | --- | --- |
| **P1** | Build "pages in the chat" at all | (a) yes, the three tasks of §8, behind one flag; (b) not now | **(a)** |
| **P2** | How the page gets into the frame | (a) the chat frames `speck.page/a/…` (changes `frame-ancestors`); (b) our interface shows the HTML in its own sandboxed frame; (c) a picture | **(b)** |
| **P3** | Do a page's scripts run in the chat? | (a) yes, as on `speck.page`, under the same policy; (b) no, a still preview | **(a)**; picking a part needs it |
| **P4** | Comments | (a) chat messages only, nothing stored; (b) stored on the page (new capability, table, limits, take-down) | **(a)** now; (b) only if you miss them |
| **P5** | Edits from the interface | (a) later, through a new exact "replace this text" capability; (b) never, only by asking the agent; (c) now, by rewriting the document in the browser | **(a)** |
| **P6** | Who sees a preview | (a) the page's owner (and the founder's reach), only while the link is live; (b) the owner, even when taken down | **(a)** |

The reply you can type: **"P1 a. P2 b. P3 a. P4 a. P5 a. P6 a."**

Code is cited at commit `576ddf6`. Outside facts are marked **[read: source, 2026-12-15]**, **[inferred]** or **[tried]** (run by me, here, §9). What I could not read or try is in §12.

## 1. What MCP Apps is, in plain words

An MCP server already answers `tools/list`, `tools/call` and `resources/read`. MCP Apps adds four conventions on top **[read: spec 2026-01-26, `specification/2026-01-26/apps.mdx` in github.com/modelcontextprotocol/ext-apps]**:

1. **An interface is a resource.** Its address starts `ui://`, its type is exactly `text/html;profile=mcp-app`, and its content is one HTML document.
2. **A tool points at it** with `_meta.ui.resourceUri` in `tools/list`. When the model calls the tool, a chat app that knows the extension reads the resource and draws it under the call. `_meta.ui.visibility` is `["model"]`, `["app"]` or both (the default): a tool marked only `"app"` is hidden from the model, and a host must refuse an interface's call to a tool without `"app"`.
3. **The interface talks to the chat app** by JSON-RPC over `postMessage`. The chat app sends it the tool's input (`ui/notifications/tool-input`) and result (`…/tool-result`), theme and size changes, and `ui/resource-teardown`. The interface may ask the chat app to: **call a tool** on the same server (`tools/call`), **read a resource** (`resources/read`), **put a message in the chat** (`ui/message`, as `role: "user"`; the host may ask for consent), **replace what the model is told about the view** (`ui/update-model-context`), **open a link** (`ui/open-link`), **change display mode** (`inline`, `fullscreen`, `pip`), and report its size (`ui/notifications/size-changed`). The draft adds `ui/download-file` **[read: `specification/draft/apps.mdx`]**.
4. **A sandbox and a policy.** A web host must draw the interface in a frame on **another origin than its own** (a "sandbox proxy"), and build its Content-Security-Policy from what the resource declares in `_meta.ui.csp`: `connectDomains` (fetch, XHR, WebSocket), `resourceDomains` (scripts, styles, images, fonts, media), `frameDomains` (nested frames), `baseUriDomains`. Undeclared means closed: the draft's default is `default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; object-src 'none'; connect-src 'none'`, with `frame-src 'none'` and `base-uri 'self'` **[read: draft]**. `_meta.ui.permissions` asks for camera, microphone, geolocation or clipboard write; `_meta.ui.domain` asks for a fixed sandbox origin, in a host-specific format.

Servers "should offer text-only fallbacks and return meaningful `content` alongside UI metadata" **[read: spec]**: a tool's answer is still an ordinary MCP answer.

**A stateless server is enough.** `resources/read` is an ordinary request; it needs no session. Our server builds a fresh `McpServer` per request (`workers/api/src/mcp.ts`, `createMcpHandler`), and the prototype, built the same way on `@modelcontextprotocol/server` 2.4.0 (the version we ship), answered `tools/list`, `resources/read` and `tools/call` without `initialize` or a session id **[tried, §9]**. Claude's own quickstart server is stateless too ("`sessionIdGenerator: undefined`") **[read: claude.com/docs/connectors/building/mcp-apps/quickstart]**. No server capability needs declaring: the quickstart declares none **[read]**.

## 2. What each chat app draws today

| Chat app | Draws interfaces? | Can the interface call our tools? | `ui/message` (a note into the chat) | Nested frame of another site (`frameDomains`) | Sandbox origin |
| --- | --- | --- | --- | --- | --- |
| **Claude on the web and Claude Desktop** | Yes, also for a **custom connector** added by URL ("Host this server and add it as a custom connector … ask Claude to roll dice") **[read: quickstart]**. "Interactive connectors are available for all users on Claude, Cowork, Claude Desktop, and Claude for iOS/Android" **[read: support.claude.com article 13454812]** | Yes (`app.callServerTool`) **[read: getting-started, embedded-sites]** | Yes. "Claude acts on a message only with the user's agreement": it asks, or "places the text in your message box". At most 8,000 characters; send on a click, not on load **[read: send-messages]** | **Custom connectors: "available to a limited set of organizations, and not in every conversation"**; a Community directory listing: blocked; Verified listing: only origins the listing allows **[read: embedded-sites]** | `<first 32 hex of SHA-256 of the server URL>.claudemcpcontent.com` when `ui.domain` is set; otherwise one per conversation **[read: getting-started]** |
| **Claude mobile apps** | Inline cards, per the line above **[read]**; the side panel and full screen "aren't available on Claude Mobile yet" **[read: same article]** | As above **[inferred]** | As above **[inferred]** | As above **[inferred]** | As above |
| **Claude Code** | **No.** "Claude Code calls the tool as text and doesn't render the UI." When a tool returns `structuredContent`, Claude Code's model receives that JSON rather than the `content` text **[read: quickstart]** | n/a | n/a | n/a | n/a |
| **ChatGPT** | "ChatGPT implements the open MCP Apps standard for UI returned by an MCP server"; the resource type `text/html;profile=mcp-app`, `_meta.ui.resourceUri` **[read: developers.openai.com/apps-sdk/mcp-apps-in-chatgpt]**. A custom MCP server is added from Plugins → "+" → "Add custom MCP server", and "If the server returns optional UI, test both the component and the model-readable result" **[read: developers.openai.com/apps-sdk/deploy/connect-chatgpt]**. Which plans, and whether developer mode is needed: **not read** | Yes (`tools/call`) **[read]** | Yes (`ui/message`, and `ui/update-model-context`) **[read]** | "Nested frames are blocked by default"; `frameDomains` allowed for the server's own registrable domain but needs a justification and "can require additional review" for a published plugin **[read]** | `https://mcp-endpoint-<first 32 hex of SHA-256 of the server URL>.web-sandbox.oaiusercontent.com` **[read]** |
| **OpenCode desktop** | **Yes since v2.5.0, behind an experimental switch that is off in releases** ("MCP Apps are off in releases"); Settings → Experimental → MCP Apps writes `experimental.mcp_apps`; `OPENCODE_FLAGS=mcp_apps` also works **[read: PR #68890, #69209]**. Desktop only: "the web app's CSP … blocks the view's inline scripts"; the TUI, `opencode run` and the web app get the text **[read: PR #68890]** | Yes, through "the same permission check as the model's calls"; app-only tools hidden from the model **[read: PR #68890]** | **No.** "OpenCode does not accept this from MCP Apps yet" for `ui/message` and `ui/update-model-context` **[read: `packages/session-ui/src/tools/mcp-app.ts` at `1eac5b2`]** | Only declared origins (`frame-src` from `frameDomains`, else `'none'`) **[read: same file]**. Its frame is opaque (below), so a site's `frame-ancestors` could not name it **[inferred]** | None: the interface is a `srcdoc` frame with `sandbox="allow-scripts allow-forms"`, "an opaque origin"; inline only, no full screen **[read: `mcp-app-view.tsx`, `mcp-app.ts`]** |

**OpenCode, the issue the founder named** (github.com/anomalyco/opencode/issues/10884, read 2026-12-15): "[FEATURE]: Add Support for MCP Apps in the desktop app", opened 2026-01-27, about 62 reactions, **closed as completed on 2026-12-08 by PR #68890**. In the thread no maintainer states a status; a bot said on 2026-10-29 that "The current v2 code doesn't support this yet", and a user reported on 2026-12-06 that interfaces "come back as text only" in OpenCode desktop, two days before the PR merged. Follow-ups: #69209 (the settings switch, merged), #69264 (views inside Code Mode), #69269 (side panel), and issue #69409 (a blank view because the frame blocks cookies and IndexedDB; our interface uses neither) **[read]**. **Which parts of the extension it implements** **[read: PR #68890 and the code]**: `ui://` resources, `ui/initialize`, tool input and result, `tools/call`, `resources/read`, `ui/open-link`, size and theme changes, teardown, app-only visibility, the policy built from `_meta.ui.csp`. **Not:** `ui/message`, `ui/update-model-context`, full screen and picture-in-picture, streaming partial input.

## 3. Three ways to get the page into the frame

The interface is our code, written by us. The page inside it is **untrusted HTML written by an agent**. Three rules must hold whatever we choose: the page must never **call our tools through the bridge**, **read the editing interface**, or **send messages to the chat as the person**.

### Way A: the chat app frames `https://speck.page/a/<linkId>`

The interface declares `frameDomains: ["https://speck.page"]` and puts the page's link in an `<iframe>`.

- **What would have to change.** The viewer sends `frame-ancestors 'none'` on every answer (`workers/view/src/header-constants.ts`). A browser checks `frame-ancestors` against **every** frame above the page **[read: embedded-sites: "Browsers test frame-ancestors against every frame above the site"]**, so it would have to become, for Claude, `https://claude.ai https://<hash>.claudemcpcontent.com` (one hash per server address we publish: `app.speck.page/mcp` and the workers.dev one), and for ChatGPT `https://chatgpt.com https://mcp-endpoint-<hash>.web-sandbox.oaiusercontent.com` **[inferred from the two docs; ChatGPT's top origin not read]**. OpenCode's interface frame is opaque, which no `frame-ancestors` source can name, so A **cannot work in OpenCode** **[inferred]**.
- **What it opens.** Every page on `speck.page` becomes framable by those origins, **including through any other connector's interface in the same chat app** if a wildcard slipped in ("If you list a wildcard such as `https://*.claudemcpcontent.com`, the MCP Apps of other connectors can frame your site" **[read]**). A framed page can be overlaid and its `/s/` guest writes clicked through (clickjacking), which `frame-ancestors 'none'` prevents today. It is a change to one of the three boundaries, the viewer's fixed header set, which is "never behind a feature flag" and must change in tests, smoke and code together.
- **Does it even load?** In Claude, **not for a custom connector** in most organisations (§2), and our connector is a custom one; a directory listing would need Verified status. ChatGPT needs a justification and review for nested frames. So A fails the founder's first test, Claude, today.
- **The three rules.** Hold well: the page keeps its own origin `null` sandbox and our whole policy, and it is a different window from the interface, so the bridges ignore it (below).
- **Take-down:** live, as today. **Verdict: no.**

### Way B (recommended): our interface shows the HTML in its own sandboxed frame

The interface asks our server for the page's HTML through the chat app (an app-only tool, §5), then sets it as the `srcdoc` of an `<iframe sandbox="allow-scripts">` inside itself. Two lines go first in that document: `<base href="https://speck.page/">`, so the page's own root-relative addresses (`/_sdk/…`, `/i/…`) reach the viewer, and **the viewer's own policy as a `<meta http-equiv="Content-Security-Policy">`** (everything in `CSP` except `sandbox` and `frame-ancestors`, which a `<meta>` cannot carry and which the `sandbox` attribute and the host do instead).

- **Where the page's script runs:** in an **opaque origin** (`self.origin` is `"null"`) because the frame has no `allow-same-origin` **[tried]**. It cannot read the interface's document or the chat's, has no storage, cannot open windows, submit forms, or navigate the top **[tried for read, storage, windows; forms and navigation by the absent sandbox flags, inferred]**.
- **What policy holds it:** both. A `srcdoc` frame inherits the interface's policy (the host's), and the `<meta>` adds ours; a browser enforces every policy at once, so the page gets the **narrower of the two** for each kind of request. In the prototype an image from `/a/…` on the viewer's origin, which the host's policy alone would allow, was blocked by ours (`img-src`) **[tried]**. The look loads through `<base>` (fonts too) when the interface declares `resourceDomains` and `baseUriDomains` of `https://speck.page` **[tried]**. A `srcdoc` frame loads even where the interface's policy is `frame-src 'none'` **[tried in Chromium 156, both host shapes]**.
- **Why the page cannot use the bridge.** Messages the page posts arrive with the page's window as `event.source`. The interface acts on protocol messages only from `window.parent` (our code, and the official SDK's `App` does the same: `connect(new PostMessageTransport(window.parent, window.parent))` ignores "message from unknown source" **[read: @modelcontextprotocol/ext-apps 2.0.4, `dist/src/app.js`]**). A page that writes to `parent.parent` or `top` reaches the proxy or the chat app, which relay or act only on the interface's own window: the reference proxy forwards only `event.source === inner.contentWindow` **[read: ext-apps `examples/basic-host/src/sandbox.ts`]**, OpenCode drops `event.source !== frame.contentWindow` **[read: `mcp-app-view.tsx` at `1eac5b2`]**, and AppBridge filters the same way **[read: `app-bridge.js`]**. In the prototype a hostile page sent `tools/call` to its parent, to the proxy and to the top, and `ui/message` to the top: **none arrived** **[tried, both shapes]**. Claude's and ChatGPT's own host code is not public; that they filter by source is **[inferred]** from the spec's design and the SDK they publish, and is one of the founder's checks (§7).
- **What the page loses compared with `speck.page`:** its address. `location` is `about:srcdoc`, so a page that finds its state at `/s/<its own link id>` gets "no state" in the chat (our tool words already tell pages to "treat a failed request as no state"), and `connect-src` is `'none'` unless the interface declares the viewer, which I do not recommend (§4). It shows the newest version, read when the interface draws.
- **What the viewer's fixed policy no longer protects, and what replaces it:** the `sandbox` directive is replaced by the frame's `sandbox` attribute (same flags); `frame-ancestors` is moot (the page is not on our origin); the rest is carried by the `<meta>`. **Nothing changes in `workers/view`.**
- **Verdict: yes.** It works in every host that draws interfaces, needs no listing or review for `frameDomains`, no header change, and keeps the page's HTML out of the model's context.

### Way C: a picture, or a simplified rendering

- **A screenshot** needs a headless browser on our side. Cloudflare's Browser Rendering is a product we do not use; its Free-plan allowance and terms I did not read today **[not read]**. A new product needs your confirmation (AP-025), and a picture cannot be commented on part by part or edited.
- **A still preview** is way B with the frame's `sandbox` empty (no scripts). It is the safest, and most pages look right without script (the chart blocks are CSS only, R-0014 §7). But the person cannot pick a part (picking runs a small script in the page's frame, §6.1). It is decision P3 (b).
- **Verdict:** keep as the fallback position of P3, not as the plan.

### The attacks considered, for way B

| The page tries to… | Result |
| --- | --- |
| call `revise_artifact` (or any tool) by posting JSON-RPC to the interface | Ignored: not from `window.parent` **[tried]** |
| post to the sandbox proxy or the chat app directly (`parent.parent`, `top`) | Dropped: not the interface's window **[tried with the reference proxy and AppBridge; read in OpenCode; inferred for Claude and ChatGPT]** |
| put words in the chat as the person (`ui/message`) | Same as above; the interface sends one only on the person's click on **Send**, outside the page's frame, and Claude asks the person to agree **[read]** |
| read the interface (its note, the page's id) or the chat | Blocked: opaque origin **[tried]** |
| forge a "pick" so the note quotes something else | **Possible** **[tried]**: the quoted text is shown to the person before they press Send, and it is only quoted text. Accepted |
| cover the interface's buttons | Cannot: it is confined to its frame's box, and the buttons are outside it **[inferred]** |
| fetch our MCP server, the API, or anything else | Blocked: `connect-src 'none'` **[tried]** |
| load images or scripts from elsewhere on `speck.page` | Only `/_sdk/` and `/i/`, by our `<meta>` **[tried for `/a/`]** |
| set its own `<base>` | Blocked by `base-uri 'none'` in our `<meta>` (it comes after ours) **[inferred from CSP; not separately tried]** |
| track that its owner opened it in a chat (beacon) | No network but `/_sdk/` and `/i/` on our own origin, which log nothing (`workers/view/README.md`, "Logging") **[inferred]** |

## 4. What the interface declares

```json
{ "uri": "ui://speck/page-preview-1", "mimeType": "text/html;profile=mcp-app", "text": "<the interface>",
  "_meta": { "ui": { "csp": { "resourceDomains": ["https://speck.page"], "baseUriDomains": ["https://speck.page"] },
                     "prefersBorder": true } } }
```

- **`resourceDomains` is the whole origin** (the spec has no paths). The host's policy then lets the interface and the page load scripts, styles and images from anywhere on `speck.page`; only `/_sdk/` serves anything a browser will run as a script or style (`/a/` and `/s/` are HTML and JSON with `nosniff`), and our `<meta>` narrows the page to `/_sdk/` and `/i/` in any case **[inferred from the header set; the `<meta>` part tried]**.
- **No `connectDomains`.** The interface needs no network of its own (its tool calls go through the chat app), and the page then gets none either. A stateful page shows "no state" (§3).
- **No `frameDomains`, no `domain`, no `permissions`.** The interface stores nothing, so it needs no fixed origin; asking for none of these avoids every review and approval path in §2.
- **A version in the address** (`…-1`), changed whenever the interface changes, in case a chat app caches resources **[inferred: I read nothing on caching]**.
- **Plain HTML and script, no framework, no build step** (AP-012): the prototype's interface is about 150 lines with a hand-written bridge of about 30 lines **[tried]**. The official `App` client bundle is 541,828 bytes (`app-with-deps.js` in 2.0.4) and would have to be inlined or served from `/_sdk/`; the hand-written bridge avoids both. Its cost is that we follow the spec ourselves; the browser test (task 1) runs it against the official host half, AppBridge, so a drift shows.

## 5. The server side

**Two tools and one resource**, in `workers/api/src/mcp.ts`, with a capability in the core (AP-009):

| Name | Visible to | Does | Answer |
| --- | --- | --- | --- |
| `show_page` | model and app | Shows a page in the chat. `{artifactId}` (or `link`, as `get_artifact`) | Text and `structuredContent`: `{artifactId, title, version, live}`. **No HTML and no link** (like `get_artifact`, only `publish_artifact` returns an address). `_meta.ui.resourceUri` points at the interface |
| `preview_page` | **app only** | The HTML the interface shows. `{artifactId}` | `{artifactId, title, version, html, policy}`; `content` is one short line, the HTML is in `structuredContent` only, so it is serialised once |
| `ui://speck/page-preview-1` | (resource) | The interface | §4 |

- **`previewArtifact` (core).** Authorises like `getArtifact`'s reader (`mayReach`: the owner, and the founder's reach), then answers **only what the viewer would show**: the current version **while its link is live and its account not suspended**; otherwise `not_found`, the same as a link that never existed. This is P6 (a). The store reads the current version and the link state in one D1 read, then the file from R2 (two subrequests). `policy` is built from the viewer's `CSP` constant (the same `workers/view/src/header-constants.ts`, imported, never copied), less `sandbox` and `frame-ancestors`, with `{sdk}`, `{state}`, `{images}` filled from `VIEW_BASE`.
- **An HTTP route too** (`GET /v1/artifacts/{id}/preview`), because both adapters answer the same way (AGENTS.md), though only the MCP adapter has an interface to use it.
- **The existing tools need no change.** Their visibility defaults to both, so the interface can already call `get_artifact` (versions) and `revise_artifact` (restore).
- **Text-only clients** (Claude Code, terminals, older clients, OpenCode with the switch off, ChatGPT or Claude where an admin disabled interactive tools) see `show_page` as one more tool answering a short JSON text (`{"artifactId":"…","title":"…","version":3,"live":true}`), and never see `preview_page` if they honour visibility. **If a client does not honour visibility, `preview_page` is simply a read of a page the caller may already read** with `read_artifact`; nothing is exposed that was not. Every other tool answers byte for byte as today.

## 6. Comment and edit, as a person would use them

### 6.1 Pick a part and leave a note (first version)

1. The interface adds a three-line script before the page's own: on a click, post `{speckPick: {text}}` (the clicked element's text, at most 300 characters) to the parent.
2. The interface shows "Selected: …" (as text, never as HTML), the person writes a note and presses **Send comment to the chat**.
3. The interface sends `ui/message` with one text block: `Comment on my page "<title>" (artifactId <id>, version <n>), on the part that reads: "<quote>". My comment: <note>` **[tried]**. Claude asks the person or fills their message box **[read]**; the agent reads it and uses `revise_artifact` as it does today.

- **Goes to:** the chat. **Stored:** nothing. **Limits:** Claude's 8,000 characters; the interface cuts the quote and the note to fit **[read]**.
- **Where `ui/message` is refused** (OpenCode today, or a host that does not list `message` in its capabilities): the interface shows the same text in a read-only field for the person to copy and paste **[inferred: OpenCode grants no clipboard permission, so we cannot copy for them]**.
- **Concurrency:** none to manage; the note names the version it was about, and the agent reads the newest.

### 6.2 Versions and going back

The interface lists the newest versions from `get_artifact` (`history`), and offers **Restore** on each: `revise_artifact {artifactId, baseVersion: <shown>, fromVersion: n}`. If the agent saved in between, the answer is `conflict` and the interface says "The page changed; reload" **[tried for the same check with an edit, §9]**. Showing an old version's HTML is **not** offered in the first version: `read_artifact` serves any version even of a taken-down page, so previewing old versions would step around P6 (a).

### 6.3 Edit text in place (later, P5)

The prototype proved the flow (pick, type the new text, save with `baseVersion`, conflict on a stale base, reload, save) **[tried]**. But it builds the new document by parsing the stored HTML in the browser and writing it out again (`DOMParser` and `outerHTML`), which **rewrites the whole page** (quoting, entities, implied tags) to change one word, and lets the interface send any HTML. The right shape is a small capability, **`replaceText({artifactId, baseVersion, find, replace})`**: the server replaces **exactly one** occurrence of `find` in the stored HTML (refused if it occurs zero or several times, or touches markup), keeps the share metadata check of `revise_artifact`, and counts against the same daily limit. The interface then sends only the two strings. A page's script could forge the pick (§3), but the person sees and confirms both strings, and the server only replaces text that is really there.

### 6.4 Stored comments (only if P4 b)

A `comments` table (page, version, quote, note, author, time), a capability pair (`addComment`, `listComments`) visible to app and model, limits (say 200 a page and 200 a day per account), deleted or hidden with the page on take-down and suspension like `/s/` slots, and its own flag. It is the only way to make comments work in OpenCode today and to keep them across chats, and it is a new kind of stored user content with its own abuse surface. **Not in the first version.**

### What the smallest first version leaves out

In-place editing; stored comments; old versions shown in the frame; live updates while open (the interface loads when drawn and on **Reload**; it does not poll, FDN-027; the agent shows the new version by calling `show_page` again, which draws a fresh interface); state in the chat; full screen.

## 7. Authorization, and how revoking reaches an open preview

- **Whose grant.** The interface holds no credential. Its `tools/call` goes to the chat app, which sends it on its own connection to our server **[read: spec, "The host may forward view requests to the server"]**: in Claude and ChatGPT that is the OAuth grant of our connector (`via: oauth`, label `user:<account id>`; this needs `spectral-oauth-connectors` on); in OpenCode it is whatever the person configured (a key in a header, or OAuth), sent from OpenCode's own process through `/api/experimental/mcp/:server/app/call` **[read: PR #68890]**. So `mayReach`, the account limits and suspension apply exactly as to the model's own calls.
- **Can a key reach the interface or the page?** No. Our answers never contain a key; the token lives in the chat app's servers or process; the page's origin is opaque and has no network to the API **[tried for the page; inferred for the chat apps' internals]**. Our API also refuses any request with an `Origin` or `Sec-Fetch-Site` header (`workers/api/README.md`, "Publish API"), so even a browser that held a key could not use it from a page.
- **Take-down and suspension:** `preview_page` answers `not_found` from the next draw or **Reload**; an interface already on screen keeps showing what it drew until then **[tried]**. Whether a chat app redraws (and so re-asks) when a conversation is reopened, I could not try; the founder's check below covers it. Nothing of the page is in the transcript: `show_page`'s answer holds no HTML **[tried]**.
- **Revoking under "Agents you allowed":** the grant's next call is refused, within about a minute (KV, `workers/api/README.md`); the interface shows the error on its next draw or **Reload**. Suspending the account is immediate (D1).

## 8. Build tasks, in order

Each task ships behind one flag, **`spectral-chat-preview`**, asked for after the caller is known (like `spectral-wait`): off, `show_page` and `preview_page` answer `not_found` "showing pages in the chat is switched off right now", and the interface shows that line. Both stay listed (as `wait_for_state` does), so `tools/list` never depends on a flag.

1. **Show a page in the chat** (`risk: boundary`: a new way the page's HTML leaves our system). `previewArtifact` in the core and store; `show_page`, `preview_page` and the resource in `mcp.ts`; the HTTP route; the interface file (plain HTML and script, the hand-written bridge, the frame, **Reload**, the `<base>` and the `<meta>`); words in `show_page`'s description ("after publishing or revising, show the page to a person who is in a chat app that draws interfaces; call it again to show a new version"); README and a smoke step. **Acceptance:** (workerd) `tools/list` has `show_page` with `_meta.ui.resourceUri` and `preview_page` with `visibility: ["app"]`; `resources/read` answers `text/html;profile=mcp-app`; `show_page` holds no HTML and no link; `preview_page` returns the current HTML for the owner and the founder, `not_found` for another account, a taken-down page, a suspended account and with the flag off; the policy equals the viewer's `CSP` less two directives; every existing tool answers as before. (Chromium) the prototype's checks of §9, moved into `workers/view/browser-test/chat-preview.test.mjs` against the local dev stack, in both host shapes, with `@modelcontextprotocol/ext-apps` added as an exact-pinned dev dependency (tests only). (Smoke) `show_page` and `preview_page` on the `e2e` page; after the take-down step, `preview_page` is `not_found`. (Size) a page of 1 MiB previews within the Free plan's CPU time, proved by a smoke step on production. **Founder steps:** confirm P1, P2, P3, P6; the flag is created off and targeted to your account; then the checks below.
2. **Comment to the chat** (`risk: standard`). The picker, the note, **Send**, the copy field where `ui/message` is refused or absent. **Acceptance (Chromium):** a click selects the part; **Send** produces exactly one `ui/message` naming title, id, version, quote and note, cut to 8,000 characters; a forged pick changes only the quoted text; a message from the page's frame never reaches the host; with a host that refuses `ui/message`, the copy field shows the same text. **Founder steps:** P4.
3. **Versions and restore** (`risk: standard`). The list from `get_artifact`, **Restore** with `fromVersion` and `baseVersion`, the conflict line. **Acceptance:** restore makes a new version; a stale base is a conflict and changes nothing; with `spectral-revise` off the interface says so.
4. **Edit text in place** (only after P5 a; `risk: standard`). `replaceText` in the core, HTTP and MCP (model and app), README, smoke; the interface's edit mode. **Acceptance:** one exact occurrence is replaced and nothing else in the stored bytes changes; zero or several occurrences, text inside markup, a stale base and a result without share metadata are refused; the daily limit counts it.

**Your checks in the real apps** (after task 1, with the flag targeted to you; the executive publishes a **made-up** page first). Record each as pass or fail with what you saw, in the task's folder, without the page's link.

*Claude, on the web and in Claude Desktop:*
1. Make sure the connector `https://app.speck.page/mcp` is added and allowed (Settings → Connectors; it needs `spectral-oauth-connectors` on).
2. In a new chat: "Show me my page <title> here." **Pass:** the page appears under the tool call, in our look, and Claude's reply does not quote its HTML.
3. Open the browser's (or Desktop's) developer console. **Pass:** no `Content Security Policy` errors from our interface except ones naming `connect-src` from a stateful page; note any `[mcp-ext-apps-host]` line.
4. Click a paragraph, type "Make this shorter", press **Send comment to the chat**. **Pass:** Claude asks to allow the message or puts it in your message box, and the text names the page, its version and the paragraph.
5. Ask Claude to take the page down, then press **Reload** in the view. **Pass:** "This page is not available"; then reload the whole browser tab. **Pass:** the view does not show the page.
6. On Keys → "Agents you allowed", revoke Claude, wait two minutes, press **Reload**. **Pass:** an error, not the page. Allow it again afterwards.
7. On the Claude app on your phone, open the same chat. **Record** whether the view appears.

*ChatGPT:* add `https://app.speck.page/mcp` under Plugins → "+" → "Add custom MCP server" with its sign-in, then steps 2 to 6. **Record** which plan you are on and whether ChatGPT asked you to turn on a developer mode.

*OpenCode desktop:* update to 2.5.0 or later; Settings → Experimental → **MCP Apps** on; with our server in your configuration, step 2. **Pass:** the view appears. Step 4: **Pass:** the view shows the comment in a field to copy (OpenCode refuses messages from interfaces).

*Claude Code:* ask it to show the page. **Pass:** a short text answer, nothing else changes.

## 9. What I tried (the prototype)

`work/tasks/T-0087-mcp-app-design/prototype/` (run: `npm ci`, then `node work/tasks/T-0087-mcp-app-design/prototype/run.mjs`; output in `run-output.txt`):

- `worker.mjs`: a scratch Worker, run in workerd by `wrangler dev --local` (never deployed), on the same `@modelcontextprotocol/server` 2.4.0 and the same stateless `createMcpHandler` as `mcp.ts`: `show_page`, the app-only `page_html` (the stand-in for `preview_page`), a `revise_page` with the `baseVersion` check, a `take_down_page`, and the resource.
- `view.html`: the interface (§4, §6), plain HTML and script.
- `sample-page.html`: a hostile page: it posts `tools/call` to its parent and to the proxy, `ui/message` to the top, a forged pick, tries to read the interface and the top, storage, a pop-up, a fetch of the MCP server and of the viewer, and an image from `/a/`.
- `host/host.js`, `host/sandbox.js`, `run.mjs`: a test host built on **AppBridge** from `@modelcontextprotocol/ext-apps` **2.0.4** (from npm), in two shapes: **proxy** (the host page on `localhost:8801`, a sandbox proxy on `127.0.0.1:8802` like the reference host, the interface inside it) and **direct** (OpenCode's shape: the interface in an opaque `srcdoc` frame with a `<meta>` policy). The host refuses tool calls without `"app"` visibility. A stand-in on `127.0.0.1:8803` serves the real `@speck/look@0.2.0` files.

**Result: 51 of 51 checks pass in Chromium 156** (both shapes): the app-only tool is hidden from the model; `show_page` answers in text with no HTML; `resources/read` works with no session; the page renders in the nested frame with the look; its origin is `null`; it cannot read the interface or the top, has no storage, no pop-up, no fetch; the viewer's policy holds inside (`/a/` image blocked); the host received only the interface's own `page_html` call and no message from the page; the proxy dropped the page's message; a pick can be forged; a click selects a part and **Send** delivers one `ui/message` naming page, version and part; the agent's save makes version 2 and the person's stale edit is refused as a conflict; after **Reload** the edit saves version 3 and keeps the agent's change; after take-down, the open view still shows the page until **Reload**, then shows "taken down".

**Also measured:** `JSON.stringify` and `JSON.parse` of a result holding 1 MiB of text take about 6.3 ms in Node on this machine **[tried]**; the Free plan gives 10 ms of CPU per request (R-0014 §3). Serialising the HTML once (§5) matters; the smoke step in task 1 proves the real number.

**Not tried:** any real chat app (this sandbox cannot sign in to Claude or reach chatgpt.com, and OpenCode desktop is a desktop app); mobile; Firefox and Safari; a control run without our `<meta>` (that the host policy alone would let the `/a/` image load is **[inferred]** from its `img-src`).

## 10. Decisions for you

- **P1, build it.** (a) Four tasks (§8), the first three about a day of agent work each **[inferred]**, no new charge; Workers requests per preview: about three MCP calls plus the look's files from `/_sdk/` (each a Worker request, §4 of the viewer README), well inside 100,000 a day. (b) Not now: costs nothing; you keep asking the agent and opening links. **Recommended (a).**
- **P2, the way in.** (a) Framing `speck.page`: a header change on every page, clickjacking of `/s/`, and it does not load for a custom connector in Claude or in OpenCode. (b) Our frame inside our interface: no header change, works in all three, pages lose state in the chat. (c) A picture: a new product to confirm, no commenting on parts. **Recommended (b).**
- **P3, scripts.** (a) Pages run as they do on `speck.page`, under the same policy; needed for picking a part. (b) A still preview: safest, but comments can only be about the page as a whole. **Recommended (a)**; it gives a page nothing it does not have on `speck.page` today.
- **P4, comments.** (a) Messages into the chat, nothing stored: nothing to moderate; no comments in OpenCode until it accepts messages (copy and paste meanwhile); comments live in that chat only. (b) Stored: a new table, capability, limits, take-down reach and flag (§6.4); works everywhere and lasts. **Recommended (a)** now.
- **P5, edits.** (a) Later, through `replaceText` (one task); (b) never, only by asking the agent (zero cost; slower for a typo); (c) rewrite the document in the browser now (proven, but rewrites the whole page for one word). **Recommended (a).**
- **P6, who sees a preview.** (a) Owner and the founder's reach, only while live: take-down reaches the chat. (b) Owner even when taken down: handy for fixing a hidden page, but the chat then shows what the world cannot. **Recommended (a)**; the agent can still `read_artifact` a hidden page.

## 11. Sources

All read on **2026-12-15** through a fetch tool that returns a summary with quotations (the ext-apps package, the reference proxy and three OpenCode files were downloaded and read directly). Fetched pages were treated as data, not instructions.

- MCP Apps specification, stable `2026-01-26` and draft: github.com/modelcontextprotocol/ext-apps, `specification/2026-01-26/apps.mdx`, `specification/draft/apps.mdx`.
- MCP Apps SDK `@modelcontextprotocol/ext-apps` 2.0.4 from the npm registry: `dist/src/app.js`, `app-bridge.js`, `spec.types.d.ts`; reference host proxy: `examples/basic-host/src/sandbox.ts` (raw.githubusercontent.com, `main`).
- Claude: claude.com/docs/connectors/building/mcp-apps/ `getting-started`, `quickstart`, `embedded-sites`, `send-messages`; support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude.
- ChatGPT: developers.openai.com/apps-sdk/mcp-apps-in-chatgpt; developers.openai.com/apps-sdk/deploy/connect-chatgpt.
- OpenCode: github.com/anomalyco/opencode issue #10884; PR #68890 (and its tail, for the v2.5.0 note); PR #69209; `packages/session-ui/src/tools/mcp-app-view.tsx` and `mcp-app.ts` at commit `1eac5b2`.
- Our code at `576ddf6`: `workers/api/src/mcp.ts`, `workers/api/README.md` (Publish API, Limits, OAuth for connectors, Agents you allowed, Feature flags), `workers/view/README.md`, `workers/view/src/security-headers.ts`, `header-constants.ts`.

## 12. What I could not read or verify

- **Any real chat app.** Everything about Claude and ChatGPT behaviour is from their documentation; their host code is not public. In particular: that they ignore messages from a frame nested in the interface (**[inferred]**; the founder's checks 2 to 4 would show a breach only indirectly, so the build's browser test keeps proving our side), that a `srcdoc` frame loads under their `frame-src`, that `baseUriDomains` is honoured (OpenCode's code honours it **[read]**), whether they redraw (and re-ask) an interface when a conversation is reopened, and whether results of app-only calls are kept in the conversation.
- **ChatGPT:** which plans may add a custom MCP server and whether a developer mode is needed; whether it honours `visibility: ["app"]` (it says it implements the standard); its top-level origin.
- **Claude:** whether custom connectors draw interfaces for every plan (the docs say "all users" for interactive connectors and show custom connectors rendering, but do not say "every plan"); mobile behaviour beyond inline cards.
- **OpenCode:** whether a release after 2.5.0 turned the switch on by default (the PR thread mentions "default-on for dev builds"); I read the code at the merge commit, not at the latest release.
- **Cloudflare Browser Rendering** (way C): not read today.
- **CPU time** of a 1 MiB preview on the Free plan: measured only in Node (§9).
