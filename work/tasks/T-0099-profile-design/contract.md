---
id: T-0099
title: Design, a person's profile (display name and picture) and how comments show it
status: in-review
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
risk: standard
---

## Objective
The founder, 2026-12-15: "It might also be about time to be able to flush out a user's profile, like adding a display name and an image. Could we spec that out that way our comment section is more interactive so it can show display names and images and what not." Write a design study, `docs/research/R-0017-profiles.md`, that the founder can decide from and that build contracts can be cut from. No product code.

Today an account has sign-in ways (GitHub, Google), keys and allowed agents, and no name or picture of its own. A comment is labelled by the credential that wrote it ("via <key name or allowed agent>", and "You" only from the app's own session; R-0016 §5.2, founder decision C10: anything written through MCP or not from our own UI is labelled as an agent).

## Scope
- **What exists, read from the code and cited by path:** the account, identities and sessions (`workers/api/src/account.ts`, `store.ts`, migrations 0012 and 0014), what Google and GitHub give us at sign-in (name, picture address, verified email) and what we keep of it today, the comment label fields (`label`, `via`, `viaName`), how pictures are stored and served (`addImage`, `/i/<imageId>`, the by-address fetch and its guards, `spectral-image-shrink` and its founder gate), the app's pages and policy (`app.ts`, `DESIGN.md`, `default-src 'none'`), and the chat view's policy and the lesson of T-0096 (the Claude app blocks requests to our origin from the chat view, so a picture by address may not load there).
- **The profile:** which fields (display name, picture, and say whether anything else belongs now, with a recommendation to keep it small); rules for a display name (length, characters, the refused-character rules comments already use, uniqueness or not, impersonation of "Spectral Plane", "You", an agent's name or another person once a second person exists); where the first value comes from (the sign-in provider's name and picture, with consent, or empty until the person sets it); how it is edited (the Account page); what a person with no profile looks like (initials, a generated mark).
- **The picture:** upload or pick from the sign-in provider or a generated avatar; where it is stored and served and under which header set; size and format limits and whether it needs `spectral-image-shrink` (which needs the founder's Cloudflare dashboard check) or can be bounded without it; moderation at this stage (one user) and what changes with outside users; the third boundary (what the public viewer serves): is a profile picture public, at what address, and can it be enumerated or tied to an account; how the chat view shows it where requests to our origin are blocked (inline data in the comment listing with a byte bound, or initials as the fallback) with the cost in response size.
- **Comments with people in them:** how a comment shows who wrote it, reconciling C10: a person's name and picture for what they wrote in our own UI, and for a comment written through an agent, the agent's label plus on whose behalf (for example "Claude, for Dan"). What `list_comments` returns to an agent about authors (and what it must not: no email, no account id beyond what it has), what the chat view shows, and what a later comments page on `app.speck.page` shows. What happens to old comments when a name or picture changes (live lookup or a snapshot at write time), and when an account is suspended or erased.
- **Who sees a profile:** today only the owner; state the rule for the moment a second person can see a page's comments, and whether published pages ever show an author (recommend, with the privacy cost).
- **Capabilities** in the core (AP-009) with HTTP routes and any MCP tools, and which of them an agent may call at all (may an agent change its person's display name or picture? recommend).
- **Privacy and erasure:** what is personal data here, what is kept from providers, how a person removes their picture and name, what take-down and suspension do.
- **Abuse and safety:** stored user content shown in three places (the app, the chat view, tool answers): escaping, no markup, SVG and animated pictures, picture bytes as an attack on the chat view or the app's policy, prompt injection through a display name read by an agent.
- **Cost:** D1 rows, R2 bytes and requests against the Free plan and the $15 budget; no new product.
- **Decisions for the founder**, each with options, a recommendation and a reply line they can type, as R-0016 §14 does. **Build tasks in order**, each with risk, acceptance and founder steps, the first as small as can be used for real (for example: display name only, shown in comments).
- Out: product code; teams, followers, public profile pages, mentions and notifications (say in one paragraph what each would need later); a prototype is optional and, if made, lives under the task folder.

## Acceptance criteria
1. The study exists, cites the code by path and outside facts with links and dates, and separates read, tried and inferred.
2. It answers each bullet of the scope, including one stated way for the chat view to show a picture where requests to our origin are blocked, with its cost.
3. It ends with numbered founder decisions (options, recommendation, reply line) and ordered build tasks with acceptance criteria.
4. It names what could not be read or verified.
5. `scripts/work-check lint` passes.

## Budget / stopping condition
About 120 tool steps. Stop and report if the design needs a new paid product, a change to the viewer's header set, or a relaxation of the app's content security policy, rather than assume it.
Review rounds: 1
