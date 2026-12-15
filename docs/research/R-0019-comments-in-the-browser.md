---
id: R-0019
task: T-0114
title: Commenting on a page in a normal browser, from the app (the page with bubbles, signed in, as "You")
author: architect
date: 2026-12-15
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0019 Comments in the browser, from the app

On 2026-12-15 you asked: "We should also have a way to add comments on the site when in a typical browser." You then said who and where: **only the owner, signed in**. "You open your page from the app in a commenting view (the page with bubbles, as in the chat view) and comment as 'You'. No change to what the public link serves."

Today the page with bubbles exists only inside chat apps (`workers/api/src/page-preview.html`). R-0016 §6.3 designed only a list for the app, and left showing the page there for a later decision, because it puts an untrusted page on the origin that holds your session. This study settles how to show it safely, and gives the build tasks.

**The answer in short.**

- **Draw the page in a sandboxed frame on the app's own origin, from a new frame address that the app serves.** The address is `GET /_frame/pages/<artifactId>?v=<version>`. The sandbox is in the answer's own policy header, so the page always runs in an opaque origin, even if someone opens the address alone. The address answers only to a frame of the app itself (`Sec-Fetch-Dest: iframe`, `Sec-Fetch-Site: same-origin`), only to your session, and only for your own live page. **[tried: a prototype in Chromium 156 and 158, §4]**
- **The app's page policy gains one directive and nothing else:** `frame-src https://app.speck.page/_frame/`. That directive also stops the page from moving its frame to any other site. **[tried]**
- **The obvious way does not work:** a `srcdoc` frame inside the React app takes on the app's own policy, `script-src 'self'`. That blocks every inline script, the page's and our bubble script alike. Making it work would mean `'unsafe-inline'` for the whole app. **[tried]**
- **What a hostile page can do there:** draw anything inside its own box, and move or fake its bubbles. **What it cannot do** (all tried): read the cookie, storage or the app's document, reach `/_api/` or any other address, send a beacon, open a window, move the top page, submit a form, move its frame elsewhere, get your session again by moving its frame to another frame address, or be opened or framed outside the app.
- **No change to the public viewer.** `workers/view` is untouched, byte for byte. **Take-down is unchanged.** An archived page shows its comments as a read-only list, with no page drawn. **No publish key** is anywhere near the frame or the app's JavaScript.
- **Writes are session-only `/_api/` routes that call the comment capabilities we already have, unchanged.** Thin session wrappers in the core build the principal, as `takeDownMyPage` does. Comments read `via: session` and show as "You". No new capability rule, no migration.
- **One implementation, shared (AP-003).** The picker, the finder, the anchor and the bubble script move out of `page-preview.html` into one plain-JavaScript library. The chat view, the React view and the frame address all use it.
- **Cost: $0.** No new product, resource or domain. **[inferred]**

**Decisions for you** (options and reasons in §11):

| | Decision | Options | Recommended |
| --- | --- | --- | --- |
| **E1** | Where the page is drawn | (a) a frame address on the app's origin, sandbox in its header (§4); (b) a separate sandbox host such as `frame.speck.page` (§3.3); (c) a list only, no page (§3.4) | **(a)** |
| **E2** | An archived page in the commenting view | (a) its comments as a read-only list, no page; (b) also the page, to its owner, in the app | **(a)** |
| **E3** | What replaces "Ask the agent" outside a chat | (a) "Copy request": the same words, copied, for you to paste into your agent's chat; (b) nothing: the comment is stored and you tell the agent yourself | **(a)** |
| **E4** | Layout on a phone | (a) two tabs, "Page" and "Comments (n)"; (b) the list under the page, as in the chat view | **(a)** |
| **E5** | Bubbles when the view opens | (a) shown, since you opened the view to comment; (b) hidden, as in the chat view | **(a)** |

The reply you can type: **"E1 a. E2 a. E3 a. E4 a. E5 a."**

Code is cited at commit `b8ca536` (`origin/main` plus this task's contract). Outside facts are marked **[read: source]** and were read on 2026-12-15 (§13). Things I ran are marked **[tried]**. The prototype is in `work/tasks/T-0114-browser-comments-design/prototype/`; run it with `node run.mjs` there, and its output is in `run-output.txt`. Conclusions are marked **[inferred]**. What I could not verify is in §14.

## 1. What exists

- **The chat view** (`page-preview.html`, 1,355 lines, plain script) does the following **[read]**:
  - It shows the page in `<iframe sandbox="allow-scripts">` by `srcdoc`.
  - It puts our part at byte 0 of the frame's document, ahead of the page (`compose`, lines 280 to 289): `<!DOCTYPE html><base href="https://speck.page/">`, then the viewer's policy as a `<meta>`, then `<meta name="referrer" content="no-referrer">`, then our frame script, then the look's CSS.
  - It believes messages only from its parent (the host), and from the frame only `{speckPick}` and `{speckBubble}`.
  - It computes anchors from its own `DOMParser` parse of the stored HTML (`describe`, `finderOf`). It finds threads again by `id`, then path, then text, then "same spot" (T-0105).
  - It sends the frame only paths, numbers and flags (`sendBubbles`).
  - Its frame script (`frameScript`, lines 471 to 625) draws the bubbles in a shadow root and places them from events and observers, never from a timer.
- **The policy of the page in the chat** is `previewPolicy` (`packages/core/src/preview-policy.ts`). It is built from the viewer's `CSP` constant in `workers/view/src/header-constants.ts`, imported and never copied, less `sandbox` and `frame-ancestors`. **[read]**
- **The React app** (T-0107, `workers/api/src/app-react.ts`):
  - It writes the shell at `/next/pages`, `/next/access` and `/next/account` under `shellPolicy(nonce)`: `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-…'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`.
  - Its `/_api/` routes take the session cookie, the exact `Origin`, `application/json`, at most 2,048 bytes and the form token. Answers carry no CORS header.
  - **[read]**
- **The card** shows "n open" from `openComments` (`page-card.tsx` lines 73 to 78). It has one actions menu, with Archive or Restore. **[read]**
- **The comment capabilities:**
  - `listComments` reads by `mayReach` and still works while the page is taken down.
  - `addComment` and `setCommentResolved` write by `mayActOn`, only while the page is live.
  - `credentialOf` gives `via: "session"` to a principal with no `via`, which is exactly what `personOf` builds from a session (`capabilities.ts` lines 1056 to 1060 and 2291 to 2301).
  - `toCommentView` gives a session's comment `author: {kind: "person", …}`.
  - The chat view already draws such a comment, with the badge "Signed in" (`KINDS`, line 1011).
  - **[read]**
- **`previewArtifact`** answers only what the viewer would show: the current version, while the link is live and the account is not suspended. In every other case the answer is `not_found` (lines 564 to 587). **[read]**

So the data side is done. What is missing is a safe place to draw the page, a few session routes, and the React screen.

## 2. The threat

The page is HTML and script written by an agent. In the app it sits next to the following **[read: app.ts, app-react.ts]**:

- the session cookie `__Host-session` (`HttpOnly`, `SameSite=Strict`);
- the form token, held in the React app's memory and given by `GET /_api/session`;
- the `/_api/` routes, which archive pages, revoke keys and agents, and change the account;
- the app's look, which a page could imitate to phish.

Any option must keep all four out of the page's reach, and keep the page from clickjacking the app, moving the top page, or leaving its box.

## 3. The options

### 3.1 (a) A `srcdoc` frame in the React app, as the chat view does

**What happens: the page does not run.** A `srcdoc` document takes on the policy of the page that embeds it, and the shell's `script-src 'self'` blocks every inline script in the frame. That includes our frame script, so there are no bubbles and no picking. Chromium reported "Executing inline script violates … 'script-src 'self''", and the frame never reported back. **[tried: scenario 1]** The chat view works only because the chat apps' own policies allow inline script.

**What it would take:**
- `script-src 'unsafe-inline'` and `style-src 'unsafe-inline'` on the shell. That would let any markup that ever got into the app run as script, which throws away R-0018 §5.1.
- Hashes of the page's inline scripts in the shell's policy, worked out per page. That is fragile, and it still does not cover inline style attributes.
- **[inferred]**

**What the page would reach if its scripts did run.** I ran the scenario with the shell's policy removed to see this **[tried: scenario 2]**:
- Its origin was `null`.
- `document.cookie`, `localStorage`, `parent.document` and `top.location` threw `SecurityError`.
- `window.open`, moving the top page and submitting a form were blocked by the sandbox.
- Its `fetch` to `/_api/session` and its no-cors `POST` to `/_api/pages/take-down` **did leave the browser**, with `Origin: null`, `Sec-Fetch-Site: cross-site` and **no cookie**. `SameSite=Strict` held for an opaque origin, and the `/_api/` rules would refuse `Origin: null` in any case **[read: `jsonBody`]**.
- Under the real shell policy, the inherited `connect-src 'self'` and `img-src 'self'` would *add* the app's own origin to what the page may request. **[inferred]**

**Verdict: no.** It does not work without weakening the app's policy.

### 3.2 (b) A frame of the public address `https://speck.page/a/<linkId>`

**What changes:**
- The viewer sends `frame-ancestors 'none'` on every answer (`header-constants.ts` line 24) **[read]**. It would become `frame-ancestors https://app.speck.page`, on every page or only for `Sec-Fetch-Dest: iframe`.
- Picking and bubbles need our frame script inside the page. The app cannot reach into a cross-origin frame, so **the viewer would have to add a script to the pages it serves**. It cannot tell the owner from anyone else: `speck.page` never sets a cookie (`workers/view/README.md`), so every visitor would get it.
- Both are changes to the third boundary, which you ruled out ("No change to what the public link serves").

**What it would and would not reach.**
- The page keeps the viewer's full policy (`sandbox allow-scripts`, `connect-src` only `/s/`). Like (a), it could not read the app. **[read; inferred]**
- Its state at `/s/` would work, because its address would be real. **[inferred]**
- Any page on `speck.page` would become framable by the app's origin, so a future bug in the app could overlay a page and click through its `/s/` writes. **[inferred]**

**Take-down:** an archived page has no public address, so there is nothing to frame.

**Verdict: no.**

### 3.3 (c) A dedicated sandbox origin

This is a host that holds nothing, such as `frame.speck.page`, or a separate registrable domain like the chat apps' `claudemcpcontent.com` (R-0015 §2).

**What changes:**
- A new custom domain on a Worker, made in `infra/` by CI. A subdomain of `speck.page` costs nothing **[inferred: R-0001]**. A new registrable domain is a yearly charge and needs your confirmation (AP-025).
- Auth: the session cookie is `__Host-` and host-only, so it is never sent there. The frame would get the page in one of two ways:
  - our parent window posts the HTML into a small fixed page on that host, which writes it into a `srcdoc` frame (the MCP Apps "sandbox proxy" shape); or
  - a signed, short-lived address.
- Either way it is one more host, one more fixed page and one more message protocol.

**What it buys:**
- Defence in depth if the sandbox were ever lost: a page's script would then run on a host with no session, not on the app's.
- With the sandbox kept, the page's origin is opaque in both (a2) and (c), so the page can reach the same things.
- **[inferred]**

**Verdict: not now.** It is the step up if we ever need a flag such as `allow-same-origin` in the frame, which nothing here needs.

### 3.4 (d) A list only, and the page "open beside"

This is R-0016 §6.3 as designed.
- The app shows threads, snapshots ("as recorded"), Reply, Resolve, Reopen and whole-page comments.
- "Open page" opens `speck.page/a/<linkId>` in a new tab. No page HTML is on the app's origin, and no policy changes.

**What a hostile page can do to the app:** nothing; it is not there. **What is lost:** picking a part and seeing bubbles, which is what you asked for.

**Verdict:** not the main design. It is what the view becomes for an archived page (E2 a), and the view's state while the frame loads or fails.

### 3.5 (a2), recommended: a frame address on the app's origin, sandboxed by its own header

The React view embeds this:

```html
<iframe src="/_frame/pages/<artifactId>?v=<version>" sandbox="allow-scripts" allow="" referrerpolicy="no-referrer" title="Your page">
```

The Worker answers that address with our part at byte 0, then the stored page. This is the same document the chat view builds in `compose`. The sandbox is in the answer's policy header as well as in the attribute. §4 gives the details and what was tried.

## 4. The recommended design (E1 a), directive by directive

### 4.1 The shell: one directive added

```text
default-src 'none'; script-src 'self'; style-src 'self' 'nonce-<fresh>'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-src https://app.speck.page/_frame/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'
```

- **On every shell answer, not only the comments view.** React Router moves between screens without loading the shell again, so the policy of the first shell loaded is the one in force. **[inferred]**
- **Path-scoped.** The shell may frame only our frame addresses. It may not frame its own server-rendered pages, which refuse anyway with `frame-ancestors 'none'`. **[read; tried: a frame address loads, and another site is refused]**
- **Without it the frame is refused:** "Framing … violates … default-src 'none'". **[tried: scenario 4]**
- **It also governs where the frame may go next.** When the page moved its own frame to another site, by script or by `<meta http-equiv="refresh">`, Chromium refused it under the *parent's* `frame-src`. **[tried: scenarios 5 and 7]**

### 4.2 The frame address

`GET /_frame/pages/<artifactId>?v=<version>`, on the app's host only. It answers the document only if **all** of these hold. Otherwise it gives the app's ordinary unknown-route answer, byte for byte.

1. The method is `GET`, and there is no `Authorization` header (the same rule as `/_api/`).
2. `Sec-Fetch-Dest` is exactly `iframe`, and `Sec-Fetch-Site` is exactly `same-origin`. A browser that sends neither is refused, so the check fails closed. These headers are sent to potentially trustworthy addresses (HTTPS) and are "available across browsers since March 2023". **[read: MDN Sec-Fetch-Dest]**
3. The session cookie stands for a session (`readSession`). A frame of the app sends it. **[tried: `cookie=yes` on the frame's request]**
4. The new session wrapper `previewMyPage` answers: `previewArtifact` with the session's principal. That means your own page, live, account not suspended, and `not_found` otherwise. The rule is unchanged.
5. `v` equals the current version, so the frame and the anchors the parent computed describe the same HTML. If an agent revises between the two reads, the frame shows "Not found" and the view's **Reload** fixes it. **[inferred]**

**Headers:**

```text
Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' https://speck.page/_sdk/; style-src 'unsafe-inline' https://speck.page/_sdk/; img-src data: blob: https://speck.page/_sdk/ https://speck.page/i/; font-src data: https://speck.page/_sdk/; media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri https://speck.page/; frame-ancestors 'self'; webrtc 'block'
Content-Type: text/html; charset=utf-8
Cache-Control: no-store
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
X-Robots-Tag: noindex, nofollow
Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()
```

The policy is the viewer's `CSP` constant with three changes:

- **`connect-src 'none'`** instead of `/s/`. The page gets no network, as in the chat view, which declares no `connectDomains` (R-0015 §4). A page that uses state shows "no state" here, as in the chat. **[read]**
- **`frame-ancestors 'self'`** instead of `'none'`. Only the app may frame it. **[tried: framed by another site, it was refused by `frame-ancestors 'self'`]**
- **`base-uri https://speck.page/`** instead of `'none'`, so our own `<base>` at byte 0 is allowed. The `<meta>` that follows still says `base-uri 'none'`, so a `<base>` written by the page is refused. **[tried: `document.baseURI` stayed `https://speck.page/` when the page wrote `<base href="https://evil…">`; a relative image went to the viewer's `/i/`]**

The policy is built by a new `framePolicy(viewOrigin)` beside `previewPolicy`, from the same imported constant, never copied. The other headers are the viewer's `SECURITY_HEADERS`, less `Cross-Origin-Opener-Policy`, which does nothing in a frame. **[inferred]**

- **`sandbox` in the header** makes the document's origin opaque wherever it is loaded, framed or not. It cannot be put in a `<meta>`. **[read: MDN CSP sandbox, "not supported in the `<meta>` element"; "The `Origin` of sandboxed resources without the `allow-same-origin` keyword is `null`"]**
- **The body:**

  ```text
  <!DOCTYPE html><base href="https://speck.page/"><meta http-equiv="Content-Security-Policy" content="<previewPolicy>"><meta name="referrer" content="no-referrer"><FRAME_SCRIPT><the stored html>
  ```

  It is the chat view's `compose`, from the shared library (§7). The difference is that the look's CSS is not inlined: here the page loads it from `/_sdk/` through `<base>`, which our policy allows. **[inferred: the base was tried with an image, not with the look's stylesheet]**
- **Cost:** one R2 read and one D1 read per open, as `preview_page` does now. **[read: previewArtifact]**

### 4.3 What a hostile page can and cannot do there

The prototype's hostile page ran inside the real shape: the shell with the one added directive, the frame address, and its header policy. Chromium 156 and 158 gave the same results.

| The page tries to… | Result |
| --- | --- |
| run its own script and ours | Runs. Its origin is `null` **[tried]** |
| read the session cookie | `document.cookie` throws `SecurityError`, and the cookie is `HttpOnly` anyway **[tried; read]** |
| read storage | `localStorage` throws **[tried]** |
| read the app's document, or the form token in its memory | `parent.document` throws. The token lives only in the React app and in `/_api/session`'s answer **[tried; read]** |
| call `/_api/` (archive, revoke, write comments) | Blocked before it leaves: `connect-src 'none'` **[tried]**. Even with network it would carry no cookie (opaque origin, `SameSite=Strict`) and `Origin: null`, which the routes refuse **[tried in scenario 2; read: `jsonBody`]** |
| send a beacon (an image to us or elsewhere) | Blocked by `img-src`. Only `speck.page/_sdk/` and `/i/` load, and they log nothing **[tried; read: viewer README]** |
| submit a form | Blocked by the sandbox (no `allow-forms`) **[tried]** |
| open a window or a tab | Blocked (no `allow-popups`) **[tried]** |
| move the top page, by script or by a link with `target="_top"` that you click | Blocked (no `allow-top-navigation`) **[tried, both]** |
| move its own frame to a phishing site (script, `meta refresh`, or a link you click) | Refused by the shell's `frame-src` **[tried, all three]**. The frame shows the browser's error page until Reload (§6.6) |
| move its frame to another frame address, to load another page with your session | The request goes out with `Sec-Fetch-Site: cross-site` and **no cookie**, so it gets the unknown-route answer **[tried]** |
| be opened as a page of its own at `app.speck.page/_frame/…` (a link it shows you, a typed address) | `Sec-Fetch-Dest: document`, so it gets the unknown-route answer **[tried]**. If it were served, the header sandbox would still make it opaque **[read: MDN]** |
| be framed by another site to borrow the app's address | Its request is `cross-site` with no cookie, so it is refused; served anyway, `frame-ancestors 'self'` blocks it **[tried, both]** |
| set its own `<base>` | Refused by the `<meta>`'s `base-uri 'none'` **[tried]** |
| clickjack the app | The app keeps `frame-ancestors 'none'` **[read]**. The page cannot draw outside its frame's box **[inferred]** |
| post bridge messages to the app (a fake pick, a bubble press, `tools/call`) | They arrive from the frame window. The app believes only `{speckPick}` while you are picking, resolves it in the stored HTML and shows the snapshot before Save. It believes `{speckBubble: n}` only for a number it drew, and only to highlight that thread. Everything else is dropped, and nothing the frame says saves, resolves or sends **[tried: the forged messages arrive (scenario 3); read: the rules in `page-preview.html` lines 959 to 985, kept as they are (§7)]** |
| imitate the app inside its box ("Session expired, paste your key") | **Possible.** The box is labelled as your page (§6.2), and there is nowhere to send what is typed, because the page has no network **[inferred]** |
| fake, hide or move bubbles; learn which parts have comments | Possible, as in the chat view: it is your own page, and the list outside the frame is the truth **[read: T-0098 result]** |
| freeze the tab with a busy loop | Not tried. Whether Chromium runs a sandboxed same-site frame in its own process I did not check. A page can do the same in the chat view and on `speck.page` **[not tried]** |

### 4.4 The three boundaries

- **Publish keys.** None is in any answer of the new routes, the frame document, the React view's data, or the shared library. The frame cannot reach `/_api/` at all (§4.3), so it cannot reach "revoke a key". **[inferred; tried for the reach]**
- **Take-down: unchanged.**
  - `previewArtifact` answers `not_found` for an archived or removed page. So the frame address and `/_api/pages/<id>/preview` answer nothing for it, and writes answer "no such artifact, or it is not live…" as today (C7 a).
  - **E2 a:** the view then shows the comments as a read-only list, with the words "This page is archived. Restore it to see it and to comment." For your own archive it offers **Restore**, the same `putBackMyPage`.
  - Reading stays allowed, as `listComments` already allows it.
  - **[read; inferred]**
- **What the public viewer serves: unchanged.** Nothing in `workers/view` changes. The frame address is on the app's host, for your session only, and is the same document the chat view already builds. **[inferred]**

## 5. Who writes, and the routes

**Capabilities reused unchanged:** `previewArtifact`, `listComments`, `addComment`, `setCommentResolved`, `putBackMyPage`, `readSession`.

**New in the core: four session wrappers, no new rule.** Each one is `personOf(input, ctx, needCsrf)` followed by the existing capability with that principal, exactly as `takeDownMyPage` is (`capabilities.ts` lines 2500 to 2504). The adapter never builds a principal (AP-009). **[read; inferred]**

| Wrapper | Calls | Form token |
| --- | --- | --- |
| `previewMyPage` | `previewArtifact` (its context needs `viewBase`, `profiles`, `people`) | no (read) |
| `listMyComments` | `listComments` | no (read) |
| `addMyComment` | `addComment`, with no `typed` (a session is `via: session` already) | yes |
| `setMyCommentResolved` | `setCommentResolved` | yes |

**Routes in `app-react.ts`.** They follow §5.3 of R-0018 and T-0107's rules: cookie only, `Authorization` refused, the exact `Origin`, `application/json`, the token, no CORS, fixed error words.

| Route | Wrapper | Answer |
| --- | --- | --- |
| `GET /_api/pages/<id>/preview` | `previewMyPage` | `{artifactId, title, version, html, people?}` (no policy: the frame address carries it) |
| `GET /_api/pages/<id>/comments` | `listMyComments` with `include: "all"` | the `CommentList` as the tools give it |
| `POST /_api/pages/comments` | `addMyComment` | `{csrf, artifactId, version, text, anchor?}` for a new thread, or `{csrf, artifactId, threadId, text}` for a reply. Gives `{threadId, number, …}` |
| `POST /_api/pages/comments/resolve` | `setMyCommentResolved` | `{csrf, artifactId, threadId, resolved}` |
| `GET /_frame/pages/<id>?v=` | `previewMyPage` | the frame document (§4.2) |

- **The body limit.** A note may be 16 KB of UTF-8 and an anchor 2 KB (C8). The 2,048-byte bound of today's routes would refuse ordinary notes, so the comment write route gets its own bound of **20,480 bytes**: 16,000 + 2,048 + under 400 for the keys and the token. The others keep 2,048. **[read: `COMMENT_LIMITS`, `MAX_JSON_BYTES`; inferred: the arithmetic]**
- **The label.** A session's comment is stored `via: "session"`, `via_name` NULL, `typed` NULL (`credentialOf`). It lists as `author: {kind: "person", name}`. In the chat view it shows your name with the badge "Signed in"; in the app it shows **"You"** (§6.3). Nothing an argument sends can change it, because `typed` is never read from input. **[read]**
- **Limits:** the same 300 comment writes a day, 200 threads and 50 comments, counted against the account, since the principal has `account`. **[read: `commentGuard`]**
- **The shell route list** gains `/next/pages/<artifactId>`, so the view can be loaded or reloaded at its own address. **[read: `handleReact` line 310]**

## 6. What you do

### 6.1 Getting there

- **On a card's actions menu: "Comments"**, for a published page and for an archived one (E2 a shows the list).
- **The "n open" badge becomes a link to the same view.** It sits above the stretched card link (`relative z-10`), as the menu button does, so a click on it never opens the public page. **[read: page-card.tsx]**
- The whole card still opens the public page in a new tab, as today.
- The view's address is `/next/pages/<artifactId>`, with a back link "← Pages".

### 6.2 The screen (wide)

- **A bar:** the title, "version N", **Comment**, the count "3 open", the switch **Show bubbles** (on by default, E5 a), **Show resolved**, **Reload**, and **Open page ↗** (the public link, in a new tab).
- **Left: the frame**, filling the height under the bar, with a 1 px border and the caption "Your page as published. Anything inside this box is the page's own." The caption is shadcn's muted text, outside the frame.
- **Right: the list**, 360 px. It has the same parts as the chat view: number, "Resolved", "on version N", "Not on this version", "Text changed since", the snapshot "as recorded", each note with its writer, and **Show on page**, **Reply**, **Copy request** (E3 a), and **Resolve** or **Reopen**.
- **Comment:** the frame's cursor becomes a crosshair, and the hint says "Click the part of the page you mean, or comment on the whole page." A click shows the compose card in the list: "Pinned to, as recorded on this version:" with the snapshot, **Larger part**, the note, **Save** and **Cancel**. Escape cancels.
- **Whole-page comment:** the link in the hint.
- **Reply, Resolve, Reopen:** as in the chat view. Each one reloads the list through the router.
- **Text changed since** (T-0105) and **Not on this version** come from the same finder.

### 6.3 "You"

- Every comment whose `author.kind` is `person` on your own page is yours (only the owner may write, `mayActOn`), so the app labels it **"You"**. If it was typed in a chat view (`author.in`), it adds the badge "in Claude". **[read: toCommentView; inferred]**
- Agents' comments keep their names: "Claude, for Dana", "laptop".
- Your picture or initials show beside "You", from `/_api/session` (`img-src 'self'`).

### 6.4 "Ask the agent" outside a chat (E3)

- There is no chat to send `ui/message` to, so the button has no meaning here. **[read: page-preview.html `tellAgent`]**
- **E3 a, "Copy request":** it copies exactly the text `askText` builds ("I am asking you to act on comment #N (threadId …) …") with `navigator.clipboard.writeText`, inside the click. The view says "Copied. Paste it into your agent's chat."
  - Pasted by you, it is your own chat message, which is the one way the server instructions let an agent act on a comment (`COMMENT_ASK_WORDS`).
  - The Save card gets the same as a tick box, "Copy a request for my agent", off by default.
  - **[read: look.ts words; inferred: clipboard in a click on a secure top-level page, not tried]**
- **E3 b:** nothing; you tell the agent "act on comment #3".

### 6.5 Phone (E4)

- **E4 a:** under 768 px, two tabs under the bar: **Page** and **Comments (3)**.
  - Pressing a bubble switches to Comments with that thread chosen.
  - **Show on page** switches to Page and lights the part.
  - Picking a part opens the compose card in a shadcn **Sheet** from the bottom, over the page.
  - Buttons are 40 px, and nothing scrolls sideways (DESIGN.md).
  - The frame scrolls inside its own box, sized to the screen under the bar and tabs, so there is no page-in-page scrolling to fight.
  - **[inferred]**
- **E4 b:** the list below a 640 px frame, as the chat view does. It is simpler, but the frame and the page both scroll on a small screen.

### 6.6 Links in the page

- In the frame, a link that leaves the page is refused (§4.3), and Chromium then leaves the frame on its error page. **[tried]**
- **The shared frame script should cancel a click on any link that does not point inside the page itself.** A `#fragment` still scrolls. This holds in the chat view too, where the host's own policy does much the same. **Open page ↗** is how to follow links. **[inferred]**

## 7. React without effects, and one implementation (AP-003, FDN-027)

### 7.1 One library, three users

- **New file `workers/api/src/page-comments-lib.js`:** plain JavaScript, no imports, no DOM rendering. It exports one function, `pageCommentsLib()`, whose body defines everything and returns:
  - **moved, not rewritten,** from `page-preview.html`: `textOf`, `cut`, `usableId`, `uniqueId`, `pathOf`, `resolvePath`, `resolveExact`, `frameScript` and `FRAME_SCRIPT`, `sha256`, `attributesOf`, `lookOf`, `finderOf` (with `find` and `sameSpot`), `describe` (taking the doc and finder instead of the global `stored`), `ANCHOR_BYTES` and `FITS`, `compose` (taking the look styles as an argument), `cutQuote` and `askText` (taking the title and id instead of globals);
  - **new,** the controller logic the chat view now keeps in globals, without its DOM:
    - `placeThreads(finder, threads)` gives `places` and `changed`;
    - `bubbleItems(…)`;
    - `acceptPick(raw, doc)` validates a pick as `onFramePick` does;
    - `acceptPress(n, drawn)`.
- **The chat view** gets the library through a placeholder `__PAGE_COMMENTS_LIB__`. `mcp.ts` replaces it with `(${pageCommentsLib.toString()})()`, as it already replaces `__VIEW_BASE__` and `__LOOK_STYLES__`.
  - The view keeps its own DOM code, bridge and words.
  - One function's source survives the Worker's bundling with its inner names intact, because esbuild renames only top-level names and the build does not minify. **[inferred; not tried. B1's test is the existing chat-view browser suites, unchanged]**
- **The frame address** calls `compose` and `FRAME_SCRIPT` from the same library in the Worker. Neither needs `DOMParser`, because the looks are not inlined there (§4.2).
- **The React view** imports the library and calls it once.
- **Not proposed:** a second copy with a test that compares them (a competing implementation), or rebuilding the chat view in React (R-0018 §11.3: the chat view stays one small file).

### 7.2 The bridge, outside React

**`app/src/lib/comment-view.ts`** holds a small store, one per open view, keyed by artifact and version. React reads it with `useSyncExternalStore(store.subscribe, store.getSnapshot)`. **[read: AGENTS.md, "Effects and timers"]**

It holds:
- the stored document (`DOMParser`, once per version);
- the finder, threads, places, "changed" and "drawn";
- whether you are picking, and the pick;
- `showBubbles` and `showResolved`;
- the chosen thread;
- the frame's window.

Every change makes a new snapshot object.

**How each part runs without an effect:**

| Need | How |
| --- | --- |
| Load the page and the comments | The route's **loader** fetches `/_api/session`, `/_api/pages/<id>/preview` and `/_api/pages/<id>/comments`, then calls `store.setPage(…)` and `store.setThreads(…)`. The store places the threads and, if a frame is attached, posts the bubbles. Loaders are outside React |
| After Save, Reply, Resolve, Reopen | A router **action** posts to `/_api/…`. The router revalidates, and the loader calls `store.setThreads` again, which re-sends the bubbles |
| Listen to the frame | A **ref callback** on the `<iframe>`: `store.attach(iframe)` adds one `message` listener on `window`. It keeps only `event.source === iframe.contentWindow`, passes `{speckPick}` and `{speckBubble}` to `acceptPick` and `acceptPress`, and returns the cleanup that removes the listener (React 19 ref cleanup) |
| The frame loaded (first time or Reload) | The iframe's **`onLoad` handler**: `store.frameLoaded()`, which sends the bubbles as `frame.addEventListener("load")` does in the chat view |
| Comment, Larger part, Cancel, Show bubbles, Show resolved, Show on page | **Event handlers** that call the store, which posts to the frame (`speckPick: "on"`, `speckMark`, `speckBubbles`, `speckGo`) |
| Escape while picking | A `keydown` handler on the view's root |
| Phone tab switch on a bubble press | Store state (`tab`), read during render |

- No timer anywhere. The frame script already places bubbles from events and observers (T-0098). **[read]**
- The existing ESLint step covers `app/src`. The library sits outside `app/src` and is plain DOM script, but it has no timers either. B1 adds it to the lint's file list so the timer rule covers it. **[read: eslint.config.js; inferred]**
- **Messages to the frame** use `postMessage(…, "*")`: an opaque origin has no name to target. They carry only paths, numbers and flags, as today. **[read: T-0098]**

## 8. Tests and checks

- **workerd (`workers/api/test/`):** for each new route:
  - no session, a session of another account (the unknown page), `Authorization` present, the wrong `Origin`, the wrong content type, a missing or wrong token, an archived page (the preview and frame give the unknown answer, the list works, writes are refused), a removed page, a suspended account;
  - a 20 KiB note body accepted, and 20,481 bytes refused;
  - `via: session` and `author.kind: person` stored and listed, and no `typed` from any body field.
- **The frame address:**
  - the exact header set;
  - the body starts with our part at byte 0, and the rest is the stored bytes unchanged;
  - refused without `Sec-Fetch-Dest: iframe` or without `Sec-Fetch-Site: same-origin`, with a stale `v`, without a session, and for another account's page;
  - `framePolicy` equals the viewer's `CSP` with exactly the three changes of §4.2 (built from the import, like `previewPolicy`'s test).
- **Chromium (`workers/view/browser-test/app-comments.test.mjs`, the T-0107 stack):**
  - the prototype's probes, moved in against the real Worker: a hostile page in the app view cannot read, fetch, beacon, submit, open, move the top, leave its frame, or reload itself with your session, and no CSP violation is reported by the shell;
  - picking, Larger part, the snapshot, Save, Reply, Resolve, Reopen, whole page, bubbles on by default, Show resolved, Text changed since, Not on this version;
  - a comment saved here shows as "You" here and as "Signed in" in the chat view;
  - Copy request puts the exact `askText` on the clipboard;
  - 390 px: the tabs, the Sheet, 40 px buttons, no sideways scroll;
  - an archived page gives the list, read-only, with Restore.
- **The chat view's suites** (`comments`, `save-comment`, `chat-preview`, the bubbles tests) pass **unchanged** after B1. That is the proof that the library move changed nothing.
- **`scripts/smoke`** (no session there):
  - the shell's policy now includes the `frame-src` line, and its exact-match check is updated;
  - `/_frame/pages/<e2e id>` without a session gives the unknown-route answer;
  - `GET /_api/pages/<id>/comments` without a session gives 401 JSON;
  - `POST /_api/pages/comments` with another `Origin` gives 403.
  - Each step gets one passing and one failing case in `smoke.test.mjs`.

## 9. Cost

- No new product, binding, domain or resource. Each open is one D1 read and two R2 reads (the preview JSON and the frame), plus the list. That is well inside the Free plan's daily limits for one person. **$0** of the $15. **[inferred: R-0001 limits, R-0016 §11]**

## 10. Build tasks, in order

1. **B1. One comment library for the chat view and the app** (`risk: standard`).
   - **Build:**
     - `workers/api/src/page-comments-lib.js` as §7.1;
     - `page-preview.html` uses it through `__PAGE_COMMENTS_LIB__`, and `mcp.ts` fills it in;
     - the controller helpers (`placeThreads`, `bubbleItems`, `acceptPick`, `acceptPress`);
     - the link-click rule of §6.6 in the frame script;
     - the library in the ESLint file list;
     - the README's chat-view section names the library.
     - No behaviour change other than §6.6.
   - **Acceptance:**
     - every existing chat-view browser test passes with its assertions unchanged;
     - a new browser test shows a click on an outside link leaves the frame on the page, and a `#fragment` link still scrolls;
     - the resource's text contains no placeholder;
     - `npm run lint:react` is clean.
   - **Founder steps:** none, beyond looking at the chat view once.
2. **B2. The commenting view, read-only, and the frame address** (`risk: boundary`: page HTML served on the app's origin).
   - **Build:**
     - `previewMyPage` and `listMyComments` in the core;
     - `GET /_api/pages/<id>/preview`, `GET /_api/pages/<id>/comments`, `GET /_frame/pages/<id>?v=` with `framePolicy` and its headers;
     - the shell's `frame-src`;
     - `/next/pages/<id>` in `handleReact`;
     - the React route, with its loader, the store of §7.2, the frame, the list, bubbles on by default, Show resolved, Show on page, Reload, Open page;
     - the card's "Comments" item and the badge link;
     - the archived and removed cases (E2 a);
     - the smoke steps, the README, and `DESIGN.md`'s caption rule.
   - **Acceptance:**
     - from a card you open the view, see your page with its bubbles, and choose a bubble to see its thread;
     - every case of §4.3 holds in Chromium against the real Worker;
     - every workerd case of §8 for these routes;
     - the viewer's tests and `workers/view` are unchanged;
     - an archived page shows the list and Restore, with no frame.
   - **Founder steps:** E1, E2, E5. Open a page with comments on a computer, in light and dark. Then the hostile-page check: the executive publishes a made-up page carrying the prototype's probes (`prototype/server.mjs`, `HOSTILE`) to your account. Open it in the view and record that nothing in the browser console shows a request leaving the frame, and that the app still works.
3. **B3. Writing from the view, and the phone layout** (`risk: boundary`: session writes).
   - **Build:**
     - `addMyComment` and `setMyCommentResolved`;
     - `POST /_api/pages/comments` (20,480-byte bound) and `/resolve`;
     - Comment, Larger part, whole page, Save, Reply, Resolve, Reopen, Escape;
     - Copy request (E3 a);
     - the phone tabs and the bottom Sheet (E4 a);
     - the smoke steps.
   - **Acceptance:**
     - you pick a part, save, and see bubble #N, labelled "You";
     - in the chat view the same comment reads with your name and "Signed in";
     - reply, resolve and reopen work, and refusals show the core's words;
     - a forged pick from the page climbs to a real part and its snapshot is shown before Save;
     - every write case of §8;
     - at 390 px the tabs and the Sheet work with no sideways scroll.
   - **Founder steps:** E3, E4. On your phone, leave one comment on a part and one on the whole page, then paste a "Copy request" into Claude and see it act on that one thread only.

Folders on the Pages screen are being built separately and are not designed here. A top-level "Comments" section across all pages (R-0018 §10) is not proposed. Each page's view is reached from its card.

## 11. Decisions for you

- **E1, where the page is drawn.**
  - (a) A frame address on the app's origin, `sandbox` in its own header, served only to a frame of the app, your session and your live page. The shell gains one path-scoped `frame-src`. Tried in Chromium (§4.3). $0.
  - (b) A separate host that holds nothing, `frame.speck.page`: one more line of defence if the sandbox were ever lost. It needs an `infra/` change, a fixed bootstrap page and a message protocol, or signed addresses. It is $0 for a subdomain; a new domain is a yearly charge.
  - (c) A list only, with "Open page" in a new tab: nothing to defend, but no bubbles and no picking.

  **Recommended (a).**
- **E2, an archived page.**
  - (a) Its comments as a read-only list, with Restore; no page. Take-down keeps meaning "nothing of it is served".
  - (b) Also the page, to you, in the app: a new capability that serves a taken-down version to its owner, which the app has never done.

  **Recommended (a).**
- **E3, instead of "Ask the agent".**
  - (a) "Copy request": the same words as the chat view's message, on your clipboard, to paste into your agent's chat; the agent then acts on that one thread.
  - (b) Nothing.

  **Recommended (a).**
- **E4, phone layout.**
  - (a) Tabs "Page" and "Comments (n)", with the compose card in a bottom Sheet.
  - (b) The list under the page.

  **Recommended (a).**
- **E5, bubbles when the view opens.**
  - (a) Shown: you came to comment.
  - (b) Hidden, as in the chat view, where the page should first look as it does on `speck.page`.

  **Recommended (a).**

## 12. What changes, per option, at a glance

| | Shell policy | New answer on the app | Viewer | Page can reach your session? | Bubbles and picking | Archived page |
| --- | --- | --- | --- | --- | --- | --- |
| (a) `srcdoc` | would need `'unsafe-inline'` for script and style | none | none | no (opaque, no cookie), but the app loses its script policy | **do not run** under today's policy **[tried]** | list |
| **(a2) frame address** | **+ `frame-src https://app.speck.page/_frame/`** | `/_frame/pages/<id>`, sandbox header | **none** | **no [tried]** | yes | list |
| (b) public address | none (plus `frame-src https://speck.page`) | none | `frame-ancestors` opened to the app, and a script added for everyone | no | only with the viewer's script | nothing to show |
| (c) sandbox host | `frame-src` that host | bootstrap page on a new host (`infra/`) | none | no | yes | list |
| (d) list only | none | none | none | not there | no | list |

## 13. Sources

All read on **2026-12-15**. Web pages were read through a fetch tool that returns a summary with quotations, and were treated as data.

- **MDN:**
  - developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-Dest: `iframe`; "only included in requests to potentially trustworthy URLs"; "available across browsers since March 2023".
  - developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox: "not supported in the `<meta>` element"; opaque origin and `null` `Origin` without `allow-same-origin`; "available across browsers since November 2016".
- **Tried:** `work/tasks/T-0114-browser-comments-design/prototype/` (`server.mjs`, `run.mjs`, `run-output.txt`).
  - It runs a Node HTTP server that stands for three sites, with Chromium resolving `app.localhost`, `speck.localhost` and `evil.localhost` to it. `*.localhost` is a secure context, so `__Host-` cookies and `Sec-Fetch-*` behave as on HTTPS.
  - It sets the app's exact cookie, uses the app's exact shell policy, and runs a hostile page in ten scenarios.
  - Chromium 156.0.8078.4 (the repository's Playwright) and 158.0.8127.88 gave the same results.
  - Run it with `node run.mjs` in that folder.
- **Ours at `b8ca536`:**
  - `workers/api/src/page-preview.html`, `app-react.ts`, `mcp.ts` (the resource and placeholders), `wrangler.jsonc`;
  - `workers/api/app/src/main.tsx`, `lib/api.ts`, `components/page-card.tsx`, `eslint.config.js`, `package.json`;
  - `workers/view/src/header-constants.ts`;
  - `packages/core/src/preview-policy.ts`;
  - `packages/core/src/capabilities.ts` (`previewArtifact`, `listComments`, `addComment`, `setCommentResolved`, `credentialOf`, `toCommentView`, `personOf`, `takeDownMyPage`, `mayActOn`, `mayReach`, `readSession`);
  - `workers/api/README.md` (Comments, chat view, `/_api/`);
  - `scripts/smoke` (the app header checks);
  - R-0015 §3 to §5, R-0016 §6, §9, §10 and C1 to C11, R-0018 §5 and §13;
  - the results of T-0095, T-0097, T-0098, T-0101, T-0105 and T-0107, and the T-0109 contract (flags removed).

## 14. What I could not read or verify

- **Firefox and Safari.** Everything in §4.3 was tried in Chromium only. CSP `sandbox` and `Sec-Fetch-*` are widely supported per MDN, but how each browser applies the parent's `frame-src` to a frame's own navigation, and `SameSite=Strict` from an opaque origin, I did not try.
- **HTTPS on the real hosts.** The prototype used `*.localhost`, which Chromium treats as secure. That the real `app.speck.page` answers the same (cookie on the frame request, `Sec-Fetch-Site: same-origin`) is inferred; B2's browser test on the dev stack and your check on production decide.
- **That a function's `toString()` survives the Worker's bundling** with its inner names intact (§7.1). This is inferred from how esbuild renames; B1's unchanged chat-view suites prove it or not.
- **That the look's stylesheet loads in the frame through `<base>`.** Only an image was tried.
- **The clipboard** in a click on the app (E3 a): not tried. A read-only field to copy from is the fallback.
- **A busy page freezing the app's tab:** not tried. Whether Chromium puts a sandboxed same-site frame in its own process I did not check.
- **The parent's `frame-src` and redirects:** a path-scoped source is matched without its path after a redirect. Our frame address never redirects, and that is not tried further.
- **React 19 ref callbacks with cleanup and React Router's revalidation** are from the documented behaviour, as T-0107 used them. They were not re-read today.
