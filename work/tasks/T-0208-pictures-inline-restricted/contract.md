---
id: T-0208
title: Pictures inline for restricted pages
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Build B2 of the sharing plan as decided (V6: c, with a as fallback): when a restricted page is drawn in the app's frame or in the chat view, its pictures are put into the document as `data:` addresses, so the page as shown carries no picture address and loads nothing from `speck.page`. Read `docs/research/R-0020-*.md` §9 (9.1 to 9.3) and `docs/research/R-0024-invite-to-a-private-page.md` §3 before starting; they are the design. Read no other part of those reports unless you need it.

## Scope
1. Where: the two places a restricted page is drawn, the frame address (`frameRoute` → `previewMyPage` → `previewArtifact`) and `previewArtifact` as the chat view uses it. Only for pages whose visibility is restricted. A public page is drawn exactly as today, byte for byte.
2. What: for each picture that belongs to this page (the `images` rows of its artifact), every exact occurrence of `/i/<imageId>` and of the viewer's full address `https://<viewer host>/i/<imageId>` in the html being sent is replaced by `data:<stored type>;base64,<bytes>`. Match exact text against the page's own known picture ids only; do not parse the html. The stored page is never changed. The work is done in a capability in `packages/core/src/capabilities.ts` (AP-009), with what it needs added to the store interface; adapters stay thin.
3. Budget: at most 2,000,000 bytes of pictures inline per open, as a named constant. Pictures are taken in order of first appearance in the html until the next would pass the budget.
4. Fallback: a picture that would pass the budget, whose address the page builds in any other way, or whose read fails during the open, keeps its address and loads from `speck.page/i/` as today. The page still draws. `/i/` itself is not changed.
5. An older version shown to a person who may read it is treated the same way, with the pictures of the page.
6. Policies: `img-src` already allows `data:` in the frame's and the chat view's policy; change no policy. If you find one must change, stop and report.
7. Docs: `workers/api/README.md` (restricted pages, pictures, the chat view) says what is inline, the budget and the fallback, and what this does and does not gain (R-0020 §9.2, last list).
- Out of scope: `/i/` refusing restricted pages, the public viewer, the page card's picture, screenshots, any change to how pictures are added or made small, any new Cloudflare product or binding. No Browser Run call and no Images call is added.

## Threat model
The boundaries are who may read a restricted page's content, and what the public viewer serves.
- Only a caller who may already read the page (the same check `previewArtifact` makes today) receives inlined pictures. A stranger, a removed person, and a caller of a page that is not shown (archived, taken down, owner suspended) get exactly the answers they get today and no picture bytes.
- Only pictures that belong to this page are inlined. A page that names another page's picture id, or an id that does not exist, gets that text back unchanged: the replacement must never read a picture of another page or another account.
- The stored type comes from the picture's row, not from the page's text; nothing from the html is put into the `data:` address. The replacement cannot be steered by the page's text into producing markup or script (only the fixed forms are matched, and the output is `data:<type>;base64,<base64 text>`).
- Public pages and everything `speck.page` serves are unchanged, byte for byte. No publish key reaches anything new.
- Cost: no new product. One R2 read per inlined picture per open; the budget bounds the bytes held in memory and sent.

## Acceptance criteria
1. A restricted page with pictures in `<img src="/i/<id>">`, in the full-address form and in CSS (`url(/i/<id>)`), opened by its owner in the app's frame and through the chat view's capability, is sent with those occurrences as `data:` addresses of the right type and bytes, and with no `/i/<id>` left for the inlined pictures.
2. An invited viewer gets the same. A stranger and a removed person get what they get today.
3. Over the budget: pictures up to the budget, in order of first appearance, are inline; the rest keep their address. A picture whose read fails keeps its address and the page still draws. An address built by script is left alone.
4. Another page's picture id in the html is not inlined.
5. A public page's frame and chat-view html are byte for byte what they are on `main`.
6. Tests in `workers/api/test/` (workers project) for criteria 1 to 5, and one browser test of the main path (a restricted page with a picture drawn in the app's frame shows the picture and makes no request to the viewer's `/i/`), in an existing `*react*` browser file if one fits. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers` and the browser files you touched pass. Add a step to `scripts/smoke` only if it can be done without a new standing secret; otherwise say so in the result.

## Budget / stopping condition
About 90 tool steps. If the design in §9 cannot be built as written (a policy must change, the store cannot list a page's pictures without a migration that is not add-only, CPU in workerd is clearly over what one request may use), stop and report with what you found. Do not use `git stash`. Never run `playwright install`; run browser files with `npx vitest run --config vitest.browser.config.ts <file>`, one run at a time.
Review rounds: 0
