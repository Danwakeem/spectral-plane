---
id: T-0252
title: "Follow-ups to T-0250: close the opener channel, a tickable list, clearer view-only wording"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

# T-0252: follow-ups to T-0250

## Objective

The independent review of T-0250 (`work/tasks/T-0250-signed-in-changes/verification.md`, "Suggestions") found four things worth doing. None blocked that task.

## Scope

Amended 2026-12-23 by the executive: the connect flow is exempt, because a client's popup must keep its opener. (Scope 1 and criterion 1.)

1. **Close the opener channel.** Another site can open `https://app.speck.page/open/<linkId>` (or `/pages/<artifactId>`, which leaked the same before) in a new window and read `window.length` to learn whether its visitor may open that page, because the app sends no `Cross-Origin-Opener-Policy`. Add `Cross-Origin-Opener-Policy: same-origin` to the app's answers, so that every answer whose content or frame count depends on the person's access to a page or space carries it, as does everything else off the connect path; no answer on the path a connecting client's popup passes through (`/`, `/authorize`, `/auth/…`) carries it. Check what depends on an opener today and must keep working: the provider sign-in round trip (redirects, not popups: confirm), the Allow screen reached from an agent's client (confirm no client relies on `window.opener` of our page), the "open in a new tab" links from the app to `speck.page`, and the chat preview (`page-preview.html`, served to another host's frame: it must not be broken; say whether it gets the header and why that is right). If `same-origin` breaks any of these, stop and report; do not weaken to `same-origin-allow-popups` without saying exactly why it still closes the channel. One browser test that reproduces the channel on `origin/main`'s behaviour and shows it closed (a page on another origin opens the address and cannot count the frames); assert the header in the workers project.
2. **The to-do list template can be ticked.** The `list` page template (`packages/core/src/page-templates/list.ts`) saves nothing, so a list made from it cannot be ticked anywhere. Make its items tickable with saved data, the way the documented example and `rsvp` do it (same `/s/` read and write, `visitorsCanChange` decides whether the boxes are enabled, one slot per page or per item: choose what keeps conflicts rare and stays well inside the slot size limit, and say why), so that: in the app an editor ticks and it is saved (T-0250); on the direct link it is tickable when the owner allows visitors, else view only with the T-0250 sign-in link. A list with no saved data looks as it does today. Items keep their fixed ids (comments are pinned to them). Raise the template's `version`; pages already made from it are not rewritten. If the template is used for lists that are not to-dos (a plain list), keep that use unharmed: say how the template decides (an existing field, or ticking is always on).
3. **The owner of a view-only page is told guests cannot change it.** After T-0250 the owner sees working controls in the app even when visitors may not change the page, and may share the link believing guests can answer. In the app's page view, for a public page that has saved data or takes changes (decide the cheapest honest signal: e.g. the page has at least one state slot, or the frame asked for state) and whose visitors setting is off, show the owner one quiet line near the existing Public tag or in the bar, e.g. "Only people with edit access can change this page's data" with the existing control to let visitors change. No new setting, no new capability if the existing page read carries what is needed. Follow the existing bar's design and the phone layout (overflow into the ⋯ menu as the bar already does).
4. **Wording for guests.** "Sign in to change this" on an RSVP sends a guest to make an account and then to "no such page". Reword in the example, the tool text and `rsvp` so it speaks to the owner or an editor, e.g. "View only. If this is your page, open it in Spectral Plane to change it." (final wording yours; plain, short). Raise the changed template versions.
5. `workers/api/README.md` for the header and anything else that changed.

Out of scope: any cookie or credential on the viewer; `workers/view/src` (unless the list template's page needs nothing there, which it should not); a `Cross-Origin-Embedder-Policy`.

## Acceptance criteria

1. Every answer of the app off the connect path carries the header and none on it does; a client's popup keeps its opener to the callback; the channel in scope 1 is closed in a real browser; sign-in, the Allow screen, invite pages and the chat preview work as before (the full `npm run test:browser` passes).
2. A page made from the `list` template: an editor in the app ticks an item and it is there after a reload; on the direct link with visitors allowed a guest ticks; with visitors off it is view only. Rules in the workers project, one browser test of the main path.
3. The owner of a public page with saved data and the visitors setting off sees the line in the app's page view at 390 px and desktop; a viewer, and the owner of a page with the setting on or with no saved data, do not.
4. The new wording shows where the old did; nothing else in those pages changes.
5. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers, view and smoke projects and the full browser suite pass. No test skipped or weakened; changed assertions listed with reasons.

## Threat model

- **The header** must not break sign-in or sessions (critical behaviour) and must be on error pages too. It must not be sent on the public viewer by this task (the viewer's header set is fixed and is its own boundary).
- **The list template's writes** go through the existing `/s/` path with the existing rules: no new write path, and what a guest may write is bounded as RSVP's is (size, slot count).
- **The owner's line** must show nothing to a person who may not see the owner's setting.

## Budget / stopping condition

Stop and report if the header breaks a flow, or if scope 3 needs a new capability or migration.

Review rounds: 2
