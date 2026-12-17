---
id: T-0169
title: Shared with me: a tab on Pages and a scope for agents (invite build 3)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Founder, 2026-12-17 (FDN-083): "we should put the tab for shared with me next to where we have the archive tab". Builds 1 and 2 (T-0166, T-0168) let a person be invited to a private page; an invited person can reach the page only through the invite or their browser history. This task is R-0024's **I3**: the list.

AP-003: the Pages screen's existing tabs and cards, no second list screen. AP-009: what a list may show is decided in the core. AP-017: one browser test of the main path.

## Scope
Build what `docs/research/R-0024-invite-to-a-private-page.md` §2 "I3" lists, with the founder's placement:
- **Store:** `listShared({account, words, before, limit})`: the pages where the account has a grant, the page is shown to a grantee by build 1's rule (live, not archived or taken down, owner not suspended), each row with the role and the owner's display name.
- **Core:** `listMyPages` takes `scope: "shared"`; `listArtifacts` takes `scope: "mine" | "shared"` (default `"mine"`: today's answer, byte for byte). A shared entry adds `role` and `owner: {name}`, never an account id, a public link or the page's key.
- **App:** on the Pages screen (`workers/api/app/src/routes/pages.tsx`) a third tab, **Shared with me**, after Archived, with its count. It appears only when the person has at least one shared page or is on that tab's address (so a founder with nothing shared sees the screen as today). Its cards show the title, whose page it is ("Dana's page") and the role (Can view / Can edit), and open the page view. No folders, pins, tick boxes, bulk actions, archive or visibility controls there: a grant is not a place in a space. Search works within the tab if it is cheap to do with the existing search; otherwise say so and leave it out. The tab has its own address so a reload stays on it (follow how the Archived tab keeps its state; if tabs have addresses that need `SCREENS` / `HOP_ADDRESSES` entries, add them).
- **MCP and HTTP:** `list_artifacts` and `GET /v1/artifacts` accept `scope`; their descriptions gain one sentence. Both adapters answer the same.
- **Tests:** rules in the workers project (what is listed, what is never in an entry, removal, archived / taken-down / suspended-owner pages absent, default scope unchanged); the main path added to the existing invite browser test or one new test (the invited person sees the page under Shared with me with its role and opens it).
- **Docs:** `workers/api/README.md`.
- FDN-027: no `useEffect`, no timers.
- Out: organizations and a left rail; leaving a share from the list ("Remove me"); notifications; sorting options; pictures inline.

## Threat model
1. **The list shows a page the account may no longer see.** A removed grant, an archived or taken-down page and a suspended owner's page are absent on the next load, in the app and for agents.
2. **The list reveals more than the grant does.** No owner account id, no email, no public link, no key label, no folder or pin of the owner's, no other grantees; only title, role, owner's display name and what a view grantee's `getArtifact` already gives.
3. **Another account's shared list is reachable.** The list is always the caller's own; no parameter selects another account (the founder key's `accountId`/`all` options do not combine with `scope: "shared"`, or are refused).
4. **Existing lists change.** Without `scope`, `list_artifacts`, `GET /v1/artifacts`, the Pages tabs, counts, search, folders, pins and bulk actions behave exactly as before; a granted page never appears in "mine" and an owned page never in "shared".
5. **Manager controls leak into the tab.** A shared card offers nothing the role does not allow, and the server refuses those actions anyway (build 1).

## Acceptance criteria
1. A second account with a view grant and an edit grant sees both pages under Shared with me with their roles, opens one, and its agent finds both with `scope: "shared"`.
2. A removed grant drops out on reload.
3. Today's lists are unchanged without `scope` (existing tests pass with unchanged expectations).
4. A person with nothing shared sees the Pages screen exactly as today.
5. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `npm run lint:react`, `npm run build:app` and `scripts/work-check lint` pass. CI is the browser check.

## Budget / stopping condition
About 90 tool steps. Stop and report if the tab cannot be added without changing how the existing two tabs keep their state.
Review rounds: 1
