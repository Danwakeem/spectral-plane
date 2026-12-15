---
task: T-0092
author: worker
---

## Summary
A page can be shown in the chat of an MCP Apps host. Two new MCP tools, `show_page` (model and app; answers `{artifactId, title, version, live}` only) and `preview_page` (app only; the HTML is in `structuredContent` only), one interface resource `ui://speck/page-preview-1` (`text/html;profile=mcp-app`), and `GET /v1/artifacts/{id}/preview`. All behind the flag **`spectral-chat-preview`** (asked after the caller is known; off or PostHog down gives `not_found` "showing pages in the chat is switched off right now"; both tools stay listed). I did not create the flag or touch PostHog or production.

- `packages/core/src/preview-policy.ts` (new): `previewPolicy(origin)` imports the viewer's `CSP`, `IMAGE_SOURCE`, `SDK_SOURCE`, `STATE_SOURCE` and drops `sandbox` and `frame-ancestors`.
- `packages/core/src/capabilities.ts`: `showArtifact` (wraps `getArtifact`) and `previewArtifact` (authorised by `mayReach`; answers only what the viewer would show: live link, account not suspended, the pinned-or-current version; anything else is `not_found` "no such artifact"). `store.ts`: `PreviewState`, `previewOf`, `readFile`. `log-guard.ts`: the flag is in the closed set.
- `workers/api/src/preview.ts` (flag, constants), `page-preview.html` (the interface: `<iframe sandbox="allow-scripts">`, hand-written bridge, believes only `window.parent`, calls only `preview_page`, Reload button, no timers; the frame document is `<!DOCTYPE html><base><meta CSP><meta referrer>` prepended at byte 0), `html.d.ts`, `store.ts` (`previewOf` on D1, `readFile` on R2), `mcp.ts`, `wait.ts`, `http.ts` (the route). I did not touch `app.ts`.
- Correction 2: every existing tool carries `_meta.ui.visibility: ["model"]`.
- `scripts/smoke`: the chat-preview steps and the 1 MiB check. `workers/api/README.md`: the section (with correction 4's wording), the flag, the smoke steps.
- Test-only: `@modelcontextprotocol/ext-apps` 2.0.4 exact-pinned devDependency (`package-lock.json` additions only), and two additive changes in the shared helper `workers/view/test/workers.mjs` (a `.html` text loader for esbuild, and a `viewBase` option to `startWorkers`).

## Acceptance criteria
1. **tools/list, resource.** `workers/api/test/chat-preview.test.ts`: `show_page` has `_meta.ui.resourceUri` and visibility `["model","app"]`; `preview_page` `["app"]`; every other tool `["model"]`; the resource reads as `text/html;profile=mcp-app` with `_meta.ui` of `resourceDomains` and `baseUriDomains` only. "Byte for byte as before": I dumped the old (main `88d2e4b`) and new `tools/list`, nine sample tool answers, `/v1/whoami` and `initialize` from both code versions in a scratch test (since deleted, files restored). The 18 old tools are identical apart from `_meta`; the answers are equal after normalising UUIDs; `initialize` differs only by the added `resources: {listChanged: true}` capability.
2. **Capabilities.** Same file: `show_page` holds no HTML and no link (by id and by link; `live:false` after take-down). `preview_page` and the route return the exact bytes for the owner and the founder's reach (house key and `e2e` separation tested); another account, taken down, suspended and never-existed answers are identical; flag off, PostHog down and (not asked for) a keyless caller; the policy equals the viewer's `CSP` less the two directives and is compared with a literal string; the preview equals what the viewer serves for the newest version; a 1 MiB page; the route is GET-only and `no-store`.
3. **Chromium.** `workers/view/browser-test/chat-preview.test.mjs` (29 tests) with the official AppBridge from `@modelcontextprotocol/ext-apps` in both shapes (proxy on another origin, like Claude; direct opaque `srcdoc`, like OpenCode): the page draws in our look; a 1 MiB page draws; 8 hostile pages (well-formed, `<!--<head>-->`, script before `<head>`, `<header>` with no head, own `<base>` before and in head, no doctype, own meta CSP) each give origin `"null"`, `document.baseURI` ours, the `/a/` images CSP-blocked, no request to the outside, and a host log of `preview_page` calls only (no refusals, no messages); the host refuses `revise_artifact`, `take_down_artifact`, `create_account_key`, `publish_artifact` while `preview_page` works, and the API state is unchanged; Reload after take-down shows "This page is not available." and the page again after put-back; a fresh draw after take-down shows the refusal; flag off shows the switched-off line. All waits are on locators or events. Mutation control: replacing `compose()` with the prototype's regex insertion made 8 hostile tests fail (4 variants x 2 shapes); restored.
4. **Smoke.** `workers/api/smoke-test/smoke.test.mjs`: an on-run, an off-run ("not checked", with the 5-attempt retry line), expected-on-but-off fails, and 7 mutation cases (preview_page model-visible, an existing tool app-visible, the resource asking for `connectDomains`, show_page carrying a viewUrl, the route's html altered, a taken-down page still shown, a cut-short 1 MiB page). The 1 MiB step previews over MCP and HTTP; time is printed, not judged.
5. **Suites** (2026-12-15):
   - `npx tsc --noEmit -p .`: pass.
   - `npx vitest run --project workers`: 29 files, 1064 tests (18 new).
   - `npx vitest run --project smoke`: 132 tests (10 new).
   - `npx vitest run --project view`: 13 files, 414 tests.
   - Browser: run as `npx vitest run --config vitest.browser.config.ts` (I did not run `playwright install`): 18 files, 163 tests (29 new).
   - `shellcheck scripts/*`: clean. `scripts/deploy-guard`: ok (2 wrangler configs). `scripts/work-check lint`: ok.
   - `wrangler deploy --dry-run --outdir` (scratch) bundles the API with the html as a text module.
   - README written; `founder-checks.md` and `hostile-page.html` are in this folder.

## Threat model, with the covering test
- **HTML leaves only to a reader, only while the viewer would show it.** `chat-preview.test.ts`: another account, taken down, suspended and never existed give identical answers; founder reach and `e2e`/house-key separation; flag off. Smoke: the taken-down preview equals the never-existed answer; 401 without a key.
- **No HTML or link in the transcript.** `show_page` tests (no html, no link, no viewUrl); the smoke mutation "show_page carrying a viewUrl".
- **Hostile page in the frame** (network, base, tools, chat messages, host's document). Browser hostile tests, both shapes, 8 variants (above), plus the mutation control.
- **Breached bridge.** Browser refusal tests (`revise_artifact`, `take_down_artifact`, `create_account_key`, `publish_artifact`) and the visibility assertions in `chat-preview.test.ts` and the smoke. Text-only clients: the byte-for-byte comparison above. No publish key is in any answer (the tests read the answers whole).
- **Take-down reaches the chat.** Browser Reload and fresh-draw tests; smoke block B.

## Changed existing assertion
Only one: `workers/api/test/api.test.ts`, the tool-name list now ends with `"show_page", "preview_page"` (an extension, not a weakening; `result.tools[9]` still indexes `wait_for_state`). `workers/view/test/workers.mjs` is a shared helper, changed additively as said above. The smoke test's main passing-run expectations gained the off-state chat lines.

## Not verified
- Real chat apps (Claude web and Desktop, ChatGPT, OpenCode, Claude Code): that is `founder-checks.md`. In particular, the claim that the host-independent defences hold if a host does not filter by message source rests on the test host (AppBridge, which does filter); the hostile page in the real apps is correction 5's check.
- Production: the real flag, the real CPU time of a 1 MiB preview (the smoke prints the time and judges only the 200 and the bytes), and the deploy's smoke.
- Firefox and Safari (Chromium only). The README anchor link was not link-checked.
- `bash scripts/deploy-guard.test.sh` and `scripts/test-scripts` were not run: no script changed except `scripts/smoke`, tested by the smoke project.

## Limitations and proposals
- `previewOf` follows the viewer's `pinned_version` (always NULL today), so a future pin is respected.
- `show_page`'s `live` means the link is not revoked; it does not include suspension (a suspended account's preview is still `not_found`).
- The interface frame height is fixed at 480px (the picker, comments and edit features of the prototype are later tasks).
- The unrecognised `webrtc` CSP directive in the viewer's policy logs a console warning in Chromium; harmless.
- If a founder check shows a breach, the fallback is P3 b: an empty `sandbox` attribute on the frame (no scripts). Proposed, not built.
- The executive must create and target the flag (founder only) after the merge; the deploy's smoke should first pass with it off, then run with `SMOKE_EXPECT_CHAT_PREVIEW=1` when it is on.
- `package-lock.json`: npm 10 stripped `libc` fields, so I rebuilt the lock as the old lock plus only the new packages; `npm ci` accepts it.

## How to verify
`npx tsc --noEmit -p .`; `npx vitest run --project workers workers/api/test/chat-preview.test.ts`; `npx vitest run --project smoke -t "chat"`; `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/chat-preview.test.mjs`; `scripts/deploy-guard`; `scripts/work-check lint`.

## After merging main
Merged origin/main (T-0090, T-0091, T-0093) with no conflicts. Main added no MCP tool and no route in `mcp.ts`, `http.ts` or `wait.ts`, so every tool in `tools/list` still has visibility `["model"]` except `show_page` (model and app) and `preview_page` (app); the visibility assertions in `chat-preview.test.ts` and the smoke pass. At the merged head: tsc passes; workers 30 files, 1114 tests; smoke 135; view 414; browser (`npx vitest run --config vitest.browser.config.ts`) 19 files, 168 tests; shellcheck clean; deploy-guard ok; work-check lint ok (90 tasks).
