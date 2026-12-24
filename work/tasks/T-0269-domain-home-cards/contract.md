---
id: T-0269
title: "Custom domains: the home page shows a card for each page"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

# T-0269: cards on a connected domain's home page

## Objective

The founder connected a real domain (2026-12-24) and it works. Its home page is a bare list: a link and a date. The founder: "This list page should show cards for each page similar to our main app page." Make the home page of a connected domain (`siteHomePage` in `workers/view/src/index.ts`, fed by `viewSite` in `packages/core/src/capabilities.ts`) a grid of cards like the app's page cards (`workers/api/app/src/components/page-card.tsx`): the page's preview picture, its title, and its date.

What the home lists does **not** change: only the domain owner's pages that are public **and** have a short name (FDN-103, FDN-105). A public page without a short name is still reachable only by its link and is not listed.

## Scope

1. **Data.** `viewSite` gives each listed page what a card needs and nothing more: short name, title, date, and whether a preview picture exists (the page's screenshot of its current public version). The owner's id, the link id of an unlisted page, and anything about pages that are not listed never reach the viewer. If the card's picture address needs the link id of a **listed** page, that is acceptable (the page is public and listed, and its link already opens on the domain), but prefer an address by short name if it is as simple (`/<name>/preview.jpg`), and say which you chose and why.
2. **The page.** Server-rendered HTML with no script, under the viewer's fixed security headers and policy (unchanged: check that the policy allows the same-host preview image and that no header or policy line has to change; if one does, stop and report). A responsive grid: one column on a phone, more on wider screens; each card is one link (the whole card) to the page's short-name address, with the picture (fixed aspect ratio, `loading="lazy"`, `alt` empty since the title follows, a neutral placeholder when there is no screenshot yet), the title (as text, escaped, clamped to two lines) and the date. Light and dark by `prefers-color-scheme`. The heading stays the host name. Keep it plain and close to the app's cards; no branding beyond what the list has today.
3. **Empty state.** With no listed page: "No pages here yet." stays for visitors (do not tell the public how the owner's app works).
4. **In the app**, the domain card's help text already says only named public pages appear; add to the short-name dialog or the domain card one line that a page appears on the domain's home once it is public and has a short name, if that is not already said where a person sets the name. Wording only.
5. Tests: the view project for what the viewer serves (cards for listed pages only; a public page without a short name, a restricted page, an archived or taken-down page and another owner's page are absent from the HTML — search the whole body for their titles, link ids and names; titles are escaped; the preview address answers only for a listed/public page of this domain's owner and 404 otherwise, alike for unknown, restricted and other owners' pages); the workers project for `viewSite`'s answer. One browser test only if a main-path test of the domain home already exists to extend; otherwise none (appearance gets no automated test).
6. `workers/view/README.md` and `workers/api/README.md` where the home list is described.

Out of scope: listing pages without a short name (a founder decision, not taken), search, folders, pinning, the app's own cards, any script on the page.

## Acceptance criteria

1. On a live stand-in domain with three listed pages (one with a screenshot, two without), the home shows three cards with the right titles, dates and links; the page with a screenshot shows it.
2. **What the public viewer serves (boundary):** nothing about an unlisted, restricted, archived, taken-down or other owner's page appears in the home's HTML or is reachable through any new address; a take-down removes the card and its picture at once (no cache header that outlives it: say what cache headers the home and the picture carry and why).
3. The viewer's security header set and policy are byte-for-byte unchanged (the existing header tests pass untouched).
4. Screenshots for the founder (untracked, in the task folder's `shots/`): phone light, phone dark, wide — with made-up page titles, no real domain (use `pages.example.com` or the test host).
5. `npm run check`, `npx vitest run --project view`, `--project workers`, `--project smoke` pass; no existing assertion changed except those on the old list markup (list them).

## Threat model

- **What the public viewer serves.** The home is public. It must list only what the owner made public **and** named. The data for the cards is chosen in the capability (AP-009), not filtered in the viewer.
- **Take-down.** A taken-down or made-private page disappears from the home and its preview stops answering, at the next request.
- **Markup.** Titles and names are the owner's text: escaped everywhere, including attributes.
- **Guessing.** A new preview address must not tell a guessed name that exists (restricted) from one that does not.

## Budget / stopping condition

Stop and report if the cards need a script, a change to the viewer's headers or policy, or data about pages that are not listed.

Review rounds: 2
