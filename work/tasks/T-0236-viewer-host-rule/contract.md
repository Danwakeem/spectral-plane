---
id: T-0236
title: "Custom domains D1: the viewer's host rule, short addresses and the home list"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
The founder (2026-12-23) wants people to connect their own domain to a space. Decided: subdomains first (FDN-101); the domain's home page lists the space's public pages (FDN-102) that have a short name (FDN-104); a page has a short name in the address, like `/roadmap`, and the long link keeps working (FDN-103); a connected domain serves public pages only (FDN-105) and stays out of search engines for now (FDN-106); one domain per space (FDN-107). The design is `docs/research/R-0027-custom-domains.md`: read §7 and §8 in full, and §4 for what "owner" means. This is build **D1**: everything the viewer needs, merged while it is inert. No route sends another host to the viewer yet, and nothing in this build can make a domain live, so nothing a person sees changes.

## Scope
1. **Migration** (add-only, R-0027 §8): `domains` and `page_names` as the note describes, with the unique indexes. Only what D1 reads is exercised here; no capability in this build writes a row except through the test helpers. Later builds (D2 names, D3 connecting) write them.
2. **Core** (`packages/core`, AP-009): the reads the viewer needs, each returning only what may be public: `viewSite` (a host name → the live domain's owner and its home list, or nothing), the by-name reads for a page, its state and what its pictures need, all using the same conditions as the existing public read (`readLinkedPage`: live link, public, not taken down or archived, owner and space creator not suspended), not a second copy of them. Host names are normalised in one place (R-0027 §7 "Host names"). Store interface and the D1 store. The RPC entrypoint (`workers/api/src/view.ts`) exposes them to the viewer; nothing new over HTTP or MCP.
3. **The viewer's host rule** (`workers/view/src/index.ts`): the host of `ARTIFACT_ORIGIN` and the viewer's `workers.dev` host behave exactly as today, byte for byte. Any other host is looked up; not a **live** domain → `404` for every path, decided before anything else (today `sdkFile` runs first). How the viewer's own hosts are known exactly, and how local and test hosts are allowed, follows what T-0235 did for the API Worker (this branch is stacked on it: read `workers/api/src/host.ts` and its tests) with no loopback exception in production code.
4. **On a live domain** (R-0027 §7 table, every row): `/` is the home list (public, live, named pages of that owner only; title escaped; date; newest first; at most 100; server-built, no script; the heading is the domain); `/<name>` serves the named page; `/a/<linkId>`, `/s/<linkId>`, `/s/<name>`, `/i/<imageId>` and the preview picture answer only for that domain's owner's public pages, and `404` otherwise in the same bytes as an unknown one (no oracle); `/_sdk/…` unchanged; the CSP names both origins, the custom one being the **stored** host name, never a request header; the `sandbox` and every other security header on every answer; the live-page (favicon) policy for `/<name>`; no preview tags on a custom host; `robots.txt` on a custom host allows the preview bots and disallows the rest, and pages keep `noindex`; a suspended owner's domain is `404` at `/` too; the restricted-picture fallback never applies on a custom host; never the app redirect, the app, sign-in or the frame for restricted pages.
5. **Short-name rules** needed to read (the writer is D2): the allowed shape and the reserved names (R-0027 §8) are defined once in the core and used by the reads, so a reserved or malformed name never resolves.
6. **`scripts/deploy-guard`** pins the header file: change it with the headers, and say exactly what changed.
7. **Docs:** `workers/view/README.md` and `workers/api/README.md`: the host rule and the new reads. Not `infra/MANUAL.md` (D4).
- Out of scope: naming a page (D2), connecting a domain and anything that calls Cloudflare (D3), routes, the board template and `linkIdIn` (D2), smoke.

## Threat model
- **A page of space A on space B's domain**, by any route (`/a/`, `/s/`, `/i/`, preview, name). Every read on a custom host is limited to the domain's owner.
- **A page that is not public** (restricted, taken down, archived, a suspended owner, a moved page with a stale name) served or listed on a domain, or its existence shown by a different answer.
- **Host confusion:** look-alikes, case, trailing dot, port, a `Host` or `X-Forwarded-Host` header that differs from `request.url`, a domain row that is not live (waiting, issuing, failed, removing).
- **Headers:** a custom host name reaching the CSP from the request rather than the stored row; the sandbox dropped on any answer; cookies of the person's parent domain read or logged.
- **speck.page must not change:** every existing viewer test passes unchanged; the bytes served on `speck.page` for a page, its state, pictures, robots and SDK are the same as before.
- **Listing:** the home list shows only named public pages (FDN-104), so a link shared by hand is never published by connecting a domain.
- **Rollback:** this build is inert; say what would have to be true for it to serve anything (a live row and a route), and that neither can happen from this build.

## Binding rules
No `setTimeout`/`setInterval` in product code; the viewer keeps no storage of its own; add-only migration; do not weaken or delete an existing test (list each changed assertion with the reason); no Browser Run calls; no governance files; never `wrangler deploy` or anything reaching the Cloudflare account. Tests per AGENTS.md: rules in the workers project, what the viewer serves in the view project, and one browser test of the main path on a custom host (a named page opens at `/<name>` with its styles, a picture and its page state working) if the browser stack can serve a second host name locally; if it cannot without a hack, say so and cover it in the view project.

## Acceptance criteria
- Scope 1 to 6 hold, each shown by a test that fails without the change; each threat above has a test that tries it.
- Every existing test passes unchanged, or the change is listed with its reason.
- `npm run check`, `scripts/deploy-guard`, `npx vitest run --project workers`, `npx vitest run --project view`, alone `npx vitest run --project smoke`, and the browser tests you touched pass.

## Budget / stopping condition
Large: checkpoint with a commit when the core reads and their tests pass, then the viewer. Stop and report if the two-origin CSP cannot be built without weakening the policy on `speck.page`, or if serving by owner needs a second copy of the public-read conditions.

Review rounds: 0
