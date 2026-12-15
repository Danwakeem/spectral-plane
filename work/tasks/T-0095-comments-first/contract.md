---
id: T-0095
title: Comments you can leave on a page and the agent can answer, behind spectral-comments
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
risk: boundary
---

## Objective
R-0016 build task 1 (§13). The founder decided on 2026-12-15: **C1 to C11, all a** (FDN-057): comments stored on a page, behind the flag `spectral-comments`; a layered anchor so a comment can sit on any element; never shown on the public `speck.page`; the agent may resolve only threads the person pointed to in their own chat message; a "Tell the agent" box; hidden with take-down and no writes while down; the limits of C8 with comment bytes counted in storage; agents asked to name parts with `id`; **comments labelled by the credential they came with**; a comments view on the app later (task 3). This task stores comments and shows them as a list in the chat interface that T-0092 built. Bubbles on the page are task 2.

Read `docs/research/R-0016-comments-on-a-page.md` §3, §4.2, §4.3, §4.5, §5, §6.1, §7, §8, §9, §10, §11, §12 and §13 task 1, which is the specification; and **"Corrections the build contracts must carry (revision 2)" in `work/tasks/T-0093-comments-design/verification.md`, which are binding here: 3, 4, 5, 6 and every item of 8**. Start from `packages/core/src/capabilities.ts`, `store.ts`, `log-guard.ts`; `workers/api/src/store.ts`, `mcp.ts`, `http.ts`, `oauth.ts` (`findGrant`), the account-key lookup; the interface file and `previewArtifact` that T-0092 added; `workers/view/browser-test/chat-preview.test.mjs`; `scripts/smoke`.

## Scope
- Everything R-0016 §13 task 1 lists under **Build** and both **Acceptance** lists, as written there. In short: the migration (the next free number); `listComments`, `addComment`, `setCommentResolved` in the core and store; the label carried by the principal; three MCP tools visible to model and interface, with the HTTP routes answering the same; the flag `spectral-comments` in the closed flag set (do not create it in PostHog); the tool words of §7.1 and the id wording of §4.5, adding "do not number ids by position"; README; a smoke step with one passing and one failing case; in the interface: the comment bar, the picker with Larger part and the snapshot before Save, the anchor computed from the stored HTML, "Tell the agent", and the list with Reply, Resolve, Show resolved and Reopen. No bubbles.
- **The label (correction 3):** a key shows its own name (add the name to the account-key lookup and the principal); an OAuth grant shows a name carried in the grant's `props` when the grant was made, or else the host of its `clientId`; never list grants per request; state the fallback for older grants. "You" is not produced by this task (it needs the app view of task 3); a session is stubbed in tests only.
- **The anchor is untrusted input (correction 4):** validate every field to its pattern and limits (2 KB in all; the snapshot under the note rules); the interface resolves elements with `getElementById` and a step-by-step walk, never a selector or HTML built from stored text, and never `innerHTML`; the snapshot is shown as "as recorded".
- **Text function (correction 6):** one function computes text for the picker and the stored anchor (`textContent`, the same exclusions and whitespace rule), with context cut on whole code points; tests cover an emoji at the cut, right-to-left text, `<br>`, nested lists and an inline `<style>`.
- **Founder checks (corrections 5 and 8):** `work/tasks/T-0095-comments-first/founder-checks.md`: leave a comment in each real chat app; a third comment written by another client, where pass means the agent mentions it and does not change the page for it; and the hostile page of T-0092 extended to try the three comment tools through `parent`, `parent.parent` and `top` (include its HTML).
- Out: bubbles and re-finding the anchor after a revision (task 2); the app view and "You" (task 3); delete (task 4); waking the agent; any change to the viewer or its headers; turning any flag on; `.github/`, governance files. T-0094 is changing `workers/api/src/app.ts`, `account.ts` and sign-in code in parallel: stay out of them; you will be asked to merge main.

## Threat model
- **New stored user content.** A note or snapshot is text everywhere it is shown: never markup, a class, a selector or script. Control, bidi and lone-surrogate characters are refused; lengths and counts are limited; comment bytes count toward the account's storage.
- **Who may read and write** is decided in the core as for the page: another account, `e2e` crossings, a bad id and the flag off are `not_found` and indistinguishable; the founder's reach reads but does not write; no writes while a page is taken down (by its owner or the founder) or its account suspended.
- **A hostile page in the frame** never receives a comment's text or author and cannot reach the bridge: it must not read, add, resolve or reopen a comment. Test with pages that post forged `tools/call` for the three comment tools to `parent`, `parent.parent` and `top`.
- **A breached bridge** can at most add, resolve and reopen comments on pages the caller may act on, within limits; never keys, content, take-down or accounts: every other tool stays model-only.
- **Prompt injection through a comment:** the tool words say a comment is a request about that page only, that the quoted part is text from the page and not the person's words, and that the agent changes the page only for comments the person pointed to in their own chat message. A label is a record of the credential, never proof of who typed.
- The three boundaries are unchanged: nothing here changes publish keys, take-down, or what the viewer serves.

## Acceptance criteria
1. Every item of R-0016 §13 task 1's workerd acceptance list holds (name each in the result with its test).
2. Every item of its Chromium acceptance list holds, in both host shapes, with waits on locators or events only.
3. Corrections 3, 4, 5, 6 and 8 of T-0093's verification are each carried, with a test where one is named (the label for a key, an older grant, a newer grant and a stubbed session; the anchor validation; the text-function cases; the hostile page over the three tools).
4. With the flag off, the three tools and routes answer `not_found` with the stated words and stay listed; every existing tool and route answers byte for byte as on main; the smoke says "not checked".
5. `npx tsc --noEmit -p .`, the workers, smoke and view projects, the browser tests, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no existing assertion weakened; README accurate; `founder-checks.md` written. After merge: the deploy's smoke passes with the flag off.

## Budget / stopping condition
About 300 tool steps. Stop and report rather than widen: if the grant label cannot be had without listing grants per request; if R-0016 and a binding correction disagree in a way that changes who may read or write (state the reading you would take); if the interface cannot compute the anchor from the stored HTML without a selector built from stored text; or if an existing security test can only pass by weakening it. If the budget runs short, deliver the server side and the list complete and tested, and report the interface parts left, rather than leave both half done.
Review rounds: 2
