---
id: T-0289
title: "A space can list every public page on its connected domain"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

# T-0289: a per-space setting to list every public page on the domain's home page

## Objective

A connected domain's home page lists only the space's public pages that have a short name (FDN-102, FDN-104), so that connecting a domain does not suddenly list every public link. The founder's first real domain showed "no pages" although the space had many public pages. The board card asked: "Option: a per-space setting, off by default, to list all public pages. Say yes or no."

Founder decision (FDN-129, 2026-12-31): yes. Build the per-space setting, off by default.

## Scope

- **Storage:** one add-only migration: a per-space flag (off by default) on whatever row holds the space's domain or the space (the worker chooses and says why; an existing space keeps "off").
- **Capability** (`packages/core/src/capabilities.ts`, AP-009): set the flag. Session-only, like the other domain capabilities (no key, no route under `/v1`, no MCP tool). Only a person who may manage the space's domain today (the same check the connect and remove capabilities use) may set it. The capability that reads the space's domain for the app also returns the flag.
- **The domain's home page** (the viewer through the API's RPC entrypoint): with the flag off, exactly today's list. With it on, every page of that space that is public and live (not restricted, not taken down, not removed), newest first or in the order today's list uses. A page with a short name links to its short address; a page without one links to its link-id address on the same domain (which the domain already serves). Cards look the same.
- **The app** (`workers/api/app/`): on the space's domain card, where the domain is live, one switch "List every public page on the home page" with one line under it: "Off: only pages you gave a short name. On: every public page in this space." It saves on change through a `/_api/` route (one case over the capability, form token and `Origin` checks as the others), shows the saved state, and follows FDN-027 (no `useEffect`, no timers).
- **What does not change:** which pages a domain serves by address (already: the owner's public pages by short name or link id); a space whose public pages are turned off; restricted pages; `robots.txt` and headers on a connected domain (FDN-106); anything on `speck.page` itself.
- **Tests:** workers tests for the capability's rules (who may set it; refused without a domain or for another space) and for the home list with the flag off and on (a public page without a short name appears only when on; a restricted page, a taken-down page, a page of another space and a page of another owner never appear); a view test that the home page renders both kinds of link; one browser test of the switch's main path only if a React screen test for the domain card already exists to extend (otherwise the `/_api/` route test in workers is enough; say which).
- **Docs:** `workers/api/README.md`, `workers/view/README.md`.

## Threat model

The boundary is what the public viewer serves. A connected domain serves only public pages, never the app, sign-in, a session or a restricted page.

- **The list leaks a page that is not public:** a restricted page, a taken-down page, a page in a space with public pages turned off, or a page of another space or owner shows on the home page. Guard: the list is built by one query with the same conditions the domain already uses to serve a page by address, plus nothing looser; tests for each kind.
- **Someone who may not manage the domain turns the list on** (a Viewer or Contributor of the space, another account, a key, an MCP tool, a session that is newly joined if those are limited for such changes today). Guard: the capability authorizes with the existing domain-management check; tests for each caller; no key or MCP path exists.
- **Turning it on reveals more than a visitor could already reach?** Every page listed is already public by its link; the list makes them discoverable to anyone who visits the domain's home page. That is the feature and the reason it is off by default. The app's line of text says so. Nothing becomes indexable (FDN-106 unchanged).
- **A link-id address on the home page:** the link id of a public page is its public address already; nothing else (artifact ids, account names, emails) is added to the page.
- **Forgery:** the `/_api/` route checks the form token and `Origin` like its siblings.

## Acceptance criteria

1. With the flag off (the default, and every existing space), a domain's home page is byte for byte what it is on main for the same data.
2. A space admin turns the switch on in the app; the domain's home page then lists every public, live page of that space, each linking to an address on that domain that opens the page; turning it off restores the short-name-only list.
3. No page that is restricted, taken down, removed, in another space or of another owner is ever listed; nobody but a person who may manage the space's domain can change the flag; shown by tests.
4. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers and view projects, the smoke project, and any browser file touched pass.

## Budget / stopping condition

No new Cloudflare product, no call to the custom-hostnames API or a real DNS resolver in tests. If listing every public page needs pagination (more pages than the home page can sensibly show), cap the list at the number today's list caps at (or 200 if it has none) and say so; do not build paging. If the existing queries cannot express "public, live, this space" without a wider change, stop and report.

Review rounds: 0
