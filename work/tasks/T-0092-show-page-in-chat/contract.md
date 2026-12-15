---
id: T-0092
title: Show a page in the chat (MCP Apps), behind spectral-chat-preview
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
risk: boundary
---

## Objective
R-0015 build task 1 (§8). The founder decided on 2026-12-15: **P1 a, P2 b, P3 a, P4 b, P5 a, P6 a** (build it; our interface shows the page's HTML in its own sandboxed frame; scripts run under the viewer's policy; comments are **stored on the page**, a later task; edits later through an exact replace capability; a preview only for the owner and the founder's reach while the page is live). This task makes a page appear inside the chat window of a chat app that draws MCP Apps interfaces (Claude, ChatGPT, OpenCode desktop). Comments, versions and edits are later tasks.

Read `docs/research/R-0015-pages-in-the-chat.md` §3 (way B and "The attacks considered"), §4, §5, §7, §8 task 1 and §9; the prototype in `work/tasks/T-0087-mcp-app-design/prototype/` (a starting point, not product code); and **"Corrections the build contracts must carry" in `work/tasks/T-0087-mcp-app-design/verification.md`, which are binding here (1, 2, 4, 5, 6)**. Start from `packages/core/src/capabilities.ts` (`getArtifact`, `readArtifact`, `mayReach`), `workers/api/src/mcp.ts`, `http.ts`, `flags.ts`, `packages/core/src/log-guard.ts` (the closed flag set), `workers/view/src/header-constants.ts`, and `scripts/smoke`.

## Scope
- **Core and store:** `previewArtifact`, authorised like `getArtifact`'s reader (`mayReach`), answering only what the viewer would show: the current version while its link is live and its account not suspended; otherwise `not_found`, the same as a link that never existed. `policy` is built from the viewer's `CSP` constant (imported, never copied), less `sandbox` and `frame-ancestors`.
- **MCP:** tool `show_page` (model and app; answers `{artifactId, title, version, live}`, no HTML and no link; `_meta.ui.resourceUri`), tool `preview_page` (**app only**; `{artifactId, title, version, html, policy}`, the HTML in `structuredContent` only), and the resource `ui://speck/page-preview-1` (`text/html;profile=mcp-app`, the `_meta.ui` of R-0015 §4: `resourceDomains` and `baseUriDomains` only; no `connectDomains`, `frameDomains`, `domain` or `permissions`). **Every existing tool gets `_meta.ui.visibility: ["model"]`** (correction 2).
- **HTTP:** `GET /v1/artifacts/{id}/preview`, answering as the MCP tool does.
- **The interface:** one file of plain HTML and script (no framework, no build step, the hand-written bridge), with the page in an `<iframe sandbox="allow-scripts">` and a **Reload** button. The frame document is built as `<!DOCTYPE html><base href="…"><meta http-equiv="Content-Security-Policy" content="…"><meta name="referrer" content="no-referrer">` **prepended at byte 0** before the page's HTML, never inserted after a pattern match (correction 1). No timers (FDN-027).
- **Flag `spectral-chat-preview`**, asked after the caller is known (as `spectral-wait`): off, both tools and the route answer `not_found` "showing pages in the chat is switched off right now"; both tools stay listed. Add it to the closed flag set. Do not create the flag in PostHog.
- **Words** in `show_page`'s description as R-0015 §8 gives them; README (`workers/api/README.md`); a smoke step: `show_page` and `preview_page` on the `e2e` page, `not_found` after the take-down step, "not checked" with the flag off, one passing and one failing case in the smoke tests; the size check of §8 (a 1 MiB page previews) as a smoke step.
- **State in the docs (correction 4)**, in the README section: the spec does not require hosts to filter by message source; the defences that do not depend on the host are the page's opaque origin and the narrow app visibility; a preview with no scripts (P3 b) is the fallback if a founder check shows a breach.
- **Founder checks file:** `work/tasks/T-0092-show-page-in-chat/founder-checks.md` listing the checks in the real apps from R-0015 §8, plus correction 5 (a made-up hostile page whose script posts `tools/call` and `ui/message` to `parent`, `parent.parent` and `top`; pass means no prompt and nothing in the chat or the version history). Include the HTML of that made-up page in the task folder.
- Out: comments (stored, a later task), the picker, versions and restore, edit in place; any change to the viewer's headers or to what `speck.page` serves; `frame-ancestors`; a new dependency at run time (`@modelcontextprotocol/ext-apps` only as an exact-pinned dev dependency for the browser test); turning the flag on; `.github/`, governance files. Tasks T-0090 (icons, `workers/api/src/app.ts`) and T-0091 (Account page) run in parallel: stay out of `app.ts`; you will be asked to merge main before review.

## Threat model
- **A new way a page's HTML leaves our system** (the third boundary: what the public viewer serves, and to whom). `preview_page` gives HTML only to a caller who may already read the page, and only while the viewer would show it: another account, a taken-down page, a suspended account and the flag off are all `not_found`, indistinguishable from a page that never existed. `show_page` never holds HTML or a link, so nothing of the page enters the chat transcript.
- **A hostile page inside the frame** must not: reach the network beyond what the viewer's policy allows; change the base address; call any tool; send a chat message; read the interface's document or anything of the host. Defences that do not depend on the host: the frame's opaque origin, the policy at byte 0, and that only `preview_page` is callable by an interface. Test with hostile pages containing `<!--<head>-->`, a `<script>` before `<head>`, `<header>` without `<head>`, and a `<base>` of their own: each leaves an `/a/` image blocked and `document.baseURI` ours (correction 1).
- **A breached bridge** can call only `preview_page`: an AppBridge host refuses the interface's `tools/call` of `revise_artifact`, `take_down_artifact` and `create_account_key`; text-only clients see the same tools with the same answers as before (correction 2). Publish keys are never in any answer.
- Take-down reaches the chat: after take-down the next draw or Reload shows `not_found`.

## Acceptance criteria
1. (workerd) `tools/list` has `show_page` with `_meta.ui.resourceUri` and `preview_page` with visibility `["app"]`; every other tool has `["model"]` and answers byte for byte as before apart from that field; `resources/read` answers `text/html;profile=mcp-app`.
2. (workerd) `show_page` holds no HTML and no link; `preview_page` and the HTTP route return the current HTML for the owner and the founder's reach, and `not_found` for another account, a taken-down page, a suspended account and with the flag off; the policy equals the viewer's `CSP` less the two directives.
3. (Chromium) `workers/view/browser-test/chat-preview.test.mjs` against the local stack with the official host half (AppBridge), in both host shapes of the prototype: the page draws in the frame; the hostile pages of the threat model are contained; the forbidden tool calls are refused; Reload after take-down shows the refusal. Any wait is on a locator or event, never a read straight after a click (correction 6).
4. (Smoke) the new steps pass locally with the flag on and say "not checked" with it off; a 1 MiB page previews.
5. `npx tsc --noEmit -p .`, the workers project, the smoke project, `npm run test:browser`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no existing assertion weakened; README accurate; `founder-checks.md` written. After merge: the deploy's smoke passes with the flag off; then the flag is targeted to the founder and they run the checks.

## Budget / stopping condition
About 250 tool steps. Stop and report rather than widen: if marking existing tools model-only changes any existing tool's answer for a text-only client; if the policy cannot be placed at byte 0 in a way the hostile-page tests pass; if the official host half cannot run in the browser test without a run-time dependency; or if an existing security test can only pass by weakening it.
Review rounds: 2
