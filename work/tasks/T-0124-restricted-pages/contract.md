---
id: T-0124
title: Restricted pages for the Personal space, and new pages start restricted (R-0020 B1)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Build task B1 of `docs/research/R-0020-sharing-visibility-organizations.md` (revision 2; founder decisions FDN-068): a page is either public (served at its `speck.page` link, as today) or restricted (served only in the app and the chat view, to its owner for now). New pages start restricted unless the person has chosen otherwise in Account. Existing pages stay public, byte for byte.

Read first: `AGENTS.md`; R-0020 §3.1, §3.3, §5.1 (only the columns B1 adds), §7 (all), §8.4, §13 B1, §15 (notes S1, S3, S4, S5, S12, the loader); `workers/api/README.md` and `workers/view/README.md`. Read no other section of R-0020 unless you need it. T-0123 (merged) already built the hop and `HOP_ADDRESSES` in `workers/api/src/app.ts`, including `/pages/<id>`: use it, do not build a second one.

## Scope
Everything in R-0020 §13 B1 "Build", as written there. In short, and with the review's additions:

- **Data:** migration `0021`: `artifacts.visibility` (NULL is public) and `accounts.new_pages` (NULL is restricted). Add-only.
- **What `speck.page` serves:** the store reads behind the viewer (`readLinked`, `readLinkedPage`, `readLinkedScreenshot`, `isLinkLive`, `readLinkedSlots`, `changeSlotAsGuest`) and **both** screenshot queries (`screenshotCandidates`, and `screenshotTargetOf`'s `live`) gain the condition. A restricted page answers exactly as an unknown link at `/a/<linkId>`, `preview.jpg` and `/s/<linkId>`: same status, headers and bytes. `workers/view` does not change.
- **Publishing:** `publishArtifact` takes the default from `accounts.new_pages`; accepts `visibility: "restricted"`; refuses `visibility: "public"` with the words of §7.2. A house key or `e2e` (no owner) publishes public as today unless it asks for restricted. The answers of §7.3 on MCP and `/v1`, the same on both. `getArtifact` adds `visibility` and `appUrl` (leave `role` and `space` to B3).
- **The person's switches:** `setMyPageVisibility` and `setMyNewPages` in the core, as `/_api/` writes under every existing `/_api/` rule. Only a session can make a page public; no key, tool or `/v1` route can.
- **The app:** the page view and frame address serve a restricted page to its owner; the view's loader reads one page through `readMyPage` (`GET /_api/pages/<id>`) instead of the whole list. Coming back to `/pages/<uuid>` after signing in (S12): extend `resumeTarget` to that one exact pattern, nothing else. The card's Private / Public badge and the switch with its warnings (§8.4; S4, S5). Open and Open page go to the app's view for a restricted page. Account → New pages. Follow `workers/api/DESIGN.md` and FDN-027.
- **Words for agents:** the `publish_artifact` description and the server instruction line of §7.3. **Also (review of T-0122, note 1):** a restricted page cannot save or read state, because `/s/` answers unknown for it and the frame blocks network calls. Say so in the words that teach state (`publish_artifact`, `set_state` and wherever else state is taught), in one plain sentence, so an agent does not build a stateful page that is restricted. Do not make state work for restricted pages in this task.
- **Existing tests (review note 7):** many tests publish with a person's key and expect a `speck.page` link. Do not loosen any assertion. Where a test needs a public page from a person's key, its setup sets that account's new pages to public (a test helper over `setMyNewPages` or the store); the test's assertions stay as they are. List in `result.md` every existing test file you touched and why. Every existing `workers/view` test passes with no change at all.
- **Tests:** workerd: each store read and both screenshot queries, for public, restricted, switched to restricted, and switched back (same bytes as a page that was never restricted); publish defaults and refusals on both adapters; the switches' authorization (a key, another account, no token, wrong Origin are refused); no Browser Run stand-in call for a restricted page while other pages still get one. Chromium: publish with the default, open the returned app address signed in, from another origin, and signed out (sign in, land on the page); switch to public and open the link; switch back and the link answers unknown. Smoke: an `e2e` page published restricted answers unknown at `/a/`, `preview.jpg` and `/s/` byte for byte with a never-existing link, and its `viewUrl` is an app address; one passing and one failing case each.
- **Docs:** `workers/api/README.md`, and `workers/view/README.md` only where it describes what a link answers.
- **Out of scope:** organizations, invites, grants, `roleOf`, inline pictures (B2: until then a restricted page's pictures load from `/i/` by address, which is the founder's chosen fallback), state for restricted pages, `workers/view` source, governance files, `infra/`.

## Threat model
The boundary is what the public viewer serves. After this task a restricted page's HTML, title, link-preview tags, screenshot, state and existence must be unreachable on `speck.page`, and its answers there must not differ in any byte or header from an unknown link's, including right after a switch (think about caches: `Cache-Control` on page, `preview.jpg` and state answers, and anything Cloudflare caches). A publish key must never widen: it cannot make a page public, cannot change the account's default, and cannot read another account's restricted page (the answer is `not_found`, as for an unknown id). Take-down is unchanged: an archived page serves nothing whether public or restricted, and switching visibility never puts an archived page back. The switch to public is a write a hostile page must not be able to cause: it stays behind the form token, exact `Origin` and `Sec-Fetch-Site` rules. The resume target after sign-in must accept only `/pages/<uuid>` (and what it accepts today), never an address from outside.

## Acceptance criteria
1. With the default (restricted), a page published by a person's key returns an app address; it opens there for its owner, also when the address is clicked on another site and after signing in from signed out; and it answers the unknown-link answer, byte for byte, at `/a/`, `preview.jpg` and `/s/`. Tested in workerd and Chromium.
2. Made public in the app, it serves at its link with the same bytes as a page that was never restricted; made restricted again, the link answers unknown at once. Existing pages (NULL) are unchanged.
3. No key, tool or `/v1` call can make a page public or change the default; another account's restricted page is `not_found` everywhere. Tested on both adapters, which answer the same way.
4. A restricted page gets no screenshot call, and public pages still do (both queries tested).
5. The agent-facing words say what a restricted address is and that restricted pages have no state.
6. Every existing `workers/view` test passes unchanged; no existing assertion elsewhere is loosened; `result.md` lists the touched test files and why.
7. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.
8. `result.md`: what was built, what was not verified, and the founder's steps (have an agent publish a page; open its address on the phone; open it in a private window and sign in; make it public and open the link; Account → New pages), with a plain note that from this deploy the founder's own new pages are restricted and stateful pages need "Anyone with the link".

## Budget / stopping condition
About 300 tool steps. Stop and report if the unknown-link answer cannot be made byte-identical without changing `workers/view`, if any cache could serve a restricted page's bytes after the switch, or if an existing test can pass only by weakening its assertion.
Review rounds: 2
