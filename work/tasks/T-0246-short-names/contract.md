---
id: T-0246
title: "Custom domains D2: a short name for a page"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

# T-0246: custom domains, build D2: a short name for a page

## Objective

A page in a space that has a connected domain can be given a short name, so it opens at `https://<their domain>/<name>` (FDN-103) and is listed on the domain's home page (FDN-104). The viewer's side shipped in D1 (T-0236): it already reads `page_names` and serves `/<name>` on a live domain. This build is how a name gets there: the capability, the field in the app, and two places that must understand a short address.

Read R-0027 (`docs/research/R-0027-custom-domains.md`) §7 (the rows "Board pages" and "Links given to agents") and §8 ("Short names", "Builds"); and T-0236's `result.md` for what D1 built. Nothing else in R-0027 is in scope.

No one has a domain yet: connecting one is D3. So this build is inert in production until then, and its tests seed a live `domains` row the way D1's tests do.

## Scope

1. **`setPageName` in `packages/core/src/capabilities.ts`** (and the store): set, change or clear a page's short name.
   - Session only, like visibility: no publish key or agent names a page, so no `/v1` route and no MCP tool. One `/_api/` route in `app-react.ts`.
   - Who: whoever may change the page's visibility today (the same check, not a copy of it).
   - Only when the page's owner (the space, or the person for Personal) has a domain row that is not `removing`; otherwise refused with a plain reason.
   - The name: 1 to 63 of `a-z`, `0-9`, `-`, no `-` at either end; input is trimmed and lower-cased before checking; reserved: `a`, `i`, `s`, `sdk`, `cdn-cgi`, `favicon`, `robots`, `sitemap`, and anything with the shape of a link id. Use the same rule the viewer's by-name read uses (one function, shared), so a stored name is always one the viewer can serve.
   - Unique per owner: a name another page of the same owner has is refused, saying so. Two owners may use the same name.
   - Clearing or changing takes effect at once; the old name answers 404 and may be reused. The long link never changes.
   - A page of any visibility may hold a name; the viewer serves it only while the page is public (D1's rule, unchanged).
2. **Keeping names true** (R-0027 §8): a page **moved** to another space loses its name; a page **deleted** has its name deleted; archive, take-down and becoming private keep the name (the viewer already answers 404). Do this in the existing capabilities for move and delete, in the same transaction or batch as the change.
3. **The app.** In the page's ⋯ menu under Organize (and the page view's menu), "Short name…" opens a dialog: the field, the address it will have (`<domain>/<name>`), Save and Remove name. Shown only when the page's owner has a domain; a page's tile and view show its short address when it has one, with a copy button. The list and page reads return the name and the owner's domain so the app needs no extra request per tile. No `useEffect`, no timers.
4. **`linkIdIn`** (links given to agents): `https://<live domain>/<name>` and `https://<live domain>/a/<linkId>` resolve to the page, with the same authorization as the long link gets today. A host that is not a live domain, or a name that is not that owner's, finds no page, in the same words as an unknown link. Resolution must not let a caller learn of a page they could not otherwise reach.
5. **The board template** (`packages/core/src/templates/board.ts`): a board on a short address knows it is public and uses the right `/s/` address (D1 serves `/s/<name>`). Copies already published keep their old script until revised; do not rewrite stored pages.
6. `workers/api/README.md` and, if the viewer's behaviour description changes, `workers/view/README.md`.

Out of scope: connecting or removing a domain, any Cloudflare call, `infra/`, the home list's look, preview pictures by name, redirects from old names, renaming through an agent, a smoke step (nothing is reachable in production until D3).

## Acceptance criteria

1. With a seeded live domain for a space: an Admin names a public page in the app, and a request to the local viewer with that domain's `Host` for `/<name>` serves the page; the home list shows it; renaming makes the old address 404 and the new one serve; removing the name makes both 404 while `/a/<linkId>` on the domain still serves. One browser test covers the main path (name it, see the address); the rules are tested in the workers project.
2. Each naming rule in scope 1 is refused with a plain reason and tested: bad characters, leading or trailing `-`, too long, each reserved word, link-id shape, a duplicate in the same owner; the same name under two owners is accepted.
3. A publish key and an agent token cannot set a name (no route or tool exists; the `/_api/` route refuses them). A Viewer or Contributor without the right to change visibility cannot. A person cannot name a page of a space whose domain row is absent or `removing`.
4. Moving a named page to another space drops the name and the old address answers 404 at once; deleting the page deletes the name and the name can be reused.
5. `linkIdIn` resolves both short forms on a live domain for a caller who may read the page, and answers as for an unknown link for: a host that is not live, a name of another owner, a private page the caller has no right to. Existing `linkIdIn` behaviour for `speck.page` links is unchanged.
6. A board copied after this build, opened at its short address on a live domain, saves and reads its cards (`/s/<name>`), in a test against local Workers.
7. With no domain row anywhere (production today), the app shows no short-name control and every existing test passes unchanged.
8. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers and view projects and the browser test pass. No migration unless one is truly needed (D1 made the tables); if needed it is add-only.

## Threat model

- **What the viewer serves.** A name makes a page reachable at a second address on the owner's own domain only. The viewer's conditions (live domain, that owner, public, not taken down, owner not suspended) are D1's and are not loosened; this build must not add a second by-name read with weaker conditions.
- **Name squatting and confusion.** Reserved words and the link-id shape are refused so `/a`, `/i`, `/s`, `/_sdk`, `robots.txt` and `/s/<linkId>` are never ambiguous. Names are per owner, so one space cannot take or shadow another's.
- **Who may name.** Session only, the visibility check. A key or agent that could name pages could repoint a well-known address at other content.
- **Leaking existence.** `linkIdIn` on a short address must answer exactly as an unknown link when the caller may not read the page, the domain is not live or the name is another owner's.
- **Take-down.** A taken-down page stays 404 at its short address; naming, renaming or clearing never brings it back.
- **Stale names.** A moved or deleted page must not leave a name that later serves a different owner's or a new page's content by accident.

## Budget / stopping condition

Stop and report if this needs any change to the viewer's serving conditions or headers, a Cloudflare call, a new binding, or if `linkIdIn` cannot resolve a short address without a storage read on every call for ordinary `speck.page` links.

Review rounds: 2
