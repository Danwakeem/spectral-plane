---
id: T-0120
title: Design, sharing a page, who may see it, and organizations
status: in-review
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
A design, `docs/research/R-0020-sharing-visibility-organizations.md`, for what the founder asked on 2026-12-16, in their words:

- "we should add the ability to invite other people to contribute to a site so they can comment and things like that with their agents";
- "a visibility policy for pages so you can have a page that's only visible to you when you're authenticated for people you've shared explicitly shared the page with and then you can have public where anybody can see it. I don't think I want public edit yet";
- "users are part of an organization and can belong to many organizations and you can set up organizations. This way if a company wanted to put their knowledge on these sites, then they could invite a team to an organization. And then when you grant share access you can specify that you want anyone in the organization to be able to view or edit the page."

Today every page has one owner account, anyone holding the link may view it, and only the owner (by key, OAuth connection or session) may change it or comment. This design settles the model, the one hard technical question (how a page that is not public is served), and gives build tasks in an order that ships something useful early. Docs only; no product code.

Read first: `AGENTS.md`; `workers/api/README.md` and `workers/view/README.md`; `packages/core/src/capabilities.ts` (`mayActOn`, `personOf`, the principal, accounts, keys, sign-in, comments, folders); `workers/api/migrations/`; R-0010 (accounts and sign-in), R-0011 (OAuth for connectors), R-0016 (comments, who writes, labels), R-0019 (the app's frame address, the first place a page is served to a session) and its review in `work/tasks/T-0114-*/verification.md`; T-0119's contract and result if merged; R-0007 (shared state: "anyone holding the link may read and change state").

## Scope
- **The model, in the smallest form that meets the ask.** People, organizations (a person in many; who may create one, invite, remove, leave; roles, and whether more than "owner" and "member" is needed now), who owns a page (a person or an organization; what happens to pages when someone leaves or an organization is deleted), and a page's access list: visibility (private to me, shared, public) plus grants to a person or to everyone in an organization, each "view" or "edit". Say exactly what "edit" allows (revise, comment, resolve, archive, put back, change sharing, see versions, state, pictures) and what stays with the owner. No public edit. Compare with how two or three known products model this (for example Notion, Google Docs, GitHub) only as far as it informs a choice, with sources.
- **Serving a page that is not public: the hard part.** `speck.page` serves untrusted pages with no cookie and no storage of its own, on purpose. Compare at least: (a) non-public pages are shown only inside the app through the session-gated frame address of R-0019 (nothing new on `speck.page`); (b) a signed, short-lived address on `speck.page` minted by the app for a signed-in viewer; (c) a session on the viewer's origin; (d) per-page secret links as the only "private" (and why that does not meet the ask). For each: what a hostile page, a leaked link, a referrer, a link preview or screenshot (T-0112 serves `og:image` and `/preview.jpg`; T-0110 takes screenshots with Browser Run, which has no session), search engines, pictures at `/i/`, shared state at `/s/`, and a cached copy could expose; what changes in which policy, directive by directive; and that a private page must not be distinguishable from an unknown or archived one for someone without access. **Recommend one.** Mark every claim read, tried or inferred, and try what you can in Chromium here with a throwaway prototype outside the product tree.
- **Agents.** How a collaborator's agent acts on a shared page: their own publish keys and OAuth connections act as them, within their grants (extend `mayActOn`, AP-009: the only place that authorizes). What MCP tools and `/v1` routes answer for a page shared with you (list, read, revise, comment), how comments are labelled when several people and their agents write (R-0016's labels), and what the chat view shows. Whether an organization can hold keys.
- **Inviting.** By email, by link, or by picking a signed-in person; what an invited person who has no account sees; how this meets the join rules already decided (email-join only through the join question, never silently); no email is sent unless a free way exists that the design names with its limits (sending email is a new product and possibly a charge: AP-025, founder decision).
- **The three boundaries.** Publish keys (a grant never exposes or shares a key); take-down (who may archive a shared or organization page; an archived page serves nothing to anyone); what the public viewer serves (public pages unchanged byte for byte unless the design proves otherwise).
- **What exists and must keep working:** every page today becomes "public, owned by its account" with no migration surprise; folders (personal today: what a shared page looks like in someone else's Pages screen, "Shared with me"); comments; the chat view; search; link previews; the house smoke key.
- **Cost.** D1 reads per page view under each option against the Free plan's limits; anything that would need a paid product is named as a founder decision. Target $0.
- **Build tasks in order,** each with scope, risk, acceptance and founder steps, sized like R-0019 §10, so that the first one or two ship something the founder can use (for example: private and public visibility for one's own pages; then sharing with a named person; then organizations). Say what can be built in parallel.
- **Decisions for the founder,** each with options, a recommendation and a one-line reply format, only where the answer changes what is built. Keep them few.
- Sources read, with addresses and dates; what you could not read or verify.

## Acceptance criteria
1. The document exists, recommends one model and one way to serve non-public pages with its exact policies, and a reader can tell for each option what leaks and what does not.
2. The authorization rule is stated precisely enough to implement in `mayActOn` without another design round, including every existing capability's answer for a viewer, an editor, an organization member and a stranger.
3. Build tasks and founder decisions are concrete enough to become contracts.
4. Claims are marked read / tried / inferred; what was tried is reproducible from the text.
5. `scripts/work-check lint` passes; no product code, test or governance file changes.

## Budget / stopping condition
About 150 tool steps. Stop and report if no option serves a non-public page safely without a new origin, a paid product or a session on the viewer's origin; say what each would need.
Review rounds: 1
