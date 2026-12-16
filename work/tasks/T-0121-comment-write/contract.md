---
id: T-0121
title: Writing comments from the app's view, Copy request, and the phone layout
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
Build step B3 of R-0019 (`docs/research/R-0019-comments-in-the-browser.md`; founder decisions E1 to E5 all "a", FDN-066): in the commenting view that T-0119 made read-only, a signed-in owner picks a part of their page and comments on it, comments on the whole page, replies, resolves and reopens, copies a request for their agent, and can do all of it on a phone. These are session writes from a screen that shows an untrusted page, so the page must not be able to write, forge, or capture what is typed.

Read first: `AGENTS.md`; R-0019 sections 4.3, 5, 6.2 to 6.5, 7.2 and 8; the review of R-0019 in `work/tasks/T-0114-*/verification.md` (S2, S3 and S8 are part of this task); T-0119's `result.md` and `verification.md` (what the view is today); `workers/api/README.md` on `/_api/` rules; `workers/api/app/DESIGN.md`.

## Scope
- **Core:** `addMyComment` and `setMyCommentResolved`, each `personOf(..., needCsrf)` followed by the existing capability (`addComment` with no `typed`, `setCommentResolved`), as `takeDownMyPage` is. No new rule (AP-009).
- **Routes (`app-react.ts`):** `POST /_api/pages/comments` (new thread: `{csrf, artifactId, version, text, anchor?}`; reply: `{csrf, artifactId, threadId, text}`) with its own body bound of 20,480 bytes, and `POST /_api/pages/comments/resolve`, under every existing `/_api/` write rule (strict session cookie, form token, exact `Origin`, `Sec-Fetch-Site`, JSON content type, no `Authorization`, no CORS). The other routes keep 2,048 bytes. Nothing in a body can set the label: a session's comment is stored `via: session` with no `typed`.
- **The view:** Comment (the frame's crosshair, the hint, picking a part), Larger part, the snapshot "as recorded", whole-page comment, Save, Cancel, Escape, Reply, Resolve, Reopen, each through a router action that revalidates (R-0019 §7.2). Refusals show the core's words. No effect hooks, no timers (FDN-027). Everything from the page or a note is rendered as text.
- **A forged pick** from the page is treated as R-0019 §4.3 says: believed only while the person is picking, resolved in the stored HTML, and its snapshot shown before Save. Nothing the frame says saves, resolves, replies or sends.
- **Focus (review S2):** while the compose card, a reply box or any text field of the view has focus, a page that calls `focus()` must not receive the person's keystrokes. Bring focus back from a `blur`/`focusout` event, or take the frame out of reach while composing (for example hidden or covered and not focusable), without a timer. If neither can be made to work in Chromium, stop and report; a warning alone is not enough.
- **Copy request (E3 a, review S3):** on a thread, and as a tick box on the Save card (off by default), copy exactly what `askText` builds, inside the click. Because a page can overwrite the clipboard on a later click inside it, the "Copied" message shows the copied words in full so the person can compare what they paste, and says to paste before clicking in the page. Say this limit in the README.
- **Phone (E4 a):** under 768 px, two tabs under the bar, Page and Comments (n); a bubble press switches to Comments with that thread chosen; Show on page switches to Page and lights the part; picking a part opens the compose card in a shadcn Sheet from the bottom; buttons 40 px; nothing scrolls sideways; the frame scrolls inside its own box.
- **Smoke (no session there):** `POST /_api/pages/comments` with another `Origin` gives 403, and without a session gives 401, each with one passing and one failing case in `smoke.test.mjs`.
- **Docs:** `workers/api/README.md`, `DESIGN.md`.
- **Out of scope:** sharing or any writer other than the owner (R-0020), deleting a thread, `workers/view/src` (must not change), MCP tools, key routes, the frame address and its policy (unchanged from T-0119), governance files, `infra/`.

## Threat model
The view shows an untrusted page beside controls that write with the person's session. The page can post bridge messages, take focus, overwrite the clipboard on a click inside it, and imitate the app inside its box. It must not be able to: cause any write (a comment, a reply, a resolve) or choose its text or anchor without the person seeing the snapshot and pressing Save; receive keystrokes meant for a note; reach `/_api/` (unchanged from T-0119); set a comment's label. Another site must not be able to write either: every write case of R-0019 §8 holds. No publish key appears in any answer; an archived or removed page refuses writes with the core's words and is not distinguishable from an unknown one where it was not before; what `speck.page` serves is unchanged.

## Acceptance criteria
1. In Chromium against the real Worker: pick a part, save, and see bubble #N labelled "You"; the same comment reads with the person's name and "Signed in" in the chat view; whole-page comment, reply, resolve and reopen work; refusals show the core's words; Escape cancels.
2. A hostile page that posts forged picks, bubble presses and other messages causes no write; a forged pick during picking resolves to a real part whose snapshot is shown before Save.
3. A hostile page that calls `focus()` in a loop while a person types a note and a reply: every character lands in the app, tested in Chromium.
4. Copy request puts exactly `askText`'s words on the clipboard and shows them; tested.
5. Every write case of R-0019 §8 in workerd for both routes: no session, another account's page, `Authorization`, wrong `Origin`, wrong content type, missing and wrong token, archived, removed, suspended; 20,480 bytes accepted and 20,481 refused; `via: session` and `author.kind: person` stored; no body field sets `typed` or the label; the daily and per-page limits count against the account.
6. At 390 px: the tabs, the Sheet, 40 px buttons, no sideways scroll, tested.
7. `workers/view/src` is unchanged; the viewer's and the chat view's suites pass unchanged; T-0119's tests pass (any changed assertion is named and justified).
8. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.
9. `result.md`: what was built, what was not verified (Firefox, Safari), screenshots (wide compose, phone tabs, phone Sheet), and the founder's steps: on the phone, one comment on a part and one on the whole page; then paste a Copy request into Claude and see it act on that one thread only.

## Budget / stopping condition
About 250 tool steps. Stop and report if keystrokes cannot be kept in the app without a timer, if a write would need a looser rule than the existing `/_api/` write rules, or if the frame's or the shell's policy would have to change.
Review rounds: 2
