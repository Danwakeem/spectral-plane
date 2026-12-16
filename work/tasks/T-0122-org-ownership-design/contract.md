---
id: T-0122
title: Design, R-0020 revised for the founder's decisions (organizations own pages; restricted by default)
status: in-review
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
The founder answered R-0020's decisions on 2026-12-16. Two answers differ from the design's recommendations and change what is built, so the design is revised before any build contract is written. Their words:

- "V1 I am a bit on the fence about but I'll try recommended for now." → V1 a: restricted pages are shown only in the app's page view and the chat view.
- "V2. I think view only should allow a view and comment bit without edits." → V2 a: view means see and comment, no edits.
- "V3 organizations should own the page. We should take inspiration from notion or Excalidraw how the personal/org pages work. I think maybe we have a place on the management page we can drag/move the page to that represents an organization directory that can how its own folders and what not." → V3 b: an organization can own pages, with its own space in the app that has its own folders, and a page can be moved (dragged) between the personal space and an organization's.
- "V4 recommended." → V4 a: one invite link admits one person.
- "V5 it should be b but configurable at the user and org level." → V5 b: a new page is restricted unless made public, and the default is a setting on the person and on the organization.
- "V6 lets go with c and a as fallback." → V6 c: a restricted page's pictures are put inline in the document shown in the app; fall back to V6 a (still served at their unguessable address) where c cannot work.
- Earlier the same day: "Invite should come via an invite link that they share however they like" (no email).

Deliver a revised `docs/research/R-0020-sharing-visibility-organizations.md` (edit it in place; keep what stands, change what the decisions change, and add a short "Revised 2026-12-16" note at the top listing what changed), carrying the independent review's notes (`work/tasks/T-0120-sharing-design/verification.md`, S1 to S11 and F1 to F4) into the text and the build tasks. Docs only; no product code.

Read first: `AGENTS.md`; R-0020 as merged and its review; T-0118's `result.md` (folders: tables, capabilities, the Pages screen, dnd-kit), T-0119's and T-0121's `result.md` (the page view, the frame address, writing); `packages/core/src/capabilities.ts` (`mayActOn`, `personOf`, folders, limits); how Notion's teamspaces and private pages and Excalidraw+'s personal and team workspaces present personal versus shared spaces, with sources and dates, only as far as it informs a choice.

## Scope
- **Organizations own pages (V3 b).** The owner of a page is a person or an organization. Decide and state: who in an organization may publish into it, revise, archive, restore, change sharing, move a page in or out, and delete folders (roles: say whether owner and member are still enough or an "admin" is needed, and keep it as small as the founder's words allow); what an agent's key or OAuth connection acts as when it publishes (a person; how a page lands in an organization: a parameter, a default, or only by moving it in the app); storage and daily limits per organization versus per person; what happens to an organization's pages when a member leaves, when the last owner leaves, and when the organization is deleted (nothing is silently deleted or made public); moving a page between spaces (who may, what happens to its grants, comments, folder, link and visibility; that a move never makes a page more visible without the mover seeing it); take-down for organization pages.
- **The organization's space in the app.** A switcher or sidebar between "Personal" and each organization (take what fits from Notion and Excalidraw, name what you took); each space has its own folders (T-0118's model extended, not a second implementation: AP-003); drag and drop and "Move to…" between folders and between spaces; "Shared with me"; what a member, a non-member with a grant, and a stranger see. Sketch the screens in words, wide and phone, within `workers/api/app/DESIGN.md`.
- **Default visibility (V5 b).** A setting on the person and on the organization ("new pages are: restricted / public"), where it lives in the app, and which wins for a page published into an organization. Since a restricted page has no working `speck.page` link (V1 a), say exactly what `publish_artifact`, `/v1` publish and the chat view return and tell the agent for a restricted page (an app address through the hop page of review note S1; the words in the tool descriptions and server instructions), what the house smoke key does, and what happens to every existing page and to the founder's own account on the day this ships (existing pages stay public; say what the founder's default starts as and why).
- **Pictures (V6 c, a as fallback).** How pictures are put inline for the app's page view and the chat view (size limits against the 1 MiB document and the frame's policy; where the cost falls; what "cannot work" means precisely and what happens then).
- **View means see and comment (V2 a), one person per invite link (V4 a), V1 a:** confirm the authorization table (§5.3, §5.4) for the new owner kinds and roles, for every existing capability and for owner, organization owner, organization member, editor, viewer, stranger, link holder, suspended account, archived and founder-removed pages. Fix what the review found: the strict session cookie and shared links (S1), the screenshot queries (S3), no account ids to collaborators (S6), a removed organization owner rejoining through an old invite (S7), granting to an organization one is not in (S8), invite acceptance as one conditional write and a cap on grants (S9), the view's loader reading only one's own page list. State plainly the three facts the review asked the founder to know: the `founder` key reads every page; edit on a public page changes what everyone sees; previews already posted are not recalled.
- **Build tasks, re-cut and in order,** each with scope, risk, acceptance, founder steps and what it needs from tasks already merged, so that the first ships something the founder can use alone, and saying which can be built in parallel. Keep each small enough for one worker and one review.
- **Decisions for the founder:** only what is still open and changes what is built, each with options, a recommendation and a one-line reply format. Do not reopen V1 to V6.
- Cost against the Free plan (target $0); sources read with addresses and dates; what you could not verify.

## Acceptance criteria
1. The revised document records the founder's answers as decided, and a reader can tell what changed from the first version.
2. Organization ownership, the organization's space, moving between spaces and the default-visibility setting are specified precisely enough to implement without another design round, including the authorization table and what agents are told for a restricted page.
3. Every numbered note of the T-0120 review is either carried into the text or a build task, or answered with a reason.
4. Build tasks and any remaining founder decisions are concrete enough to become contracts.
5. `scripts/work-check lint` passes; no product code, test or governance file changes.

## Budget / stopping condition
About 150 tool steps. Stop and report if organization ownership cannot be added without a second folder or authorization implementation beside the existing ones, or if anything would need a paid product.
Review rounds: 1
