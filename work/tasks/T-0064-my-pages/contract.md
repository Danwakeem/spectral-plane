---
id: T-0064
title: "My pages": a signed-in person lists, opens, takes down and puts back their pages (R-0010 task 5)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
A signed-in person sees the pages their agents published and can open one, take it down and put it back, from `https://app.speck.page/pages`. This is R-0010 §9 "Task 5" (`docs/research/R-0010-sign-in-and-my-pages.md`; read S8 and S9 in §1, §6.1, §6.3 and §7), on top of sign-in (T-0063).

## Scope
- **The list at `/pages`** (replacing T-0063's placeholder): the signed-in account's pages, newest first, 50 a page with a plain "Older" link (the cursor of `listArtifacts`). Per page: title, when made, when last updated, number of versions, and whether it is shown or taken down. Empty: a sentence saying how pages get here (an agent publishes them; keys come in the next task).
- **Whose pages:** a person sees pages whose owner is their account. The house account (GitHub number `HOUSE_GITHUB_ID`) sees the pages with no owner that were not made by `e2e` (S7: no row is rewritten). Nobody sees `e2e` pages or another account's pages. Put this rule in `packages/core/src/capabilities.ts` as a caller kind "signed-in person" beside the key kinds (AP-009); the adapter in `workers/api/src/app.ts` only parses, calls and renders.
- **Open (S9: A):** add-only migration: store a page's link for pages published from now on (the column R-0010 §6.1 names; today only the link's SHA-256 is stored). The list shows **Open** (a plain link to the page on `speck.page`, `rel="noreferrer"`) only for pages that have a stored link and are shown; older pages say that their link was not kept. The stored link is never returned by `/v1`, `/mcp`, `list_artifacts` or any log.
- **Take down / Put back:** a form per page, `POST` with the exact `Origin` and the session token as T-0063 built them. They call the existing capabilities as the signed-in person. A page the founder took down (T-0062) shows that, and has no Put back for its owner. After the action the browser returns to `/pages` with a one-line result.
- Pages are HTML written by the Worker, no script, T-0063's header set and escape function; a page title is written by an agent and is untrusted. Keep `<meta name="referrer" content="same-origin">` wherever a page has a form (T-0063's finding about `Origin: null`).
- Tests per `AGENTS.md`'s table, a browser test of the whole path (sign in through the stand-in, see a page an agent published with a personal key, open it, take it down, see the link answer as unknown, put it back), and a smoke step only for what can be checked without a session. Document in `workers/api/README.md`.
- Out: the keys page (next task), search, deleting, editing, version history, sharing settings, the viewer (`workers/view/src`), `infra/`, governance files, `.github/`.

## Threat model
- A signed-in person must never list, open, take down or put back a page that is not theirs: not by changing a form's page id, a cursor, or a take-down number; a refused action answers as for an unknown page.
- A forged request from another site or from a page on `speck.page` must not take down or put back anything: exact `Origin` and session token on both forms; nothing changes on `GET`.
- The stored link opens a page for anyone who reads it: it must appear only in the owner's own list, never in an API answer, a log line, PostHog, a redirect we build or an error page. A database reader could open such pages (accepted by the founder, S9: A).
- A page title, and anything else an agent wrote, cannot inject markup into the app's pages or forge a link (only `https://speck.page/a/…` built by us is ever linked).
- The session gives no access to `/v1` or `/mcp`, and a key gives none to these forms, as before. A suspended account sees nothing and can do nothing.
- The owner cannot undo the founder's take-down from the app either.
- Out of scope: private pages; limits on viewing.

## Acceptance criteria
1. In a browser test: a person signs in, an agent with that account's key publishes a page, and `/pages` lists it with its title and "shown"; **Open** reaches the page on the viewer.
2. **Take down** from the list makes the page's link answer as an unknown link and the list say "taken down"; **Put back** restores it.
3. The house account's list shows a house page published with a house key and no `e2e` page; a second person's list shows neither that page nor the first person's.
4. Changing the page id in a form to another account's page, or posting without the exact `Origin` or the session token, changes nothing.
5. Existing tests pass with no assertion weakened; `/v1`, `/mcp`, `list_artifacts` answers and every log line hold no link; the guards and the smoke's own tests pass.

## Budget / stopping condition
About 130 tool steps. If Open cannot be offered without returning the link through an existing answer or changing the viewer, stop and report. If the work is clearly more than one reviewable pull request, land the list with take down and put back first and report what is left.
Review rounds: 1
