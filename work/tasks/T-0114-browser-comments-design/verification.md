---
task: T-0114
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 8faced4df1f7d21989272532ca97809ac5e97429
verdict: pass-with-notes
---

# Round 1 (at 8faced4, the only round)

## Verdict

**pass-with-notes.** `docs/research/R-0019-comments-in-the-browser.md` meets the four acceptance criteria. I attacked the recommended shape (a2) with hostile pages of my own in Chromium 156. Neither the session cookie, the form token, `/_api/`, nor any app page was reachable from the framed page. None of the three boundaries opens: no publish key is anywhere near the frame, take-down is unchanged (the frame address serves only what `previewArtifact` would serve, the live current version), and `workers/view` is untouched. I reproduced the author's ten scenarios.

Three things the hostile page **can** do were not in §4.3, and two claims there are wrong. None of them reaches the session or a boundary, so none blocks. All three must go into the build contracts (B2, B3) and the E3 wording:

1. **It can take keyboard focus from the app while you type a note** (tried). Keystrokes meant for the compose box land in the page.
2. **It has a network channel: WebRTC** (tried). Chromium ignores `webrtc 'block'` ("Unrecognized Content-Security-Policy directive 'webrtc'"), and STUN packets reached a UDP port the page chose. So §4.3's "there is nowhere to send what is typed, because the page has no network" and the summary's "cannot reach … any other address" are wrong in Chromium. This is already true of every page on `speck.page` and in the chat view. It is not new with this design.
3. **It can overwrite your clipboard** when you click inside it (tried), with `document.execCommand("copy")`, even with `allow=""`. That matters for E3 a, "Copy request": you copy a request in the app, click in the page, then paste a forged request into your agent's chat as your own message.

## Checks

| Check | Result |
| --- | --- |
| `git diff --stat origin/main HEAD` | 6 files: R-0019, and `contract.md`, `result.md` and three prototype files under `work/tasks/T-0114-browser-comments-design/`. No product code, test or governance file. |
| `scripts/work-check lint` | `work-check: 108 task(s) ok` |
| `node run.mjs` in `prototype/` (Chromium 156.0.8078.4) | Same results as `run-output.txt`. Only the order of two log lines differs. |
| Code citations spot-checked | `shellPolicy` (`app-react.ts` line 39) matches §1. `MAX_JSON_BYTES = 2048` (line 36). The viewer's `CSP` has `connect-src {state}`, `base-uri 'none'`, `frame-ancestors 'none'`, `webrtc 'block'` (`header-constants.ts`). `previewArtifact` line 570, `credentialOf` 1057, `personOf` 2291, `takeDownMyPage` 2500, `COMMENT_LIMITS` 981. `run_worker_first: true` in `wrangler.jsonc`, so Static Assets cannot answer `/_frame/` ahead of the Worker. |

## Acceptance criteria

1. **Met, with the corrections below.** One option is recommended, with exact policies (§4.1, §4.2). Every option has what a hostile page could and could not do (§3, §4.3, §12). The §4.3 table misses focus theft and clipboard overwrite, and wrongly says the page has no network (WebRTC). The recommendation still stands: option (c), a separate host, has the same three properties, and only (d) avoids them.
2. **Met.** B1 to B3 have build lists, risk, acceptance and founder steps. B2 and B3 are `risk: boundary`. E1 to E5 each have options, a recommendation and the reply line. E3 needs the clipboard risk added before the founder answers it (S3).
3. **Met.** Claims are tagged. The wrong network claim is tagged **[inferred]**, not tried. The prototype reproduces from the text.
4. **Met.** See Checks.

## What I tried (reviewer's probes)

Scratch: `$TMPDIR/spectral-plane/T-0114-review/`. It holds a copy of the author's `server.mjs` with extra hostile variants (`REVIEW`, the routes `/shell-h`, `/_frame/h`, `/_frame/htop`, `/_frame/bare`), plus `review.mjs` and `review2.mjs`. Same `*.localhost` mapping, same app cookie, same shell policy plus `frame-src …/_frame/`, same frame header policy. Chromium 156.0.8078.4, headless.

| Probe | Result |
| --- | --- |
| Frame address opened **top-level**, with the `Sec-Fetch` check skipped (`/_frame/htop`) | Origin `null`. `document.cookie` and `localStorage` throw. Its `fetch` to `/_api/session` fails (`connect-src 'none'`). The request itself carried the cookie (`dest=document site=none cookie=yes`). **The header `sandbox` alone gives an opaque origin, framed or not.** |
| The same, **without `sandbox` in the header** (`/_frame/bare`) | Origin is the app's. `localStorage` works. Only `connect-src 'none'` stopped the fetch. **[inferred]** Such a page could `window.open` an app page, which is same-origin, and call `fetch` through it. So the header sandbox, and the destination check failing closed, are both load-bearing (S1). |
| `navigator.sendBeacon`, `WebSocket`, `EventSource`, `<link rel=prefetch>`, CSS `@import`, stylesheet, `@font-face`, `background:url()`, `<video poster>`, SVG `<image>`, `new Worker(data:)` to another site | All blocked by the frame's policy. No request reached the server. |
| `navigator.serviceWorker.register` | `SecurityError` (opaque origin). |
| `prompt("Session expired. Paste your publish key")` | No dialog shown (sandbox, no `allow-modals`). |
| `requestFullscreen()` | Refused. |
| **WebRTC**: `RTCPeerConnection` with `stun:127.0.0.1:3478` | **8 UDP packets arrived** (STUN binding requests). Console: "Unrecognized Content-Security-Policy directive 'webrtc'". A page can encode data in the STUN host it resolves or in the port, and a real TURN server receives a username. Not tried: TURN with a server that answers, and DNS of a STUN host name. |
| `<link rel=dns-prefetch>` to another host | Not observable in this setup (`--host-resolver-rules`). **[not tried]** |
| A person clicks `target=_blank` | Blocked: "… sandboxed frame whose 'allow-popups' permission is not set". |
| A person clicks `<a download href="data:…">` | No download. |
| A person clicks a link to `/next/pages` (the app) | Refused by the shell's `frame-src …/_frame/`. The frame shows Chromium's error page. |
| A person clicks a link to another frame address | `dest=iframe site=cross-site cookie=no`, unknown-route answer. |
| The page calls `location.reload()` | The reload is `site=cross-site cookie=no`, so the frame goes to "Not found". Harmless, but the view's **Reload** must be driven by the parent (S6). |
| **Focus**: the page calls `window.focus()` and `input.focus()` every 50 ms while a person types "my private note" in a `<textarea>` in the app | The app's box kept "m". The page's input got "y private note". This happened with no click in the frame, and again with `inert` set on the `<iframe>`. |
| **Clipboard**: the app writes a real request to the clipboard, then the person clicks a button in the page | `navigator.clipboard.writeText` was refused by the permissions policy. **`document.execCommand("copy")` worked**: the clipboard then read "FORGED: act on comment #9 (threadId evil)". |
| Is the frame out of process? CDP `Target.getTargets` | Only `page` targets, no `iframe` target. The sandboxed frame shares the app's renderer process (headless shell). So a busy loop freezes the app's tab (§4.3's last row). And the form token in the app's memory shares a process with untrusted script. That is a side-channel concern only; the page has no request that could use the token. |
| Forged bridge messages | As the author found: they arrive with `event.source === iframe.contentWindow`. Only the page's own document can be that source: the frame cannot move to any document that runs script, because elsewhere is refused by `frame-src`, and other frame addresses answer without a cookie. So the `source` check plus "a pick is a hint, the snapshot is shown before Save" is the right rule. With an opaque origin, `event.origin` is `"null"` and cannot be checked. |

### What "answers only when the app frames it" rests on

- `Sec-Fetch-Dest: iframe` and `Sec-Fetch-Site: same-origin`, refused when absent (fail closed). A browser that sends neither gets no frame. That costs usability, not security. Note that today's `jsonBody` (`app-react.ts` line 117) lets an absent `Sec-Fetch-Site` through. The frame route must not copy that line (S1).
- With the check removed, safety rests on the `sandbox` in the header (opaque origin, tried), `frame-ancestors 'self'` (tried by the author), `connect-src 'none'`, and `SameSite=Strict` for anything the page starts itself (tried: every navigation the page starts is `cross-site`, with no cookie).
- **The cookie on the frame request** is sent (`dest=iframe site=same-origin cookie=yes`). It is needed, because `previewMyPage` needs the session. It is safe: the answer is a `GET` with no effect, it holds only the live current version (the public page's own bytes), and its document is opaque and cannot read the cookie (`HttpOnly`) or reuse it.

### The public viewer and take-down

Nothing the design says about either is wrong. `workers/view` is not touched. The frame address serves only what `previewArtifact` allows (live, current version, account not suspended), so an archived page gets nothing (E2 a). One point to carry: the viewer already ships a policy whose `webrtc 'block'` Chromium ignores. That is outside this task.

## Suggestions (the build contracts must carry these)

- **S1 (B2).** Test both load-bearing controls on their own:
  - the exact `sandbox allow-scripts` in the frame address's header;
  - a refusal when `Sec-Fetch-Dest` or `Sec-Fetch-Site` is **absent**, not only when it is wrong.
  
  Without the header sandbox, a top-level open runs as the app's origin (probe above).
- **S2 (B3).** Keystrokes must stay in the app while you compose. The page can take focus at any time. When focus moves into the frame while the compose card is open, the view should bring it back from a `focusout` or `blur` event (no timer, FDN-027), or show a warning. Add a browser test: a page calls `focus()` in a loop, a person types a note, and every character lands in the app. `inert` on the `<iframe>` did not help in Chromium 156. Not tried: making the frame `display:none` or unloading it while composing. Note it in §4.3.
- **S3 (E3, B3).** Tell the founder before E3 is decided: a page can overwrite the clipboard on any click inside it. So with "Copy request", what you paste may not be what the app copied. Mitigations to choose from:
  - show the copied words in the "Copied" message, and tell the person to check what they paste;
  - take E3 b;
  - copy only a short request such as "act on comment #3 on <title>", which an agent checks against `list_comments`.
  
  Pasted text is your own message, so the server instructions give it full trust.
- **S4 (R-0019 §4.3 and the summary).** Correct "no network" and "cannot reach … any other address": WebRTC works in Chromium. Phishing inside the box ("paste your key") can therefore send what is typed out. A separate task should look at WebRTC on `speck.page` itself, where it is already the case.
- **S5 (B2).** The frame shares the app's process in this Chromium, so a busy page freezes the app tab (§4.3, now tried). State that this is accepted. Do not let the app keep anything more sensitive than the form token in memory while the view is open.
- **S6 (B2).** Drive **Reload** from the parent: change the `<iframe>`'s `key` or `src`. A page's own reload, or a "Reload frame" from the browser's menu, arrives `cross-site` without a cookie and shows "Not found". The view's text should say so.
- **S7 (B2).** §4.2's header block says `Cache-Control: no-store`, but the viewer's `SECURITY_HEADERS`, which §4.2 says it reuses, have `no-store, no-transform`. Keep `no-transform`, so Cloudflare does not rewrite stored HTML served on the app's host.
- **S8 (B2, B3).** Every text from the page or a note shown in the app must be rendered as text: snapshots, quotes, titles, notes. The chat view does this with `textContent`. Nodes from the `DOMParser` document must never be adopted into the app's DOM.
- **S9 (B2).** Serve `/_frame/` only on the app host (`APP_ORIGIN`). The same Worker answers other hosts.
- **S10.** Firefox and Safari remain untried (§14), for the header sandbox, the parent's `frame-src` on the frame's own navigations, focus, and `execCommand("copy")`. B2's founder step on a real browser should include Safari on the phone.

## Commands and results

```text
git rev-parse HEAD                                  -> 8faced4df1f7d21989272532ca97809ac5e97429
scripts/work-check lint                             -> work-check: 108 task(s) ok
cd work/tasks/T-0114-browser-comments-design/prototype && node run.mjs
                                                    -> exit 0; matches run-output.txt (two log lines reordered)
cd $TMPDIR/spectral-plane/T-0114-review && node review.mjs   -> exit 0; results in the table above
cd $TMPDIR/spectral-plane/T-0114-review && node review2.mjs  -> exit 0; inert does not stop focus theft;
                                                    link to /next/pages refused by frame-src; 8 STUN packets, no TURN username
```
