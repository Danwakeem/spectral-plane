---
id: T-0104
title: Design, the management app as a small React app with shadcn components
status: in-review
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
risk: standard
---

## Objective
The founder, 2026-12-15: "For our management page, I think it would make sense to have this be a small react app that uses ShadCN directly that way we can easily style that page and make it look a bit more professional." With it:
- the Pages tile gets "a cooler looking" card with "an image preview at the top of the card showing what the site looks like";
- "the open button is unnecessary": clicking the card opens the page in a new tab;
- "The takedown button should just be an archived button";
- on a phone the top menu is "a hamburger icon on the left with a menu for all the pages that we have" and the sign out button;
- "We should defer to Shad CN components for how the menu and the cards and all that should look."

This is the founder choosing React with shadcn/ui for the management app (`app.speck.page`). Until now the app is server-rendered HTML with no script at all, in plain CSS that imitates shadcn (`workers/api/src/app.ts`, `account.ts`, `app-style.ts`, `icons.ts`, `DESIGN.md`), under `default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; …`. AGENTS.md says the runtime framework and package manager are still open, and FDN-027 already binds any React code (no `useEffect`, no timers) and requires the first React change to add a lint check.

Write a design study, `docs/research/R-0018-app-in-react.md`, that the founder can decide from and that build contracts can be cut from. No product code (a throwaway prototype is welcome under the task folder if it settles a question such as bundle size or the policy).

## Scope
- **What exists, read from the code and cited by path:** every page and form the app serves today and its routes; how sessions, csrf and the Origin check work; the app's header set and policy; the icons and design tokens; what the Pages list shows per page and which capabilities it calls (`listArtifacts`, take-down, put-back, preview images via `addPreviewImage` and where that image is served); the browser and workers tests that cover the app; how the Worker is built and deployed (`wrangler.jsonc`, `deploy.yml`, `scripts/deploy-guard`, `scripts/smoke`).
- **The shape of the React app:** where it lives in the repo; build tool and why (compare what fits Workers and the repo's npm workspaces; the package manager stays as it is unless there is a reason); Tailwind and shadcn/ui as shadcn intends (components copied into the repo by its CLI, Radix underneath), the versions, and what that adds to the dependency tree and to supply-chain exposure; TypeScript settings; routing (client router or one bundle per page); how data loads without `useEffect` (FDN-027: router loaders or a data library; pick one and show a page's data flow); forms and mutations.
- **How it is served and what it costs:** Workers Static Assets on the existing Worker or another arrangement; confirm from Cloudflare's current documentation (cite address and date) that it is within the Free plan and adds no product or charge (AP-025); caching and versioned asset names; what `deploy.yml` and the deploy guard must learn; rollback when the smoke fails (assets and Worker code must roll back together).
- **Security, which must not get weaker:** the app has no script today. State exactly the new Content-Security-Policy (script from our own origin only, no inline script or style, no eval; what Tailwind/shadcn/Radix need and how to meet it without `'unsafe-inline'`), and what else changes in the header set. The API the React app calls: session-cookie JSON routes on the app's origin with the same csrf and Origin rules, never the publish-key API; nothing a key or grant can call that it cannot call today (the session-only rules for profile, keys, ways to sign in and Allow must hold). XSS: where untrusted text (page titles, display names, key names, agent names) is drawn. The three boundaries (publish keys, take-down, what the public viewer serves) stay as they are; say how each is kept.
- **Server rendering or not:** whether pages still work without script (sign-in, the OAuth Allow screen and the join question are security-critical and work without script today); recommend which screens stay server-rendered and which move to React, and why.
- **The Pages card:** a shadcn Card with a preview at the top. Where the preview image comes from, with options and a recommendation: the page's existing preview image when an agent added one (`addPreviewImage`); a screenshot we make (what would make it, and its cost: Cloudflare Browser Rendering's free allowance and limits, read from current documentation; any charge is a founder decision); a live scaled-down frame of the page from `speck.page` (what the app's policy and the viewer's `frame-ancestors` would need, and the risk of framing untrusted pages inside the app); a generated placeholder. The whole card opens the page in a new tab (`rel="noopener"`), with the actions in a menu that does not trigger the card's link, and correct keyboard and screen-reader behaviour.
- **"Archive" for take-down:** what take-down does today (and put-back), whether "Archive" is only the word on the button or a different behaviour, and what the founder needs to decide (wording on the page list, a separate "Archived" list with "Restore", whether the MCP and HTTP names stay `take_down_artifact`). Take-down is one of the three boundaries: no behaviour change is recommended without saying so plainly.
- **Navigation:** shadcn's own components for the top bar, and on a phone a hamburger at the left opening a Sheet with every section and Sign out; which sections exist (Pages, Keys, Account, and the comments page planned in R-0016/C11); sign out stays a POST with csrf.
- **Look:** which shadcn theme and tokens, light and dark, how `DESIGN.md` changes (propose the text; do not edit it), and what happens to the chat view's interface (`page-preview.html`, not React, single file inside a chat app: recommend leaving it as it is and say why or why not).
- **Tests and checks:** the lint check for FDN-027's two rules in `.github/workflows/work-check.yml` (the first React change must add it: propose the exact rule set), type-checking, browser tests of what a person sees and does (existing app browser tests kept or replaced, never dropped), the smoke.
- **Migration plan:** build tasks in order, each small enough to review, each with risk, acceptance and founder steps; the first should put the tooling, policy, lint and one real page (Pages, with the new card and menu) in production behind a flag or at a separate path so the old pages stay until the new ones are accepted. Say what is deleted at the end.
- **Decisions for the founder**, numbered, each with options, a recommendation and a reply line they can type (as R-0017 §13 does). At least: build tool; served how; which screens stay server-rendered; preview image source; Archive wording or behaviour; flag or path for the roll-out.
- **What you could not read or verify**, in its own section. Tag every claim read, tried or inferred, as R-0017 does.
- Out: product code; changing AGENTS.md, `DESIGN.md`, `opencode.jsonc` or `.opencode/**` (propose text in the study instead); the public viewer; the chat view's interface beyond the recommendation above.

## Acceptance criteria
1. `docs/research/R-0018-app-in-react.md` covers every scope bullet; code is cited by path and line, outside facts by address and the date read; each claim is tagged read, tried or inferred.
2. The security section states the exact new policy and shows that nothing a script-less page protected today is left open; cost is shown to be $0 or the charge is put to the founder as a decision.
3. Founder decisions are numbered with options, a recommendation and a reply line; build tasks are ordered with risk, acceptance and founder steps.
4. A section names what could not be read or verified. Hypotheses are never presented as decisions.
5. `scripts/work-check lint` passes; `result.md` is written; only `docs/research/R-0018-app-in-react.md` and this task's folder change.

## Budget / stopping condition
About 120 tool steps. Stop and report if serving a built front end would need a paid product or a new cloud resource.
Review rounds: 1
