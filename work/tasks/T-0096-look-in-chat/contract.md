---
id: T-0096
title: A page shown in the chat keeps the default look where the chat app blocks our stylesheet
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
The founder's check of T-0092 in the Claude phone app, 2026-12-15: a page that uses the default look (`<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css">`) is drawn in the chat with no styling at all (browser defaults: serif text, bulleted chart blocks), while a page with its own inline `<style>` is drawn correctly. R-0015 §12 named this risk: the chat app does not honour `baseUriDomains` and/or `resourceDomains`, so the frame's `<base>` or the request to `https://speck.page/_sdk/…` is blocked. Make a page with the default look appear styled in the chat without depending on the chat app allowing any request to our origin.

Start from `workers/api/src/page-preview.html` (`compose`), `workers/api/src/mcp.ts` (the resource, `PAGE_PREVIEW_HTML.replaceAll`), `packages/core/src/look.ts`, `workers/view/assets/_sdk/@speck/look@*/look.css`, R-0015 §3 to §5 and §12, and the browser tests in `workers/view/browser-test/chat-preview.test.mjs`.

This branch starts from T-0095's branch (comments), which changes the same interface file; T-0095 merges first.

## Scope
- The interface puts the text of each published look stylesheet the page links (every version under `workers/view/assets/_sdk/@speck/look@*/`) into the frame as an inline `<style>`, placed by us ahead of the page's html (after our `<base>`, policy and referrer), so the page's own `<style>` rules still win, as they do on speck.page. Which stylesheet goes in is decided by matching the page's html against the closed list of our own look paths; nothing from the page becomes CSS or markup, and the page's html is not rewritten.
- The stylesheet text comes from our own files at build time (one source of truth: the files the viewer serves; a test fails if the text the interface carries differs from the viewer's file for any version). Font and other relative `url()`s in the inlined text are made absolute to the viewer's origin so they still load where the chat app allows it, and fall back to system fonts where it does not.
- The page's `<link>` stays; where the chat app does allow it, loading the same rules twice changes nothing.
- A page that does not link a look gets no added style.
- The frame's policy is unchanged (it already allows inline style). The interface resource's `_meta` is unchanged.
- Browser tests in both host shapes with a host that blocks every request to the viewer's origin: a default-look page is styled (computed font family, a `data-look="bars"` block laid out as bars and not as a bulleted list), the page's own `<style>` still overrides a look rule, and a page without the link is untouched. Keep the existing hostile-page tests passing unchanged.
- Out: the viewer; `/_sdk/` files; any tool's answer or description; flags; pictures (`/i/…`) and `/_sdk/` scripts in the chat (report what else a blocking chat app would break, as a note in the result); governance files.

## Threat model
- The frame's sandbox, the policy at byte 0 and the order (ours before anything of the page's) do not change. The added `<style>` holds only our own published file's text; a page cannot choose, alter or close it (check `</style>` cannot occur in the inlined text; a test asserts it).
- No new request, tool call or message. `tools/list` and every tool answer are byte-identical to before.
- The interface resource grows by the size of the stylesheets (about 40 KB); state the new size.

## Acceptance criteria
1. With every request to the viewer's origin blocked by the host, a page with the default look 0.2.0 (and 0.1.0) is drawn styled in the interface; with requests allowed it looks the same as before.
2. The page's own `<style>` still wins over the look; a page with no look link gets no added style.
3. The inlined text equals the viewer's file for each version (test), and cannot break out of its `<style>`.
4. `npx tsc --noEmit -p .`, the workers, smoke and view projects, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened; `workers/api/README.md` says how the look reaches the chat. After merge: the deploy's smoke passes, and the founder sees the SOTY page styled in the Claude phone app.

## Budget / stopping condition
About 100 tool steps. Stop and report rather than widen if the stylesheet cannot be had at build time without a new build step or dependency, or if an existing security test can only pass by weakening it.
Review rounds: 1
