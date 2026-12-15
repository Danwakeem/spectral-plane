---
id: T-0114
title: Design, commenting on a page in a normal browser, from the app
status: in-review
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
A design, `docs/research/R-0019-comments-in-the-browser.md`, for what the founder asked on 2026-12-15: "We should also have a way to add comments on the site when in a typical browser." and answered: **only the owner, signed in** ("You open your page from the app in a commenting view (the page with bubbles, as in the chat view) and comment as 'You'. No change to what the public link serves."). Today commenting with bubbles exists only inside MCP hosts (the chat view, `workers/api/src/page-preview.html`); R-0016 §6.3 designed a list-only view for the app ("No page is shown and nothing is picked there") because showing an untrusted page on the app's origin is the hard part. This design settles how to show the page with bubbles in a browser safely, and gives build tasks. Docs only; no product code.

Read first: `AGENTS.md`; `docs/research/R-0016-comments-on-a-page.md` (§6, §9, §10 and its decisions C1 to C11), `R-0015-pages-in-the-chat.md` (how the chat view frames a page and the bridge), `R-0018-app-in-react.md` (§5, the app's policies; §13 item 6); `workers/api/src/page-preview.html`, `workers/api/src/app-react.ts`, `workers/view/src/header-constants.ts`, the comment capabilities in `packages/core/src/capabilities.ts`; the results of T-0095, T-0097, T-0098, T-0101, T-0105.

## Scope
- **Where the page is drawn.** Compare at least: (a) a sandboxed frame on the app's origin fed by `srcdoc`, reusing the chat view's finder and bubble code; (b) a frame of the public address `https://speck.page/a/<linkId>` with a bridge (what the viewer's `frame-ancestors 'none'` and sandbox mean for it; a taken-down page has no public address); (c) a dedicated sandbox origin; (d) the list-only view of R-0016 §6.3 plus an "open beside the page" layout with no page in the app. For each: what policy on which origin changes, exactly, directive by directive; what an untrusted page could do to the signed-in app (read the session, the form token, `/_api/`, click-jack, navigate the top, phish in the frame); what it cannot; and what is tested. **Recommend one.** Anything you could not try, say so; try what you can in a browser here (Chromium is installed) with a throwaway prototype outside the product tree, and say what you tried.
- **The three boundaries.** Publish keys never near the frame; take-down unchanged (decide what the owner sees for an archived page); what the public viewer serves must not change unless the design proves it must, and then exactly how.
- **Who writes.** Notes typed in the app are written through session-only `/_api/` routes under T-0107's rules, as `via: session`, shown as "You" (R-0016 §6.3, C10). Which existing capabilities are reused unchanged; whether any new capability is needed.
- **What the person does:** open from the page's card (menu item and the "n open" badge), see bubbles, show/hide them, select text or a part and comment, whole-page comment, reply, resolve, reopen, "text changed since", phone layout. Whether "Ask the agent" has any meaning outside a chat (probably not: say what replaces it).
- **React constraints:** FDN-027 (no effect hooks, no timers); how the frame bridge is subscribed (`useSyncExternalStore`, ref callbacks); how much of `page-preview.html` can be shared rather than copied (AP-003: no second competing implementation).
- **Build tasks** in order, each with scope, risk, acceptance and founder steps, sized like R-0018 §13's. Folders on the Pages screen are being built separately; do not design them.
- **Decisions for the founder**, each with a recommendation and a one-line reply format, only where the answer changes what is built.
- Sources read, with addresses and dates; what you could not read or verify.

## Threat model
This document's main subject: an untrusted, agent-written page drawn inside the signed-in app. A wrong recommendation here opens the app's session to a page. Every claim about what a sandbox or a policy prevents is marked read, tried or inferred.

## Acceptance criteria
1. The document exists, recommends one way to draw the page with its exact policies, and a reader can tell for each option what a hostile page could and could not do.
2. Build tasks and founder decisions are concrete enough to become contracts without another design round.
3. Claims are marked read / tried / inferred; what was tried is reproducible from the text.
4. `scripts/work-check lint` passes; no product code, test or governance file changes.

## Budget / stopping condition
About 120 tool steps. Stop and report if no option keeps the app's session safe from the page without a new origin or a charge; say what each would need.
Review rounds: 1
