---
id: R-0026
task: T-0209
title: Spaces, in place of organizations
author: executive
date: 2026-12-21
revision: 1
status: design (the founder's decisions FDN-091 to FDN-094; replaces the organization parts of R-0020 revision 2)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0026 Spaces, in place of organizations

Short on purpose. It records what the founder decided on 2026-12-21, the model that follows, and the builds. Where it says nothing, R-0020 revision 2 still holds (moving §6.4, invites by link §10, cost §12). Marks: **[decided]** the founder said it; **[default]** the executive's choice, open to change; **[read]** seen in the code at `9450386`.

## 1. Decisions

- **FDN-091 [decided].** There are only spaces; "organization" is dropped. A person can belong to many spaces and always has one personal space, shown first after sign-in. Spaces are created and managed in the app; managing a space is inviting people. The pages page lets you pick a space. Three roles: **Viewer** sees; **Contributor** sees and edits pages; **Admin** does everything and invites to the space. A page can be moved from one space to another.
- **FDN-092 [decided].** A shared space has its own allowance (the same numbers as a person to start with). Paid packages with higher limits for a monthly fee are wanted later, so limits stay per space and overridable on the space's row. Nothing paid is built now.
- **FDN-093 [decided].** A space Viewer can comment, like a viewer of one page today (one meaning of "view" everywhere).
- **FDN-094 [decided].** A page in a shared space may be public. A space has a setting, for its Admins, that forbids public pages in that space. Where public pages are allowed, a Contributor may make a page public too.

## 2. Model

- **Tables** (one add-only migration): `spaces(id, name, created_by, created_at, public_pages, limit_bytes, limit_pages, limit_per_day)` and `space_members(space_id, account_id, role, added_at)`, role one of `viewer`, `contributor`, `admin`. `public_pages` is 1 (allowed, the start value) or 0. Limit columns NULL mean `ACCOUNT_LIMITS`.
- **The personal space is implicit [default]:** its id is the account id; it has no row and no members table entry, and nobody else can be invited into it. Every existing page and folder already has `owner = account id`, so nothing is backfilled. **[read]**
- **A shared space's pages and folders carry the space id** in `artifacts.owner`, `folders.owner`, `page_folders.owner` (R-0020 §5.1). Limits, the page list and folders are already keyed by `owner`. **[read]**
- **Pins stay per person.** Space invites reuse `invites` with `kind = 'space'`. Page grants and page invites are unchanged and are how one outside person sees one page.
- **Bounds [default, confirmed by the founder 2026-12-21]:** a person creates at most 3 shared spaces (a number that can be raised on the person's account, because creating more than 3 is meant to be part of a paid package), belongs to at most 20, a space has at most 50 members and 50 live invites; invite links are single use and last 7 days.

## 3. The rule

`roleOf` gains one fact, the caller's role in the space that owns the page (`spaceRole`).

1. The page is in the caller's personal space (today's `mayActOn`) → manage.
2. No account → nothing. House pages → nothing.
3. `spaceRole` is admin → manage, also on an archived page.
4. The page is not shown → nothing.
5. Otherwise the better of the space role (contributor → edit, viewer → view) and a page grant.

Public visibility gives no role; the founder key stays in `mayReach`.

| What | Viewer | Contributor | Admin | Not a member |
| --- | --- | --- | --- | --- |
| See the space, its folders and pages; open pages; read state, comments, older versions | yes | yes | yes | the unknown answer |
| Comment | yes | yes | yes | no |
| Publish into the space, revise, set state, add pictures, resolve comments, folders | no | yes | yes | no |
| Make a page public or private again (only if the space allows public pages) | no | yes | yes | no |
| Archive and put back, invite a person to one page, move a page out **[default]** | no | no | yes | no |
| Move a page of one's own personal space in | no | yes | yes | no |
| Invite to the space, see and remove members, the public-pages setting | no | no | yes | no |

- **New pages in a shared space start private to the space [default].**
- **Turning public pages off [default]:** the space's public pages become private in the same action, and the dialog says how many.
- **Take-down:** an Admin archives and puts back; a founder take-down stays the founder's to undo.
- **Publish keys:** a key acts as its person and publishes into the personal space unless the call names a space where the person is Contributor or Admin. A key never invites, moves pages or changes visibility.
- **Suspension:** a suspended person's pages in another's space stay. A space whose creator is suspended stops being served, like a suspended person's own pages.
- **Limits:** a write counts against the space that owns the page (`guardSql` already counts by `owner`; overrides come from the `spaces` row).

## 4. Builds

| Build | What | Risk | Founder sees |
| --- | --- | --- | --- |
| S1 | Migration, `spaceRole`, the rule, take-down for Admins, suspension by creator, limits from the space, `listShared` without spaces the caller is in | boundary | nothing |
| S2 | Capabilities and `/_api/` routes: list and create spaces, pages and folders of a space, move pages between spaces, visibility by role and the space's setting | boundary | nothing |
| S3 | The app: pick a space on Pages, New space, Move to a space | standard | spaces in the app |
| S4 | Invite to a space, accept, members, remove, leave, the public-pages setting; the manage screen | boundary | a second person in a space |
| S5 | Agents: `space` on publish, `whoami.spaces`, `list_artifacts` by space | boundary | an agent publishes into a space |
| S6 | Rename, delete an empty space, change a member's role | standard | finishing |

S1, then S2, then S3 and S4 side by side; S5 beside them once S1 is in.

## 5. Open

- Showing a new space invite link inside the app: FDN-087 names page invite links only. Until the founder extends it (an `AGENTS.md` proposal), a space invite link is shown on a server-rendered page, as a key is.
- Paid packages (FDN-092): not designed. Notes are on the board card `paid-packages`: low limits to start, a monthly fee for higher limits and for more than 3 spaces.
- The founder confirmed every **[default]** in this document on 2026-12-21.
