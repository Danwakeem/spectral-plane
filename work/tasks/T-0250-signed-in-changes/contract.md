---
id: T-0250
title: "A signed-in person can change a page's saved data without the visitors setting"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

# T-0250: a signed-in person can change a page's saved data without the visitors setting

## Objective

The founder asked (2026-12-23): they had an agent make a to-do list, and signed in, in the app's page view, they could not tick an item until they turned on "let visitors change". If you are signed in and may edit the page, you should always be able to change its saved data there; and on the direct link too, if that is possible without a huge change.

What is true today [code]:

- In the app's page view the write is **already allowed**: `writeMyPageState` (`packages/core/src/capabilities.ts`) lets anyone with an edit role write, whatever the visitors setting, through the frame's `STATE_SHIM` (`workers/api/src/state-shim.ts`) and `POST /_api/pages/state`.
- But the **read** the page gets there (`readMyPageState`) reports `visitorsCanChange` as "what the page's owner set, as /s/ would say it", and pages are taught to hide their controls and say "View only" when it is false (`packages/core/src/state-example.ts`, the MCP tool text in `workers/api/src/mcp.ts`, the templates). So the page disables itself although the write would succeed.
- On the direct link (`speck.page/a/<linkId>`) the viewer has no cookies and no idea who is looking, by design: published pages are sandboxed with no cookies or storage, and a cookie the viewer honoured for writes would let any page a signed-in person opens write to every page that person may edit. This task does **not** change that.

## Scope

1. **In the app's page view, the page is told the truth for this person.** The read answer the frame gives a page says `visitorsCanChange: true` when the signed-in person may change the page's saved data (an edit role or better), whatever the owner's setting; and the owner's setting, as today, for a person who may only view. The field keeps its name so every page already published works without a revision. Nothing about the write changes. The app's own controls that show or change the owner's setting ("Let visitors change…") must still show the owner's real setting: they read it from the page reads, not from this answer; check that, and keep them right.
2. **From the direct link to the app, in one step.** A new address on the app, `https://app.speck.page/open/<linkId>` (choose the exact path to fit the router), that takes a signed-in person who may see the page to its page view in the app, and anyone else to sign-in and then on to it; a person with no right to the page gets the app's ordinary "no such page" screen, the same as for an unknown link (no leak of existence). It resolves the link with the existing capability (`linkIdIn` / `getArtifact`'s path), adds no new authorization, and takes no other parameter.
3. **Pages offer that step when they are view only.** The documented example (`state-example.ts`), the MCP tool text that teaches agents how to write a page with saved data, and the page templates that take changes (`list`, `rsvp`, `quiz` if it saves, the board): where they say "View only", they also give a plain link, "Sign in to change this", to the open address for their own link (built from `location`: the last path part is the link id on `speck.page/a/<linkId>`; on a connected domain's short address there is no link id in the path, so no link is shown there). Inside the app's frame the page is not view only for an editor (item 1), so the link does not show. The link opens in the top window (`target="_top"` or `_blank`, whichever the sandbox allows; say which and why). Copies and pages already published keep their old text until revised; do not rewrite stored pages. Raise each changed template's `version`.
4. `workers/api/README.md` (and the viewer's README only if what it says changes).

Out of scope, and to be said plainly in the result: making the direct link itself know a person is signed in (any cookie or credential on the viewer); changing who may write; the chat preview.

## Acceptance criteria

1. With "let visitors change" off: the owner, a space Contributor and a person with an edit grant, each signed in, open the page in the app's page view, the page shows its controls, a change is saved and is there after a reload. A space Viewer and a person with a view-only grant see it view only and a write is refused as today. One browser test for the owner's main path with the to-do `list` template; the roles are tested in the workers project.
2. On the direct link, signed in or not, with the setting off, the page is view only and a write is refused exactly as on `origin/main` (the viewer's tests pass unchanged; `workers/view/src` is not changed).
3. The open address: signed in with access → the page view; signed out → sign-in, then the page view; signed in without access, a private page of someone else, a taken-down page and an unknown link → the same "no such page" screen and status. Tested in the workers project; the redirect after sign-in cannot be pointed anywhere but the app's own page view (no open redirect).
4. The app still shows and changes the owner's real visitors setting correctly for a page whose setting is off while the frame's answer says true.
5. The example, the tool text and the changed templates show "Sign in to change this" only when view only and only where a link id is in the address; the link reaches the open address in a real browser from inside the viewer's sandbox.
6. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers and view projects and the browser tests touched pass. No test is skipped or weakened; any existing assertion changed is listed with the reason.

## Threat model

- **Writes.** No new way to write: the app's write path already requires a session, the form token and an edit role. Only what the page is *told* changes, and only inside the app's frame.
- **What the public viewer serves.** Unchanged: no cookie, no credential, no new header, no new address on `speck.page`.
- **The open address.** It must not reveal whether a link exists or is private to someone without access, must not be an open redirect, and must not carry the link id anywhere but the app's own navigation (no logging of it, no third party).
- **The sign-in link inside a page** is ordinary page content pointing at the app; a hostile page could already link anywhere. It must not carry anything about the visitor.

## Budget / stopping condition

Stop and report if item 1 cannot be done without changing the write path or the viewer, if the sandbox forbids opening the link in any window, or if the open address needs a new capability that authorizes differently from reading a page by its link.

Review rounds: 2
