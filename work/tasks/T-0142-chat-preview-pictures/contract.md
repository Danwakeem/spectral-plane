---
id: T-0142
title: Pictures show in the chat preview when the chat app blocks the page's base address
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-16: in the Claude app, the chat preview (`show_page`) of a page with a picture added through `add_image` showed an empty box where the picture should be. The same page shows the picture on speck.page.

Likely cause (check it first, and say in `result.md` what you found): the page writes the picture as `<img src="/i/<imageId>">`. The preview puts the page in a sandboxed `srcdoc` frame and relies on `<base href="https://speck.page/">` (`compose` in `workers/api/src/page-comments-lib.js`) to resolve that address. A chat app whose own policy refuses the frame's `<base>` (the case T-0096 already handled for the look stylesheets by putting their text in) leaves `/i/…` resolving against the chat app's own address, so nothing loads. Profile pictures in the comment list, which use a full address, do show in the Claude app.

Read first: `AGENTS.md`; `workers/api/src/page-comments-lib.js` (`compose`, `looksOf`, `FRAME_SCRIPT`); `workers/api/src/page-preview.html`; `workers/api/src/app-react.ts` (`composed`, the same function for the app's comment view); `workers/view/browser-test/chat-preview.test.mjs` (how a host that blocks the base is tested for the look); `workers/api/README.md` on the preview.

## Scope
- In the composed frame document, a picture address that points at our own pictures (`/i/<imageId>`, written as a path) resolves to the viewer's origin (`https://speck.page/i/<imageId>`) without depending on `<base>`. Cover `img src`, `img srcset`, and `source srcset` inside `picture`. SVG `<image href>` and the Open Graph tags are not needed. CSS `url(/i/…)` in a `style` attribute or `<style>`: do it if it is simple and safe, otherwise list it in `result.md` as not covered.
- Choose the way that keeps comment anchors working (anchors are found by path and text in the stored html; do not change the structure or text of the page). Say in `result.md` why the way you chose is safe.
- Only the closed shape `/i/` followed by a picture id (the id alphabet and length the viewer accepts) is rewritten, and only to the viewer origin the server put in. Nothing a page writes may steer the address anywhere else.
- Both callers of `compose` behave the same (the chat preview and the app's comment view).
- The frame's own policy (`policy`, from the viewer) is unchanged. Do not loosen any content security policy, and do not change the resource's `_meta.ui.csp`.
- **Test:** in `chat-preview.test.mjs` (or beside it), with a host that refuses the frame's `<base>` exactly as the existing look test does, a page with `<img src="/i/<id>">` of a real stored picture shows the picture (`naturalWidth > 0`). And a picture address of any other shape is left exactly as written.
- Update `workers/api/README.md` where it describes the preview.
- No timers (FDN-027).

## Threat model
The page html is untrusted and written by an agent. The risk is a rewrite that lets a page make the preview request an address it could not request before, or that breaks out of an attribute. Hold: rewrite only an exact, fully matched `/i/<id>` value to the fixed viewer origin; anything else untouched; the frame's policy still limits pictures to `https://speck.page/i/`, `/_sdk/`, `data:` and `blob:`. The frame stays sandboxed with `allow-scripts` only.

## Acceptance criteria
1. With a host that blocks the frame's `<base>`, a page's `/i/<imageId>` picture shows in the preview.
2. With a host that allows it, nothing changes for the person.
3. Comment anchors on existing pages still land on the same parts (existing comment tests pass).
4. `npm run check`, `npx vitest run --project workers`, `npm run test:browser`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 60 tool steps. If the cause is not the one above, stop and report what you found instead of guessing.
Review rounds: 1
