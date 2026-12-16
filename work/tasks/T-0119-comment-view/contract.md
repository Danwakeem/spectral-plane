---
id: T-0119
title: The commenting view in the app, read-only, and the frame address
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
Build step B2 of R-0019 (`docs/research/R-0019-comments-in-the-browser.md`, decided by the founder as E1 to E5 all "a", FDN-066): a signed-in person opens one of their own pages inside the app, sees it with its comment bubbles beside the list of threads, and reads them. Nothing is written from this view yet (that is B3). This is the first time page HTML, which is untrusted and agent-written, is served on the app's origin, so the frame address and its policy are the heart of the task.

Read first: `AGENTS.md`; R-0019 sections 4, 5, 6.1 to 6.3, 6.6, 7 and 8 (the design; where this contract differs, the contract wins); the review of R-0019 in `work/tasks/T-0114-*/verification.md` (S1 and S5 to S10 are part of this task); `work/tasks/T-0115-comment-library/result.md` (the library you build on); `workers/api/README.md` on `/_api/` rules; `workers/api/app/DESIGN.md`.

## Scope
- **Core (`packages/core/src/capabilities.ts`):** `previewMyPage` and `listMyComments`, each `personOf(...)` followed by the existing capability (`previewArtifact`, `listComments`) with that principal, as `takeDownMyPage` is. No new rule; the adapter never builds a principal (AP-009).
- **Routes (`workers/api/src/app-react.ts`):** `GET /_api/pages/<id>/preview` and `GET /_api/pages/<id>/comments` (with `include: "all"`), under every existing `/_api/` rule. `GET /_frame/pages/<artifactId>?v=<version>` exactly as R-0019 §4.2, with these additions from the review:
  - served only on the app host (`APP_ORIGIN`); on any other host the ordinary unknown-route answer (S9);
  - `Sec-Fetch-Dest` must be exactly `iframe` and `Sec-Fetch-Site` exactly `same-origin`; a request where either is **absent** is refused. Do not copy the line in `jsonBody` that lets an absent `Sec-Fetch-Site` through (S1);
  - `Cache-Control: no-store, no-transform` (S7);
  - every refusal is the app's ordinary unknown-route answer, byte for byte, so an archived, removed, unknown or other account's page cannot be told apart.
- **`framePolicy(viewOrigin)`** beside `previewPolicy`, built from the viewer's imported policy constant, never copied, with exactly the three changes of §4.2. Note that T-0117 gave page answers a page policy with two favicon addresses in `img-src`; start from the constant the chat view's `previewPolicy` starts from and say in `result.md` which one that is.
- **The shell policy** gains `frame-src https://app.speck.page/_frame/` (built from `APP_ORIGIN`) on every shell answer. No other directive changes.
- **The React view** at `/pages/<artifactId>` (the cut-over removed `/next/`; add the address to the shell route list): a route loader, the store of §7.2 in `app/src/lib/comment-view.ts` read with `useSyncExternalStore`, the frame, the list, bubbles on by default (E5 a), Show resolved, Show on page, Reload, Open page, the back link, the caption outside the frame. It imports `workers/api/src/page-comments-lib.js` (tighten its `.d.ts` for what you use). No effect hooks, no timers (FDN-027).
  - Reload is driven from the parent by changing the `<iframe>`'s `key` or `src` (S6).
  - Everything that comes from the page or a note (titles, snapshots, quotes, notes, names) is rendered as text. No node from the parsed document is ever adopted into the app's DOM (S8).
  - The store keeps nothing more sensitive than the app already holds in memory (S5).
- **Getting there (§6.1):** a "Comments" item on the card's menu, for published and archived pages, and the "n open" badge becomes a link to the view. The card itself still opens the public page.
- **Archived or removed page (E2 a):** the list, read-only, with the words of §4.4 and Restore for your own archive; no frame.
- **Labels (§6.3):** your comments read "You", with the badge for where they were typed; agents keep their names.
- **Smoke (`scripts/smoke`, no session there):** the shell policy's new exact value; `/_frame/pages/<e2e id>` without a session gives the unknown-route answer; `GET /_api/pages/<id>/comments` without a session gives 401 JSON. One passing and one failing case each in `smoke.test.mjs`.
- **Docs:** `workers/api/README.md` (routes, the frame address, its header set, the accepted limits below), `DESIGN.md` (the caption rule).
- **Out of scope:** any write from the view (Comment, Reply, Resolve, Copy request), the phone tabs and Sheet (B3; at narrow widths the list may simply sit below the frame), `workers/view/src` (must not change), MCP tools, key routes, governance files, `infra/`.

## Threat model
A hostile page, written by an agent or pasted by its owner, is served inside the signed-in app. It must not be able to: read the session cookie, storage, the form token or the app's document; call `/_api/`; move the top page; leave its frame for another site; load another page of the app with the person's session; be opened as a page of its own or framed by another site. Each row of R-0019 §4.3 that says "blocked" or "refused" is an acceptance case.

Known and accepted, to be stated in the README, not fixed here: the page can take keyboard focus (B3 handles it while composing), can overwrite the clipboard on a click inside it, can reach the network through WebRTC in Chromium (as on `speck.page` today; its own task), can imitate the app inside its labelled box, and can freeze the tab with a busy loop.

The three boundaries: no publish key appears in any new answer; take-down is unchanged and an archived page gets no frame and no preview; what `speck.page` serves is unchanged. If any of this cannot be met without loosening a policy beyond what §4.1 and §4.2 state, stop and report.

## Acceptance criteria
1. Signed in, from a card's menu or its badge, the view opens at `/pages/<id>`; the page shows in the frame with its bubbles; choosing a bubble or "Show on page" works both ways; Show resolved and Reload work; a reload of the browser at that address shows the view again. Shown in Chromium against the real Worker (the T-0107 stack), in light and dark.
2. Every "blocked" or "refused" row of §4.3 holds in a Chromium test against the real Worker with a hostile page, and the shell reports no policy violation of its own.
3. The frame address: the exact header set, tested; `framePolicy` differs from the constant it is built from by exactly the three changes, tested from the import; the body is our part at byte 0 followed by the stored bytes unchanged; refused when `Sec-Fetch-Dest` or `Sec-Fetch-Site` is wrong **and when each is absent**, with a stale `v`, without a session, with `Authorization`, on another host, and for another account's, an archived, a removed and an unknown page, each answer identical to the unknown-route answer.
4. The two `/_api/` reads pass every workerd case of §8 for read routes (no session, another account, `Authorization`, an archived page: preview unknown but list works, a removed page, a suspended account). No key and no secret is in any answer.
5. An archived page shows the list read-only with Restore and no frame; restoring it brings the frame back.
6. `workers/view/src` is unchanged and the viewer's tests pass unchanged; the chat view's suites pass unchanged.
7. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.
8. `result.md` lists what was built, what was not verified (Firefox and Safari are untried, S10), screenshots of the view (wide light, wide dark, narrow), and the founder's steps: open a page with comments on a computer and in Safari on the phone; then open the hostile probe page the executive will publish and see that the app still works.

## Budget / stopping condition
About 250 tool steps. Stop and report if a policy would have to be wider than this contract states, if the view cannot be built without an effect hook or a timer, or if the library from T-0115 needs a change in behaviour (a type tightening is fine).
Review rounds: 2
