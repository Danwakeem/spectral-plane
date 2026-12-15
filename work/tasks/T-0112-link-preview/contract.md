---
id: T-0112
title: The link preview shows the page's screenshot, and speck.page gets the planet as its favicon
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Build task B3 of `docs/research/R-0018-app-in-react.md` (§13 item 3; design in §8, all of it) with the founder's decisions D3 to D7 and A7 (R-0018 §2, §14; FDN-061): a page that has no preview picture tag of its own, and has a screenshot (T-0110), is served with our `og:image` tags added at one fixed place, and the screenshot answers at `https://speck.page/a/<linkId>/preview.jpg`. Founder, 2026-12-15: "Start the link-preview task." Also from the founder the same day: "We should also add a favicon for the site that is the planet from our logo": this task adds it on `speck.page` (the app's own favicon is T-0113's).

Read first: `AGENTS.md`; R-0018 §8 (all), §7.4, §7.5, §12, §13 item 3; `workers/view/README.md`; `workers/api/README.md` (images, screenshots); `work/tasks/T-0110-screenshots/result.md` and `verification.md`; `workers/api/src/share-metadata.ts`, `workers/api/src/view.ts`, `workers/view/src/index.ts`, `workers/view/src/header-constants.ts`.

## Scope
- `versions.preview_slot` (add-only migration; T-0110 left it to this task): decided once at publish and revise by the existing `HTMLRewriter` pass, exactly as §8.2 (the page's own `og:image`, `og:image:url`, `og:image:secure_url`, `twitter:image`, `twitter:image:src` in any `<meta>`, whatever its content, means add nothing; no explicit `<head>` start tag or a failed parse means add nothing; `twitter:card` recorded separately, A7). Versions published before this task get the slot by a rule you state and test (a default of "add nothing" is acceptable if a later publish or the catch-up fixes it; say which).
- `resolve` returns the slot and whether a screenshot exists; the viewer adds the fixed tag string of §8.3 right after the first `<head …>` start tag, only when the slot is 1 or 2 and a screenshot exists. Nothing from the page goes into the added string. Everything else is the stored bytes: prove it (served bytes with the one added string removed equal the stored bytes; slot 0 is byte for byte as stored). A page the pass would change in any other byte gets slot 0.
- `GET /a/<linkId>/preview.jpg` through a new RPC `resolvePreview(linkId)` with the same rule as `resolve`: the viewer's fixed header set as for `/i/`, `Content-Type: image/jpeg`; `?v=` ignored.
- **Take-down (D6):** after a take-down by the owner, and after the founder's take-down, `/a/<linkId>`, `/a/<linkId>/preview.jpg` and the page's `/i/…` pictures all answer the unknown-link answer, byte for byte; after put-back all answer again for the same version. A suspended owner likewise.
- **Favicon on `speck.page`:** the planet from `docs/brand/prism-orbit.svg` (planet only, as T-0107 used it in the app's top bar: `workers/api/app/`), served by the viewer at `/favicon.ico` and/or `/favicon.svg` with the viewer's header set and a sensible cache header. It is what a browser shows for a page that names no icon of its own; **nothing is added to any page's HTML for it**, and a page's own `<link rel="icon">` (a `data:` icon) keeps working. The viewer's page policy must already allow the browser's own favicon request, or you say exactly what directive is needed and why; no directive gets looser for scripts, frames or connections. It must not shadow `/a/`, `/i/`, `/s/`, `/_sdk/` or `robots.txt`.
- FDN-028's comment ("the platform injects nothing into artifacts") in `share-metadata.ts`, both READMEs and the MCP tool words (`publish_artifact`/`revise_artifact`/`add_preview_image`: "if you write no `og:image`, the page's screenshot is used") are updated. Tool-description wording changes must stay true for a page with no screenshot yet.
- Capability logic in `packages/core/src/capabilities.ts` and the store (AP-009); adapters thin.
- Tests: viewer tests (`workers/view/test/`) for each case of §8.2, §8.3, §8.4 and take-down/put-back; a browser test only if something a person sees changes; `scripts/smoke` steps (production runs as the house key `e2e`, whose pages get no screenshot: so prove the slot-0/no-screenshot path and the take-down half there, per R-0018 §12.4; passing and failing harness cases). `scripts/deploy-guard` if the viewer's served set is checked there.
- No feature flag (FDN-063). No new binding, product or charge (AP-025).
- Never change a file in another task's folder. Stage files by name. Do not modify `AGENTS.md`, `opencode.jsonc`, `.opencode/**`. Real `npm install` in this worktree. Another task (T-0113) is changing the app's routes in `workers/api/src/app*.ts` and `workers/api/app/` at the same time: keep out of those files.
- Out: the app (`workers/api/app/`), the cut-over, folders, comments in the browser, `infra/`.

## Threat model
- **What the public viewer serves (boundary).** One fixed string is added, built in code from the link id already matched by `resolve` and an integer. No page content can reach it or move it. A page with its own tag is never changed. Byte equality is tested.
- **Take-down (boundary).** The new address answers only when the page answers. Tested for owner take-down, founder take-down, suspension and put-back.
- **A new public picture.** The screenshot shows only what the link shows anyone; it is reachable only by someone who holds the link id. No image id or key is exposed. `robots.txt` rules are unchanged.
- **Header set.** The new answers carry the viewer's fixed set; the favicon exposes nothing and sets no cookie.

## Acceptance criteria
1. A page without its own preview tag and with a screenshot is served with exactly our tags after `<head>`, otherwise byte for byte as stored; with its own tag (even empty or doubled), with no `<head>`, or with no screenshot, it is byte for byte as stored (tests).
2. `/a/<linkId>/preview.jpg` serves the current version's screenshot with the fixed headers; unknown, taken-down (owner and founder) and suspended answer the unknown-link answer; put-back restores (tests).
3. `speck.page` serves the planet favicon; no page's bytes change for it; no existing route is shadowed (tests).
4. Every existing test passes with no assertion changed, except assertions that pinned the absence of a favicon or the old tool words (list each).
5. `npx tsc --noEmit -p .`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard`, `bash scripts/deploy-guard.test.sh`, `scripts/work-check lint` pass. After merge: the smoke passes, and the founder pastes a link into Slack or a chat and sees the screenshot.

## Budget / stopping condition
About 200 tool steps. Checkpoint with a commit if near a limit (AP-023). Stop and report if `HTMLRewriter` cannot leave untouched bytes unchanged for ordinary pages, if the favicon needs a looser policy for scripts, frames or connections, or if the take-down rule cannot be made identical for the new address.
Review rounds: 2
