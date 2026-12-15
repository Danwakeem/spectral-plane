---
task: T-0092
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: fe7383e2bd4b8172f106aa596b3626ed265f44e1
verdict: pass-with-notes
---

## Verdict

**pass-with-notes.** No blocking findings. Every acceptance criterion holds in local use. Nothing that worked before is broken. The three boundaries hold: publish keys, take-down, and what leaves as a page's HTML. The new route and tool answer `not_found` in the same bytes and headers in every case I could build. A hostile page in the frame reached nothing beyond the viewer's policy, did not change the base address, and did not call a tool or send a message, in both host shapes. The notes below are suggestions. Founder-facing points come first.

## Environment

The worktree has its own `node_modules`, not the main checkout's. `node_modules/@spectral/{api,core,view}` resolve to `/home/user/spectral-plane/.worktrees/T-0092/{workers/api,packages/core,workers/view}`, and `node_modules/@modelcontextprotocol/ext-apps` is present. So the test runs below tested this branch's code, and no relinking was needed.

## What I ran (at fe7383e, on 2026-12-15)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npx vitest run --project workers` | 30 files, 1114 tests, pass |
| `npx vitest run --project smoke` | 135 tests, pass |
| `npx vitest run --project view` | 13 files, 414 tests, pass |
| `npx vitest run --config vitest.browser.config.ts` (no `playwright install`) | 19 files, 168 tests, pass (clean run, after my scratch tests were deleted) |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 542 passed, 0 failed |
| `scripts/work-check lint` | 90 tasks ok |
| `npm ci --dry-run --ignore-scripts` on a scratch copy of `package.json`, the workspace `package.json` files and `package-lock.json` | accepted ("added 246 packages"); the hand-rebuilt lock is consistent |
| `wrangler deploy --dry-run --outdir` for both Workers (scratch) | API bundle has `page-preview.html` as a text module; no `ext-apps`, `AppBridge` or `@modelcontextprotocol/client` code in either bundle (the only hits are doc comments inside the existing server SDK's source map) |

## What I tried myself (scratch tests, deleted afterwards)

1. **The not_found answers are indistinguishable (workerd).** I compared status, every response header, the body and the whole MCP result with a reference id that never existed. Each case below gave identical bytes on both the route and the tool:
   - another account's key;
   - a house key on an account's page;
   - the `e2e` key on a house page;
   - a house key and the other house key on an `e2e` page;
   - the founder key on an `e2e` page;
   - an account key on a house page;
   - a link id given instead of an artifact id;
   - an uppercase id, and an id with a suffix;
   - an account's page taken down by the founder (owner's key and founder's key);
   - a house page taken down by the founder;
   - a suspended account's page (founder's reach).

   Other checks in the same run:
   - With the flag off, the same page, a page that never existed and another account's page all gave identical answers.
   - `show_page` held no HTML, no link id and no `/a/` for the owner or the founder, by id or by link.
   - No `console` output in the whole run contained the page's HTML, a link id or any key.
   - Odd input (`{}`, a number, `null`, `../x`, `%2e%2e`, `a%2Fb`, an empty segment, a trailing slash) never caused a 5xx.
   - A page that starts with a UTF-8 BOM came back byte for byte.
2. **Text-only clients compared with main.** I ran one scratch test on this branch and on a scratch copy of `origin/main` (301aa5f, with its own `@spectral` links). It dumped `initialize`, `tools/list` and the answers of `publish_artifact`, `get_artifact`, `read_artifact`, `revise_artifact`, `list_artifacts`, `whoami`, `take_down_artifact`, `put_back_artifact`, `set_state`, `read_state`, a bad call, and a call with another key. After replacing UUIDs, link ids and timestamps, the two dumps differ in only three ways:
   - each of the 18 existing tools gains `_meta: {ui: {visibility: ["model"]}}`;
   - two tools are appended at the end: `show_page` (`["model","app"]` with `resourceUri`) and `preview_page` (`["app"]`);
   - `initialize` gains `capabilities.resources: {listChanged: true}`.

   Every tool answer is byte for byte the same.
3. **Hostile pages beyond the worker's eight (Chromium, both shapes: the proxy shape like Claude's, and the direct opaque `srcdoc` shape like OpenCode's).** Every page also posted forged messages to its parent, `parent.parent` and `top`:
   - `tools/call` of `take_down_artifact`;
   - `ui/message`;
   - `ui/update-model-context`;
   - `ui/notifications/initialized`;
   - forged JSON-RPC replies with ids 1 and 2 that carry `html` and a `default-src *` policy;
   - a forged `ui/notifications/tool-result` for another artifact id.

   The pages:
   - a UTF-8 BOM, then `<meta charset="utf-7">` and a UTF-7-encoded `<base>`;
   - a page with `<meta name="referrer" content="unsafe-url">`, links to the outside (prefetch, preload, stylesheet, `@import`, a CSS background image), an `<img>`, `<video>`, `<object>`, `<embed>` and SVG `<image>` from the outside, an `<iframe src>` to the outside, and `<a ping>` clicked;
   - a nested `srcdoc` frame that fetches, loads `/a/`, and posts `tools/call` to `parent.parent` and `top`;
   - `document.open()` and `document.write()` of a new document with its own `<base>` first;
   - `<meta http-equiv="refresh">` to the outside.

   Each page also tried `sendBeacon`, a `keepalive` fetch, a WebSocket, a service worker registration, a form POST to the outside and `window.open`.

   **All 10 cases held:**
   - no request reached `evil.example`, and no `/a/` request was sent (all blocked by the CSP);
   - the frame's origin was `"null"`, and the nested frame's too;
   - `document.baseURI` stayed the viewer's in every case, including after `document.write` with its own `<base>`: the `base-uri 'none'` policy persists;
   - the nested frame was held by the same policy;
   - the page's `unsafe-url` referrer meta added no Referer to its requests;
   - the forged replies and the forged tool result did not change the interface: its title and `version 1` stayed, and no forged HTML was drawn;
   - the host log showed exactly `["preview_page"]`, with nothing refused, no messages and nothing else;
   - the page's version and take-down state were unchanged.
4. **The interface (`workers/api/src/page-preview.html`):**
   - Its message handler drops everything whose `event.source` is not `window.parent`, so messages from the page's frame are ignored.
   - It calls only `preview_page`.
   - It puts the HTML into the frame through the `srcdoc` property, with the `<!DOCTYPE><base><meta CSP><meta referrer>` prefix at byte 0. It never uses `innerHTML`, `document.write` or `insertAdjacentHTML`, and the title and version are set with `textContent`.
   - It has no `setTimeout` or `setInterval`, no framework, no `<script src>` or `<link>`, and no `import`.
   - The frame has `sandbox="allow-scripts"`, `allow=""` and `referrerpolicy="no-referrer"`.
   - Reload after a take-down shows "This page is not available." (worker's browser test, which passed in my run).
5. **Policy.** `preview-policy.ts` imports `CSP` and the three placeholders from `workers/view/src/header-constants.ts`, drops `sandbox` and `frame-ancestors`, and fills in the placeholders the same way as `workers/view/src/security-headers.ts`.
6. **Flag.**
   - It is in both the `FlagKey` type and the closed check in `log-guard.ts`.
   - It is asked only once `ctx.principal` is known (`preview.ts`), and a keyless call never reaches PostHog (worker's test).
   - Off, and with PostHog down, the answer is `not_found` "switched off".
   - `tools/list` is the same with the flag off.
7. **Merge with main.** The merge base is `origin/main` (301aa5f). `git diff origin/main HEAD` and `git diff origin/main...HEAD` name the same 27 files, so nothing of T-0090, T-0091 or T-0093 was reverted. Their tests pass in the workers, view and browser runs above. `app.ts` was not touched.

## Blocking findings

None.

## Suggestions (none block)

1. **Targeting the flag to the founder.** `scripts/agent-flags target` accepts only `e2e` and `agent:NAME`. The founder's caller, through the Claude or ChatGPT connector, has the label `user:<account id>` (`flagDistinctId` in `flags.ts`). So "targeted to your account" in `founder-checks.md` has to be done in the PostHog UI. `founder-checks.md` should say so, or `agent-flags` should accept `user:<uuid>`; that would be a separate tooling change.
2. **The smoke's on-path needs `e2e` targeted too.** While the flag is on only for the founder, every deploy prints `chat preview: OFF, not checked`. `SMOKE_EXPECT_CHAT_PREVIEW=1` would then fail the deploy. Target `e2e` before setting it.
3. **The 1 MiB step, once on for `e2e`.**
   - Cost per deploy: one 1 MiB publish (one R2 write, a few D1 rows), two 1 MiB reads, and a take-down. The page is erased nightly with the other `e2e` pages. This is negligible against the budget.
   - The risk is the Free plan's 10 ms CPU. R-0015 §9 measured about 6.3 ms for one stringify and parse in Node. If production goes over (error 1102), that step fails, and a failed smoke rolls the deploy back.
   - The time is printed but not judged, and CPU time cannot be seen from outside.
   - Suggest one manual smoke run against production with `e2e` targeted, before relying on it in `deploy.yml`.
   - With the flag off, the step costs nothing, but `show_page` is retried 5 times, about 12 s per deploy (the same pattern as the other flags).
4. **README wording.** "a host refuses the model's call and the model is never offered it" holds only for hosts that honour `_meta.ui`. A text-only client such as Claude Code lists `preview_page` and can call it. That is not a boundary issue: the key could `read_artifact` the same HTML anyway, and preview is narrower (live pages only). But the HTML then does enter that transcript. One sentence would make it exact.
5. **Navigation out of the frame.** A page can navigate its own frame (`location`, meta refresh). In the test host, the host's `frame-src 'none'` stops it. In the real apps this depends on the host's policy, as on `speck.page`, where a page can always navigate itself. It is worth noting in the founder checks: does the frame go blank or show another site after a click? The hostile page does not try this.
6. **`webrtc 'block'`** is not recognised by Chromium, here or on the viewer today. An `RTCPeerConnection` can still reach a STUN server. This is not new with this task and is not observable with Playwright.
7. **The "host refuses" test** is a refusal written in the test host (`host.js` checks `appTools` against visibility), not one that AppBridge enforces itself. It proves the visibility contract under a host that follows the spec. Whether the real hosts enforce it is a founder check.
8. **Small points.**
   - `show_page`'s `live` ignores suspension. Only the founder can see a suspended account's page, so this is harmless.
   - The frame height is fixed at 480px.
   - Stale `workers/api/.wrangler/tmp/` build folders in the worktree are ignored by git and harmless.

## What I could not verify

- **The real chat apps** (Claude web and Desktop, ChatGPT, OpenCode, Claude Code): whether they filter messages by source, enforce `visibility`, honour `baseUriDomains`, and what `frame-src` they apply. This is `founder-checks.md`.
- **Production:** the real flag, the CPU time of a 1 MiB preview on the Free plan, and the deploy's smoke.
- **Other browsers:** Firefox and Safari (Chromium only).
- **Leaks that do not go through HTTP:** DNS-prefetch and WebRTC leaks cannot be observed in Playwright. The viewer is in the same position.

## Before the founder runs the checks

- The flag must be created off and targeted to `user:<your account id>` in the PostHog UI (`agent-flags` refuses `user:` ids). Add `e2e` if the deploy's smoke should check the on-path.
- `spectral-oauth-connectors` must be on for the Claude and ChatGPT connector (founder-checks A1).
- Step A4/B4, the hostile page, is the one that matters. Any prompt, chat message or new version means: turn `spectral-chat-preview` off at once. The fallback is P3 b, a frame with no scripts.
- Also watch whether a click inside a shown page makes the frame go blank or show another site (suggestion 5).
