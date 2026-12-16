---
id: R-0020
task: T-0120, T-0122
title: Sharing a page, who may see it, and organizations
author: architect
date: 2026-12-16
revision: 2
status: design (records the founder's decisions of 2026-12-16; one open decision, O1)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0020 Sharing a page, who may see it, and organizations

## Revised 2026-12-16 (revision 2, T-0122)

You answered V1 to V6 on 2026-12-16. This revision records the answers as **decided** and changes the design where they differ from revision 1. What changed:

- **Decisions recorded** (§0): V1 a, V2 a, V3 **b**, V4 a, V5 **b** (configurable per person and per organization), V6 **c** with a as fallback. The invite link was decided earlier the same day. None of these is reopened here.
- **Organizations own pages** (§5.2, new §6): a page's owner is a person or an organization. The owner id that pages, limits and folders already use now names a **space**: a person's or an organization's. Nothing is built twice: T-0118's folders and `mayActOn` are extended, not copied.
- **The organization's space in the app** (new §8): a rail with Personal, each organization and Shared with me; folders per space; drag and "Move to…" between spaces.
- **Default visibility** (new §7): a setting on the person and on the organization, restricted unless changed. What `publish_artifact`, `/v1` and the chat view return for a restricted page, in exact words.
- **Pictures** (new §9): put inline as `data:` addresses in the app's frame and the chat view, within a budget; served by address where that cannot work.
- **Roles** (§5.3, §5.4): three page roles, **manage**, **edit** and **view**. The authorization table now covers organization owners and members, the founder key, suspended accounts, and archived and founder-removed pages.
- **The review's notes** S1 to S14 and F1 to F4 (`work/tasks/T-0120-sharing-design/verification.md`) are carried into the text and the build tasks; §15 lists where each went.
- **V1 stays revisable** (new §3.6): what would change if you later want restricted pages on `speck.page`.
- **Build tasks re-cut** (§13): B1 to B7. The first ships private pages for you alone.
- **One open decision, O1** (§14): what an organization's members may do with its pages.
- Sections 1 to 4 (what exists, how others do it, serving options, the prototype) stand as written, except the a4 wording (review S2) and two facts about code merged since (T-0119, T-0121).

## 0. Your decisions

| | Decision | Your words | Decided |
| --- | --- | --- | --- |
| **Invite** | How people are invited | "Invite should come via an invite link that they share however they like" | An invite link; no email (§10) |
| **V1** | How a restricted page is served | "V1 I am a bit on the fence about but I'll try recommended for now." | **(a)** only in the app's page view and the chat view. Kept revisable (§3.6) |
| **V2** | What "view" allows | "I think view only should allow a view and comment bit without edits." | **(a)** see and comment, no edits |
| **V3** | Who may own a page | "organizations should own the page. We should take inspiration from notion or Excalidraw how the personal/org pages work. I think maybe we have a place on the management page we can drag/move the page to that represents an organization directory that can how its own folders and what not." | **(b)** an organization can own pages, with its own space and folders; pages move by drag between spaces |
| **V4** | People per invite link | "V4 recommended." | **(a)** one |
| **V5** | Visibility of a new page | "it should be b but configurable at the user and org level." | **(b)** restricted unless made public; the default is a setting on the person and on the organization |
| **V6** | Pictures of a restricted page | "lets go with c and a as fallback." | **(c)** inline in the document shown in the app; fall back to **(a)** (served by their unguessable address) where c cannot work |

Your three original asks, for reference: "invite other people to contribute to a site so they can comment and things like that with their agents"; "a visibility policy … only visible to you when you're authenticated for people you've … explicitly shared the page with and then you can have public where anybody can see it. I don't think I want public edit yet"; "users are part of an organization and can belong to many organizations … when you grant share access you can specify that you want anyone in the organization to be able to view or edit the page."

## The answer in short

- **Spaces.** Every page belongs to one **space**: a person's (Personal) or an organization's. The column that says so is the one pages already have, `artifacts.owner`; it now holds an account id or an organization id. Limits, the Pages list and T-0118's folders are already keyed by it, so an organization gets its own limits, list and folders with no second implementation. **[read: `guardSql`, `listMine`, `0020_folders.sql`; inferred]**
- **Visibility.** A page is **public** (today's behaviour; every existing page) or **restricted**. A new page is restricted unless its space's setting says public. A key or an agent can make a page restricted but never public. **[decided V5 b; inferred]**
- **Serving.** A restricted page is shown only in the app's page view (T-0119's sandboxed frame address) and in an agent's chat view. `speck.page` keeps serving public pages only, byte for byte as today. **[decided V1 a; tried in revision 1, §4]**
- **Roles.** On one page a caller has **manage**, **edit**, **view** or nothing, from one function in the core, `roleOf` (AP-009). The page's person owner and an organization's owners manage; an organization's members edit its pages; grants give a person edit or view. "View" is see and comment (V2 a). **[inferred]**
- **Agents.** A key or connection always acts as its person. It may publish into an organization the person belongs to (`organization` on publish), and gets back the app address for a restricted page, with words saying it is not a public link (§7.3). **[inferred]**
- **Pictures** of a restricted page are put inline in the frame and the chat view, up to 2 MB of pictures per page; past that, or where the address is built by script, they load by address as today (§9). **[decided V6 c then a; tried: timing, §9]**
- **Boundaries.** No grant, invite or organization holds or shows a key. Take-down is unchanged; archived and founder-removed pages give nothing to anyone but those who manage them. Public pages are served from the same rows with the same bytes; `workers/view` does not change. **[inferred]**
- **Cost: $0** on the Free plan (§12).

**Three facts to know** (review F3, F4, S5):
1. **The `founder` key reads every page, restricted ones included** (`mayReach`). "Private" is private from other people, not from the operator.
2. **Edit on a public page changes what everyone sees** at that link, under the page's owner (you, or your organization).
3. **Making a page restricted does not recall previews already posted** in chat apps (title, description, picture, which the chat app keeps), nor copies people saved. Making it public again reopens the old link for everyone who ever had it.

Code is cited at commit `fd3a7e4` (`origin/main` plus this task's contract), and T-0121 at `8d28577` (branch `t-0121-main`, in review). Outside facts are marked **[read: source]**, read on 2026-12-16 (§16). Things I ran are marked **[tried]**. Conclusions are marked **[inferred]**. What I could not verify is in §17.

## 1. What exists

- **Who may act** is two functions in `packages/core/src/capabilities.ts` **[read]**:
  - `mayActOn` (line 182): a person's key, OAuth connection or session acts on pages its account owns (`owner === principal.account`); a house key on pages with no owner; `e2e` only on its own.
  - `mayReach` (line 192): `mayActOn`, plus the `founder` key on any page not made by `e2e`, for reading and take-down only.
  - Every refusal is the unknown-page answer, `not_found` "no such artifact".
- **The principal** (`packages/core/src/auth.ts`) has `label`, `via`, `account`, `house` and `name`. A key, an OAuth grant and a session of one account all give `user:<account id>`; `personOf` (line 2329) builds the session's principal. **[read]**
- **Limits** are counted per `artifacts.owner`: `guardSql` (`workers/api/src/store.ts` line 45) sums the bytes and counts the pages, versions and pictures of pages `WHERE x.owner = ?`, and reads overrides from `accounts` by that id. `writeGuard` and `commentGuard` pass the caller's account as that owner, which today is always the page's owner. **[read]**
- **"Live"** means the page has a link that is not revoked; take-down revokes the links (R-0005 §6). Suspension hides every page of the account in the viewer's queries (`suspended(...)`, `store.ts` line 28, a join of `artifacts.owner` on `accounts`). **[read]**
- **The viewer** serves `/a/<linkId>` when the link is live and the owner is not suspended (`readLinked`, `readLinkedPage`), `/a/<linkId>/preview.jpg` on the same rule, `/i/<imageId>` while the image's page has a live link, and `/s/<linkId>` on the link alone. It never sets a cookie. **[read: `workers/view/README.md`]**
- **Screenshots** load the public address with no credential (`takeScreenshot`); the job picks pages with `screenshotCandidates` and checks one with `screenshotTargetOf`. **[read]**
- **The chat view** gets the html through `previewArtifact` (`mayReach`, live, not suspended) and draws it in a sandboxed `srcdoc` frame; its pictures load from `speck.page/i/`. **[read]**
- **The page view and frame address (T-0119, merged):** `/pages/<uuid>`, `GET /_frame/pages/<id>?v=`, `framePolicy` (`img-src` allows `data:`), the shell's `frame-src`, `previewMyPage` and `listMyComments`, each `personOf` then the existing capability. The view's loader finds the page in the person's **own** page list (`getPages`), and `/pages/<uuid>` with no session answers `303 /`. **[read: T-0119 result; review of T-0120]**
- **Writing comments from the view (T-0121, in review):** `addMyComment` and `setMyCommentResolved`, each `personOf` then `addComment` / `setCommentResolved`. **[read: `t-0121-main`]**
- **Folders (T-0118, merged):** `folders (id, owner, name, parent_id, created_at)` and `page_folders (artifact_id PRIMARY KEY, folder_id, owner)`, keyed by the same owner id; `listMyFolders`, `makeMyFolder`, `renameMyFolder`, `deleteMyFolder`, `moveMyItems`; the Pages screen with dnd-kit. **[read]**
- **Sign-in** keeps only a keyed hash of a verified email (R-0012 A2). It already resumes to a saved target for agents: the `__Host-authorize` cookie and `resumeTarget` (`app.ts` lines 49, 393), and a hop page for a cross-site arrival with no cookie (`hopPage`, line 424). **[read]**

## 2. How others model this (only what informs a choice)

- **Google Drive** **[read: support.google.com/drive/answer/2494822]**: roles Viewer, Commenter, Editor; general access "Restricted" or "Anyone with the link" ("viewing is the only action allowed").
- **Notion, sharing** **[read: notion.com/help/sharing-and-permissions]**: Full access, Can edit ("not share the page with others"), Can comment, Can view.
- **Notion, sidebar** **[read: notion.com/help/navigate-with-the-sidebar]**: three sections. **Private**: "Anything you add here is only visible to you". **Shared**: pages shared with specific people. **Teamspaces**: one per team. Moving a page from Teamspaces or Shared into Private: "others will lose access".
- **Notion, teamspaces** **[read: notion.com/help/intro-to-teamspaces]**: an owner has "full access to all pages within the teamspace by default" and the settings; a member gets access to pages "as set by owners" and no settings. A page moves by `•••` then **Move to** and a teamspace. Members may **Leave teamspace**; only owners archive it, and teamspaces "can only be archived, not deleted".
- **Excalidraw+** **[read: plus.excalidraw.com/excalidraw-for-teams; plus.excalidraw.com/changelog]**: a workspace for a team, "Organize into collections", "Invite collaborators by link", "Readonly links", "Role-based access control" (roles not named on the page). The changelog has members' **private scenes** beside the workspace's (2026-03-31, "a cleaner layout for private scenes"; 2026-09-30, members "export their private scenes even from canceled or locked workspaces"), "personal and workspace-wide collections" (2026-04-30), and a **move/duplicate modal** (2026-07-31). I found no page that says which role may move a scene between them.
- **GitHub organizations** **[read: docs.github.com, "Roles in an organization"]**: owners with "complete administrative access"; members, "the default, non-administrative role".

**What I took** **[inferred]**:
- From Notion's sidebar: one rail with **Personal**, each organization, and **Shared with me**. Moving between them uses drag or **Move to…**, and the dialog says who gains or loses access.
- From Notion's teamspaces and GitHub: **two organization roles, owner and member**. Owners run the organization and manage its pages; members work in it.
- From Excalidraw+: a person's private pages sit beside the team's. One **Move to…** picker lists spaces and their folders together.
- From all of them: "who can see" (visibility) is separate from "who has a role" (grants and membership).
- **Not taken:** Notion's archived-only teamspaces. An organization here can be deleted once it holds no pages (§6.6), because nothing is lost by that.

## 3. Serving a restricted page: the options (V1, decided a)

Revision 1 compared four options; you chose (a). The comparison stands as written in revision 1 (`git show 6d9b705:docs/research/R-0020-sharing-visibility-organizations.md`, §3.1 to §3.5). In short:
- **(a) app and chat view only (decided):** the viewer is unchanged; a copied app address works only for people with access; a link-preview bot gets the app's home page; a hostile page in the frame reaches no session. **[tried: a1, a5, a6]**
- **(b) a signed short-lived address on `speck.page`:** the copied address bar opens the page for anyone until it expires. **[tried: b3]**
- **(c) a session cookie on `speck.page`:** breaks the no-cookie rule; every stranger's page then runs one lost sandbox away from the session. **[tried: c1 to c5]**
- **(d) secret links only:** does not meet "only people I shared with".

### 3.1 What (a) changes **[inferred unless marked]**

- **The viewer's Worker: nothing.** The API's store reads that serve `speck.page` (`readLinked`, `readLinkedPage`, `readLinkedScreenshot`, `isLinkLive`, `readLinkedSlots`, `changeSlotAsGuest`) gain `visibility IS NULL` on the page (NULL is public). Two of them read `links` only and need a subquery on `artifacts`, so about five edits (review §1). For a public page the condition is true, so the same row and the same bytes come back.
- **Screenshots: both queries** (review S3). `screenshotCandidates` and `screenshotTargetOf`'s `live` gain the same condition. With only the target checked, the 10-minute job (`limit: 1`, newest first) would pick the same restricted page every time and no other page would get a screenshot. With only the candidates checked, `screenshotAfterWrite` would still spend a counted Browser Run call on a 404.
- **The app's page view** answers for `roleOf` ≥ view instead of "your own page" (§5.3). Its loader reads that one page through a new `GET /_api/pages/<id>` (`readMyPage`, by `roleOf`), not the person's own list (review: the loader).
- **A shared app address clicked from another site** (review S1). The session cookie is `SameSite=Strict`, so a click from a chat or mail arrives with no cookie. `/pages/<uuid>` with no cookie and `Sec-Fetch-Site` other than `same-origin` or `none` answers the existing `hopPage`, as `/authorize` does; only with no session after the hop does it go on to sign-in. **[read: `app.ts` line 437; tried by the reviewer, r1 and r2]**
- **Sign in, then come back** (review S12). The `__Host-authorize` / `resumeTarget` pattern is extended to two more exact targets, `/pages/<uuid>` and `/invite/<secret>`, each checked against its one pattern; nothing else is accepted. No second resume cookie is added. **[read: `resumeTarget`; tried by the reviewer, r3]**
- **Open, on a card and in the view** (review S4): for a restricted page, the card's **Open** and T-0119's **Open page** open the app's page view, not `speck.page`.
- **Links out of a page in the frame** (revision 1 §3.1.1): the app shows the address as text with its own **Open** button; a page's message never opens anything by itself. **[tried: a5]**

### 3.2 The a4 result, corrected (review S2)

Revision 1 said a tab opened "with the popup blocker on" for a message posted with no click. The reviewer showed that in this harness headless Chromium opens a popup on page load with no activation at all, so a4 says nothing about a person's browser. The choice does not change: any click inside the frame, even on plain text, gives the page about 5 seconds of activation, so the app's own **Open** button stays the safe design. **[read: review §2]**

### 3.3 What a restricted page answers, everywhere

| Where | A caller with view or more | Anyone else |
| --- | --- | --- |
| `speck.page/a/<linkId>`, `preview.jpg`, `/s/<linkId>` | the unknown-link answer (no one is served there) | the unknown-link answer, byte for byte |
| `speck.page/i/<imageId>` | served while the page is live (V6 a fallback, §9) | the same: whoever holds the address |
| `app.speck.page/pages/<id>` | the page view | signed in: `404 Not found`, as an unknown id; no cookie: hop, then sign-in |
| Tools and `/v1` | per §5.4 | `not_found` "no such artifact" |
| Screenshot | none taken while restricted; one taken while public stays, shown in the app to people with access | none |

**Left out: a hint in the unknown-link answer** (review S14). That answer is the viewer's one answer for unknown, archived and restricted links; adding words changes `workers/view` bytes for every unknown link. Under V5 b a restricted page never hands out a `speck.page` link in the first place (§7.3), so only pages switched from public hold dead links, and the switch dialog says so (§8.4). **[inferred]**

### 3.4 to 3.5

Unchanged from revision 1.

### 3.6 If you later choose otherwise for V1

You said you are on the fence about V1. Nothing in the model, the schema or the build tasks rules out serving restricted pages on `speck.page` later **[inferred]**:
- **The model does not depend on (a).** `visibility`, grants, spaces and `roleOf` say who may see a page, not where. The only place that says "the viewer serves public pages only" is the condition in the store's viewer reads (§3.1).
- **What would change for (b), a signed short-lived address:** the app mints `speck.page/a/<linkId>?t=…` for a caller whose `roleOf` is view or more; an RPC checks the token; the store's viewer reads accept "public, or restricted with a good token" instead of "public"; `/s/` needs the token too or stays off. The `/v1` and tool answers would offer that address on request. This touches **B1's** viewer reads and publish answer, plus `workers/view` (reading the parameter), which is a boundary task of its own.
- **What would change for (c), a viewer session:** a hand-off route, a cookie on `speck.page` (against R-0003's rule, which you would be overruling), and the same store reads. It touches **B1** and `workers/view`.
- **What would not change either way:** the app's page view, the chat view, inline pictures (§9), grants, invites, organizations and every table.
- **Recommended path if you change your mind:** tell the executive which option; it becomes one new task after B1, with B1's tests showing that public pages are unchanged.

## 4. What was tried

As in revision 1 (`work/tasks/T-0120-sharing-design/prototype/proto.mjs`, run with `node proto.mjs` in that folder; output `run-output.txt`; the reviewer re-ran it byte for byte). Read a4 as corrected in §3.2. Added in this revision:
- **Inlining time** **[tried]**: `$TMPDIR/spectral-plane/T-0122/b64.mjs` (a throwaway, not in the repository). Node 22 on this machine base64-encoded random bytes and spliced them into a page in place of one `/i/<id>` text: 0.5 MB of picture in 1.3 ms, 2 MB in 2.6 ms, 8 MB in 11.9 ms, 15 MB in 15.4 ms. It stands in for a Worker; workerd's speed is not measured (§17).
- **Notion and Excalidraw+** were read, not tried (§2).

## 5. The model and the rule

### 5.1 The data (add-only migrations, one per build task that needs it)

```sql
-- B1
ALTER TABLE artifacts ADD COLUMN visibility TEXT;     -- NULL: public (every page today); 'restricted'
ALTER TABLE accounts  ADD COLUMN new_pages TEXT;      -- NULL: restricted (V5 b); 'public'
-- B3
CREATE TABLE orgs (
  id TEXT PRIMARY KEY,            -- a fresh UUID; never an account id
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,       -- an account id
  created_at TEXT NOT NULL,
  new_pages TEXT,                 -- NULL: restricted; 'public'
  limit_bytes INTEGER, limit_pages INTEGER, limit_per_day INTEGER   -- NULL: ACCOUNT_LIMITS, as on accounts
);
CREATE TABLE org_members (
  org_id TEXT NOT NULL, account_id TEXT NOT NULL,
  role TEXT NOT NULL,             -- 'owner' | 'member'
  added_at TEXT NOT NULL,
  PRIMARY KEY (org_id, account_id)
);
CREATE INDEX org_members_account ON org_members (account_id);
-- B4
CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,   -- SHA-256 of the secret in the link; never the secret
  kind TEXT NOT NULL,                 -- 'org' (B4) | 'page' (B5)
  target_id TEXT NOT NULL,            -- the organization id or the artifact id
  role TEXT NOT NULL,                 -- 'member' for an organization; 'view' | 'edit' for a page
  created_by TEXT NOT NULL,           -- the inviter's account id
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  used_by TEXT, used_at TEXT, revoked_at TEXT
);
CREATE INDEX invites_target ON invites (kind, target_id);
-- B5
CREATE TABLE page_grants (
  artifact_id TEXT NOT NULL,
  grantee_kind TEXT NOT NULL,     -- 'account' (B5) | 'org' (B7)
  grantee_id TEXT NOT NULL,
  role TEXT NOT NULL,             -- 'view' | 'edit'
  granted_by TEXT NOT NULL,       -- the granting person's account id
  created_at TEXT NOT NULL,
  PRIMARY KEY (artifact_id, grantee_kind, grantee_id)
);
CREATE INDEX page_grants_grantee ON page_grants (grantee_kind, grantee_id);
```

- **A page's space is `artifacts.owner`**: an account id (Personal), an organization id, or NULL (house and `e2e` pages, unchanged). An id is an organization exactly when `orgs` has a row with it. Organization ids are fresh UUIDs, as account ids are, so the two never meet. **[inferred]**
- **Why the same column, not a new `org_id`:** `guardSql`, `listMine`, `folders.owner`, `page_folders.owner`, `commentBytes` and `limitsOf` are all keyed by it. With the organization's id there, an organization's storage, page count, daily writes, pictures, page list and folders work through the code that exists. `mayActOn` compares `owner` with `principal.account`, so an organization's page is refused to every key until `roleOf` says otherwise: the safe default. **[read; inferred]**
- **Three places must learn about organizations** **[read; inferred]**:
  - `guardSql`'s overrides read `accounts` then `orgs`: `COALESCE((SELECT limit_bytes FROM accounts WHERE id = ?), (SELECT limit_bytes FROM orgs WHERE id = ?), default)`.
  - `suspended(...)` joins `accounts` on `owner`, so an organization's page is never "suspended". That is intended: one member's suspension does not hide the organization's pages.
  - The account join of T-0094 (one account absorbed into another) must carry `org_members`, `page_grants` and `invites.created_by` across in its batch, as it carries pages.
- **"Private", "shared", "public"** are what the app says. Stored, there are two things: `visibility`, and who has a role (the space's members and the grants). **[inferred]**
- **Existing pages:** `visibility` NULL is public, so nothing is migrated and nothing anyone sees changes. Code deployed before B1 inserts rows without the column, which is NULL, which is public, so the deploy window is safe. **[inferred]**
- **Changing visibility** keeps the link. Restricted then public again makes the old link work again. "Change the link" is left out.

### 5.2 Organizations

- **Anyone signed in may create one**, at most **3 per account**. They are its first owner. (Revision 1 said 10. Each organization now holds its own storage allowance, so the number multiplies what one person can store, §12.) **[inferred]**
- **Roles: owner and member**, as Notion's teamspaces and GitHub have. No admin role. An owner of the organization **manages** each of its pages (§5.3). A member **edits** them (O1, §14). **[read; inferred]**
- **Owners:** rename the organization and set its default for new pages (§7); invite by link (§10), remove members, make a member an owner and an owner a member; manage its pages (§5.4); move pages out of it; delete it (§6.6).
- **Members:** see the space, its folders and pages, and the member list (display names); publish into it; edit its pages; file pages in its folders; leave.
- **The last owner** cannot leave or step down. They make someone else owner first, or delete the organization.
- **Bounds** (one constant, as `ACCOUNT_LIMITS`): 50 members per organization; member of at most 20 organizations; 50 live invites per organization.
- **An organization holds no keys.** Every key and connection is a person's, acting as that person within `roleOf` (§11). **[inferred]**

### 5.3 The rule: `roleOf`

One function in `capabilities.ts`, called by every capability that names a page (AP-009). `mayActOn` and `mayReach` stay as they are and become parts of it.

```text
roleOf(principal, page) -> "manage" | "edit" | "view" | none
  page = { createdBy, owner, ownerIsOrg, shown, callerOrgRole, grants }
    shown:          a live link, and (for a person's page) its owner not suspended, as SHOWN computes it
    callerOrgRole:  the caller's role in the page's organization: "owner" | "member" | none (one join on org_members)

  1. if mayActOn(principal, page.createdBy, page.owner)           -> "manage"  (a person's own page; house pages for house keys)
  2. if principal.account is undefined                            -> none      (house keys, founder, e2e get nothing more)
  3. if page.owner is null or page.createdBy == "e2e"             -> none      (house and e2e pages are never shared)
  4. if page.ownerIsOrg and page.callerOrgRole == "owner"         -> "manage"
  5. if not page.shown                                            -> none      (archived or founder-removed, or a suspended person's page)
  6. if page.ownerIsOrg and page.callerOrgRole == "member"        -> "edit"    (O1 a)
  7. best of the grants that name the caller, directly or through an organization the caller is in (B7)
                                                                  -> "edit" | "view" | none
```

- **Visibility does not appear in `roleOf`.** Public means "the viewer serves the link"; it gives no key, session or connection a role. A stranger's agent cannot read a public page through the API, exactly as today. **[read: `mayReach`]**
- **`mayReach`** stays beside it, unchanged: the founder key reads and takes down any page not made by `e2e`, organizations' included.
- **One read.** The store's `stateOf` and `previewOf` gain, in the same query, `orgs` by `owner`, the caller's `org_members` row for it, and the caller's best grant. **[inferred]**
- **Every refusal stays the one unknown-page answer** ("no such artifact", or "no such artifact, or it is not live…" for comment writes). A caller asking for more than their role allows gets it too, so a role is never revealed to someone probing. **[inferred]**
- **Rule 4 before rule 5:** an organization's owners manage its archived pages (to put them back or move them), as a person does their own. Members and grantees get nothing on an archived page. **[inferred]**

### 5.4 What each role may do

Columns, for one page: **PO** the person who owns it (their Personal page); **OO** an owner of the organization that owns it; **OM** a member of that organization; **E** a person with an edit grant; **V** a person with a view grant; **S** a stranger, signed in or with a key; **L** someone with only the public link; **F** the `founder` key. PO and OO are "manage"; OM and E are "edit"; V is "view". "—" is the unknown answer.

| Capability (tool / route) | PO, OO (manage) | OM, E (edit) | V (view) | S | L | F |
| --- | --- | --- | --- | --- | --- | --- |
| `publishArtifact` (`publish_artifact`, `POST /v1/artifacts`) | a new page in their own Personal space, or in an organization they are in (`organization`, §11) | same | same | own Personal only | — | as today (no owner) |
| `getArtifact` (`get_artifact`, `/v1/artifacts/{id}`, `lookup`) | yes, with `role`, `visibility`, `space` | yes | title, version, live, `role`; no `versions` list | — | — | yes, as today |
| `listArtifacts` (`list_artifacts`) | `scope: "mine"` (default, Personal, as today); `"org:<id>"` for an organization's space | `"org:<id>"`; `"shared"` | `"shared"` | own only | — | as today |
| `readArtifact` (`read_artifact`) | any version | any version | the shown version only | — | — | as today |
| `showArtifact` (`show_page`), `previewArtifact` (`preview_page`, `/preview`) | yes | yes | yes | — | — | as today |
| `reviseArtifact` (html, restore, title) | yes | yes | — | — | — | — |
| `setState` | yes | yes | — | — | — | — |
| `readState`, `wait_for_state` | yes | yes | yes | — | — | — |
| `addImage`, `add_preview_image` | yes | yes | — | — | — | — |
| `listComments` (`list_comments`) | yes, also while archived | yes | yes | — | — | as today |
| `addComment` (new thread, reply) | yes | yes | yes (V2 a) | — | — | — |
| `setCommentResolved` | yes | yes | — | — | — | — |
| `takeDownArtifact` (key) | yes | — | — | — | — | yes |
| `putBackArtifact` (key) | yes, unless the founder took it down (as today) | — | — | — | — | yes |
| `whoami` | unchanged, plus `organizations: [{id, name, role}]` | | | | | |
| `viewPage`, `viewPreview`, `viewState`, `writeState` (`/a/`, `preview.jpg`, `/s/`) | public pages only, for everyone, as today | | | | | |
| `viewImage` (`/i/`) | while the page is live, any visibility (V6 a fallback) | | | | | |
| `takeScreenshot` (system) | public, live pages only (S3) | | | | | |
| `listMyPages` (Pages screen) | the space they are looking at (Personal, or an organization they are in) | the organization's space; "Shared with me" | "Shared with me" | — | — | — |
| `readMyPage` (new, the view's loader), `previewMyPage`, `/_frame/pages/<id>`, `listMyComments`, `readPagePicture` | yes | yes | yes | — | — | — |
| `addMyComment` (T-0121) | yes | yes | yes | — | — | — |
| `setMyCommentResolved` (T-0121) | yes | yes | — | — | — | — |
| `takeDownMyPage`, `putBackMyPage` | yes | — | — | — | — | — |
| Folders in a space (`listMyFolders`, `makeMyFolder`, `renameMyFolder`, `deleteMyFolder`, `moveMyItems` within the space) | anyone in the space (the person; any owner or member of the organization) | (OM as left; E: no, a grant is not a place in the space) | — | — | — | — |
| `movePagesToSpace` (new, §6.4) | yes: to their own Personal space or an organization they are in | — | — | — | — | — |
| `setMyPageVisibility` (new) | yes, by session only | — | — | — | — | — |
| Grants and page invites (new, B5) | yes, by session only | — | — | — | — | — |
| `setMyNewPages` (new: the person's default) | own account only, by session | | | | | |
| Organization: rename, default, invites, members, roles, delete (new) | owners of it, by session only | members: list, leave | | | | |
| Keys, agents, profile, ways to sign in, account and founder capabilities | unchanged | | | | | |

The other callers, for every row **[inferred]**:
- **A suspended account** has no session, key or connection (all three are refused at the store), so it acts on nothing. Its Personal pages answer unknown to everyone (rule 5); its organizations' pages stay as they are for the other members.
- **An archived page** answers only to manage (rule 4 for organizations, rule 1 for a person): put back, comments read, move. Everyone else: unknown.
- **A founder-removed page** is archived by the `founder` key; only the founder key puts it back (`putBack` already refuses the owner). Manage may still read its comments and move it (moving makes nothing visible).
- **House and `e2e` pages** are unchanged in every row (rules 1 to 3).

**What "edit" allows** (OM and E): revise (new html, title, restore an old version), read every version and the version list, set and read state, add pictures, comment, resolve and reopen threads, show the page in a chat. **What stays with manage:** visibility, grants and invites, take-down and put-back, moving between spaces, and anything about the owner's account or the organization. Like Notion's "Can edit", an editor cannot share. **[read: Notion; inferred]**

**What "view" allows** (V2 a): see the shown version (in the app, the chat view, and `read_artifact` of that version), read state, read comments, write comments and replies. Not: resolve, old versions, the version list, edits.

**Limits: every limit is the space's** (replacing revision 1's split of `writeGuard`). `writeGuard` and `commentGuard` pass the **page's** `owner` instead of the caller's account. For a person's own page that is the same value as today. On an organization's page, every member's writes count against the organization; on a shared Personal page, an editor's or viewer's writes count against the page's owner. The owner can remove a grant if someone uses it up. Per-page limits (pictures, threads) are unchanged; screenshots count as today. **[read: `guardSql`; inferred]**

**Sharing is changed only by a session that manages the page,** never by a key or connection. A key can make a page restricted (`visibility: "restricted"` at publish), which only narrows. A prompt injected through a comment or a page cannot make an agent share a page, publish it, or move it. **[inferred]**

**No account ids to collaborators** (review S6). An answer carries an account id only when it is the caller's own (`user:<own id>`) or a house key's label. Everyone else's labels in `list_comments` (`label`), `get_artifact` (`versions[].createdBy`, `takedown.createdBy`) and `preview_page` become the opaque author key of R-0017 §5.2 with the display name ("Dana", or "a person" with none). For today's pages, where every label is the owner's own, the answers are unchanged. **[read: `toCommentView`, `authorKeySecret`; inferred]**

## 6. Organizations own pages (V3 b)

### 6.1 How a page lands in an organization

- **Moving it in the app**: drag a card onto the organization in the rail, or **Move to…** (§8). Only a person who manages the page, and who is in the destination.
- **Publishing into it**: `publish_artifact` / `POST /v1/artifacts` accept `organization: "<id>"` (from `whoami`). The caller must be an owner or a member of it; otherwise the answer is the one refusal for an unknown organization, `not_found` "no such organization". The page lands at the top level of that space. **[inferred]**
- **Never by default.** With no `organization`, a page lands in the caller's Personal space, as today. A "default space" setting is left out: one more setting, and an agent could put pages in front of a team without saying so. **[inferred]**

### 6.2 What a member's agent can do

A key or connection acts as its person, so a member's agent publishes into the organization, revises its pages, comments, and reads them, as §5.4 says for OM. It cannot archive, change visibility, share or move: those are manage, and sharing is session-only.

### 6.3 Limits per organization

The same numbers as a person (`ACCOUNT_LIMITS`: 100 MB stored, 200 pages, 200 publishes and updates a day, 30 pictures a page, 100 pictures a day), counted over the organization's pages by `guardSql`, with overrides on its `orgs` row. A refusal names the organization: "this organization has reached its limit of 200 pages, so nothing was published." **[read; inferred]**

### 6.4 Moving a page between spaces

`movePagesToSpace({csrf, pageIds (1 to 100), to: "personal" | <orgId>, folderId?})`: session only, a plain `/_api/` write.

| | Rule |
| --- | --- |
| Who | Someone who manages every named page (PO, or OO of the source organization), and who is in `to`: their own Personal space, or an organization where they are owner or member. Otherwise the unknown-page answer. |
| Folders | Pages only. The page's `page_folders` row is replaced by one in `folderId` of the destination, or removed (top level). Folders do not cross spaces; dragging a folder onto another space is refused: "Folders stay in their space; move the pages in them." |
| Grants | Kept, in both directions. A grant to the destination organization itself (B7) is removed as redundant. |
| Comments | Stay on the page. Their bytes now count against the destination. |
| Link and visibility | **Unchanged.** A move never changes visibility. |
| Limits | The destination must have room for the pages and their bytes. This is checked in the same D1 batch as the move; if it has no room, nothing moves: "Acme has room for 3 more pages; nothing was moved." A move is not a publish, so it does not count as a daily write. |
| History | `versions.created_by` is unchanged: who wrote each version stays true. |
| Archived and founder-removed pages | May move (manage may still act on them); nothing about them is shown. |
| One batch | The owner change, the folder rows and the room check are one D1 batch, as T-0118's moves are. |

**A move never makes a page more visible without the mover seeing it.** The confirm dialog names who gains and who loses access, before anything moves (§8.3). **[inferred]**

### 6.5 People leaving

- **A member leaves or is removed:** access through the organization ends at their next request (nothing is copied). The organization's pages stay the organization's, including the ones they wrote. Their Personal pages, comments and keys are untouched. In the same batch: the invites they made for the organization are revoked (review S7), and grants they made from their Personal pages *to* this organization (B7) are removed (review S8).
- **An owner is demoted:** the same revocation of the organization invites they made (S7).
- **The last owner** cannot leave or step down (§5.2).
- **A member's account is suspended:** they act on nothing; the organization's pages are untouched. If the only owner is suspended, the organization has no owner who can act until the account is restored. An operator tool for that is left out (one founder; you restore the account).

### 6.6 Deleting an organization

- **Only while it owns no pages, archived ones included.** Nothing is ever deleted or made public by deleting an organization. The delete dialog says "Acme still has 12 pages. Move them to your Personal space first", with a button that runs `movePagesToSpace` for all of them, within your limits.
- Deleting removes, in one batch, the organization's row, its members, its invites, its folders and folder rows, and every grant to it.

### 6.7 Take-down of an organization's pages

- Archive and put back: the organization's owners (session or key), and the `founder` key, as for any page.
- A founder take-down cannot be undone by the organization's owners (`putBack` already refuses).
- An archived organization page answers unknown to its members until an owner puts it back.

## 7. Default visibility (V5 b)

### 7.1 The settings

- **On the person:** Account → **New pages**: "Only people with access" (restricted, the default) or "Anyone with the link (public)". Stored in `accounts.new_pages`, NULL meaning restricted. Set by `setMyNewPages`, session and form token, a plain `/_api/` write.
- **On the organization:** its settings screen (owners): the same two choices, `orgs.new_pages`.

### 7.2 Which wins

| Published | Visibility |
| --- | --- |
| Into Personal | the person's setting |
| Into an organization (`organization`) | the organization's setting; the person's does not apply |
| With `visibility: "restricted"` | restricted, whatever the setting |
| With `visibility: "public"` | refused: `invalid_request` "an agent cannot make a page public. The person can, in the app; or they can set new pages to public in their settings." A key only narrows. |
| By a house key or `e2e` (no owner) | public, as today, unless `visibility: "restricted"` (the smoke uses it) |
| Moved between spaces | unchanged (§6.4) |

### 7.3 What agents get back for a restricted page

**`publish_artifact` and `POST /v1/artifacts`:**

```json
{ "artifactId": "…", "version": 1, "visibility": "restricted",
  "viewUrl": "https://app.speck.page/pages/<artifactId>" }
```

For a public page the answer is today's, plus `"visibility": "public"`, with `viewUrl` the `speck.page/a/<linkId>` link. For a restricted page no `speck.page` link is returned. The page still has one (stored as today), and the app shows it when a person makes the page public. **[inferred]**

**`get_artifact`** adds `visibility`, `role`, `space` (`{kind: "personal"}` or `{kind: "organization", id, name}`) and `appUrl` (the app address; an id, not a secret).

**The tool description of `publish_artifact`** replaces "Returns its viewUrl once; it cannot be retrieved later." with:

> Returns viewUrl, the address to give the person. A new page is restricted unless the person has chosen otherwise: then viewUrl is the page's address in the Spectral Plane app. It opens only for people who are signed in and have access, and it is not a public link. The person can make the page public in the app; you cannot. For a public page, viewUrl is its public link; it is returned once and cannot be retrieved later. To show the page in this chat, use show_page. To publish into an organization the person belongs to, pass its id from whoami as organization.

**The server instructions** gain one line, after the look words:

> When you give the person a page, give them the viewUrl as it was returned. If its visibility is "restricted", say it opens in the Spectral Plane app for people with access, not as a public link.

**The chat view** (`show_page`, `preview_page`) is unchanged in shape: it shows a restricted page to a caller with view or more, with its pictures inline (§9).

### 7.4 The day this ships (B1)

- **Every existing page stays public** at its link, byte for byte (`visibility` NULL).
- **Every account's default starts as restricted, the founder's included**, because that is V5 b. From then on your agents' new pages come back as app addresses that open on your phone once you are signed in. The hop (§3.1) makes them open from a chat too. If that gets in your way, Account → New pages → "Anyone with the link" brings back today's behaviour for your new pages, in one change. **[inferred]**
- **The executive's handoff page** and other pages read with a publish key are unaffected: keys read by `roleOf`, not by visibility.
- **The smoke** keeps publishing as the house `e2e` key, public as today, so every existing step is unchanged. It gains one restricted page (§13, B1).

## 8. The organization's space in the app

All within `workers/api/DESIGN.md`'s rules for the React app: shadcn components, no effect hook, no timer, 40 px targets on a phone, text never markup. (The contract names `workers/api/app/DESIGN.md`; the file is `workers/api/DESIGN.md`.)

### 8.1 Wide (1024 px and up)

- **Pages gains a left rail** (a shadcn `Sidebar`-like column, 15rem). Three groups:
  - **Personal**, your space. This is today's Pages.
  - **Organizations**: each by name, with a small "Owner" badge where you are one. The group ends with **New organization**.
  - **Shared with me** (B5).
- **Addresses:** `/pages` (Personal), `/pages?space=<orgId>`, `/pages?space=<orgId>&folder=<folderId>`, `/pages/shared`. The breadcrumb starts with the space's name.
- **The main area** is T-0118's screen for the chosen space: its folders, its pages, search, tick boxes, the bar, drag within the space.
- **Drag between spaces:** each rail entry is a drop target (ring and tint, as T-0118's targets). Dropping pages on a space opens the confirm dialog (§8.3); dropping on the same space's entry moves them to its top level, as a breadcrumb step does. Keyboard: the grip's arrow keys also step onto the rail entries.
- **Move to…** lists the spaces you may move into, each with its folder tree. This is Excalidraw+'s one picker for space and folder. Picking another space opens the confirm dialog.
- **A card** in an organization's space shows the **Private** or **Public** badge (B1) and, for pages someone else wrote, "by Dana" in its muted line.

### 8.2 Phone (under 768 px)

- The rail becomes a **space button** at the top of Pages, "Personal ▾", which opens a shadcn Sheet from the bottom listing the same three groups.
- Moving between spaces is **Move to…** only (the space list first, then folders). A drag cannot reach a rail that is hidden; within a space, T-0118's long-press drag works as today.

### 8.3 The move dialog (an alert dialog)

- Title: "Move 2 pages to Acme?"
- Lines, only those that apply, in fixed words with names as text:
  - "Everyone in Acme (5 people) will be able to edit them. Acme's owners will manage them."
  - "You will be able to edit them, not manage them." (a member moving in)
  - "People in Acme will lose access; Dana and 1 other keep theirs." (moving out of an organization)
  - "One of them is public: anyone with its link can still see it."
  - "Comments go with them."
- Buttons: **Cancel**, **Move**. A refusal (no room, a folder in the selection) shows the core's words in the dialog, and nothing has moved.

### 8.4 Visibility and sharing on a page

- **The Sharing dialog** (card menu and page view, for manage): **Who can see this**: "Only people with access" or "Anyone with the link (public)"; **People with access** (B5): each Can view or Can edit, with Remove; for an organization's page, a fixed line "Everyone in Acme can edit"; **Invite with a link** (B5); live invites with Revoke.
- **Switching to public** asks first, with the two warnings of review S5 and F4: "Anyone with the link will see it. Anyone you let edit it changes what they see." **Switching to restricted** also asks first: "Its link stops working. Previews already posted in chats are not recalled. If the page uses saved state, it stops showing it here." (S4, S5)
- **Who sees the access list** (review S13): only those who manage the page. Editors and viewers see "Dana's page" or "Acme's page" in the caption, and names on comments, as they already do.

### 8.5 Who sees what

| | Rail | A page of the organization |
| --- | --- | --- |
| An organization's owner | the organization, with "Owner" | everything; Sharing; Archive; Move out |
| A member | the organization | the card; open, edit by agent, comment, file in folders; no Sharing, Archive or Move out (O1 a) |
| A non-member with a grant | not the organization | the page under Shared with me, with its role; no folders |
| A stranger | nothing | `404 Not found` at its app address; the unknown answer everywhere else |

### 8.6 The organization screen

`/orgs/<id>` (owners and members): name; **New pages** setting (owners); members with display name, sign-in name and role (owners: Make owner, Make member, Remove, each asking first); **Invite with a link** (owners, §10); live invites with Revoke; **Leave** (members, and owners who are not the last); **Delete** (owners, §6.6).

## 9. Pictures of a restricted page (V6 c, a as fallback)

### 9.1 How

- **Where:** the two places a restricted page is drawn, the frame address `GET /_frame/pages/<id>?v=` and `previewArtifact` (the chat view's html). Only for restricted pages; public pages are drawn as today.
- **What:** for each picture of this page (the `images` rows of its `artifact_id`), every exact occurrence of `/i/<imageId>` and `https://speck.page/i/<imageId>` in the stored html is replaced by `data:<stored type>;base64,<bytes>`. The text is matched exactly, against known ids only; the html is not parsed. The stored page is never changed.
- **Policy:** `framePolicy` already has `img-src data:` (from the viewer's `CSP`), and so does the chat view's. No policy changes. **[read: `header-constants.ts` line 19]**

### 9.2 The budget, and what "cannot work" means

- **At most 2,000,000 bytes of pictures inline per open** (about 2.7 MB of text), on top of the page's own 1 MiB at most. Pictures are taken in order of first appearance in the page until the next would pass the budget. The 1 MiB limit applies to what is stored (`MAX_HTML_BYTES`), not to what the frame sends. **[read; inferred]**
- **Cannot work, precisely:**
  1. The picture would pass the budget.
  2. The page builds the address by script or by any text other than the two exact forms (for example `"/i/" + id`). Nothing matches, so nothing is replaced.
  3. Reading the picture from R2 fails during the open.
- **Then (V6 a):** that picture keeps its `speck.page/i/<imageId>` address and loads from there, as today. `/i/` keeps serving a restricted page's pictures while the page is live (§3.3). The page still draws.
- **What c gains, and what it does not:**
  - It gains: the page as shown carries no picture address in the common case, so a collaborator who saves it or reads its source holds no working address, and the frame loads nothing from `speck.page`.
  - It does not gain: anyone who already holds an address keeps it until a take-down. That includes the agent that added the picture (its chat history has the `imageUrl`) and a collaborator removed after seeing a fallback picture. This is review F2, narrowed, not closed: closing it would mean `/i/` refusing restricted pages, and then the fallback would break.

### 9.3 Cost

- **CPU:** encoding 2 MB took 2.6 ms in Node on this machine **[tried, §4]**, against 10 ms of CPU per invocation on the Free plan **[read: R-0001]**. The budget keeps a margin for the rest of the request; workerd is not measured (§17).
- **R2:** one Class B read per inlined picture per open (10M a month free) **[read: R-0001]**. A page with 10 pictures opened 100 times a day is 30,000 reads a month.
- **Nothing on the viewer.** No new product.

## 10. Inviting: the invite link (decided)

The link of revision 1 §6 stands, with these changes:
- **Kinds:** organization membership (B4, member only; owners are made in the organization screen) and a page grant (B5, view or edit). An organization's page can have grants too (guests), made by its owners.
- **Who makes one:** for an organization, its owners; for a page, whoever manages it. **Only from the app, by a plain form post to a server-rendered page that shows the link once** with a Copy button (AGENTS.md: a change that creates or shows a secret stays a plain form post). No tool or `/v1` route makes one.
- **The link:** `https://app.speck.page/invite/<secret>`, 32 random bytes in hex, stored only as its SHA-256. Lost: revoke and make anew.
- **Single use (V4 a).** Expiry 7 days. At most 20 live invites per page and 50 per organization; at most 50 made per account per UTC day; at most **50 grants per page** (review S9).
- **Signed out, or a link preview:** "Someone invited you to something on Speck. Sign in to see what it is." No title, inviter or role. `GET` changes nothing.
- **A cross-site click while signed in** gets the hop (S1); signing in returns to the invite through the extended `resumeTarget` (S12).
- **Signed in:** "Dana invited you to **join Acme**" or "…to **view** the page **Plan for Q1**", **Accept** and **No thanks**. With no display name, the screen asks for one first, because others will see it. Accept is a form post with the form token; it is never silent.
- **Accepting is one conditional write** (review S9): one D1 batch whose first statement is `UPDATE invites SET used_by = ?, used_at = ? WHERE fingerprint = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ? AND <the maker may still invite>`. The next statement writes the `org_members` or `page_grants` row only if that row now has this `used_by` and `used_at`, and only under the bounds (members, grants). Two accepts at once give one membership. **[inferred]**
- **"The maker may still invite"** (review S7): for an organization invite, the maker is still an owner of it; for a page invite, the maker still manages the page. A removed or demoted owner cannot come back through an old invite, and their unused invites are revoked when they are removed or demoted (§6.5) anyway.
- **Used, expired, revoked, unknown, or a maker who may no longer invite:** one page, "This invite link can't be used. Ask the person who sent it for a new one."
- **Accepting your own, or one that gives no more than you have:** spends nothing and says so. An invite to an archived or founder-removed page, or a suspended person's page, cannot be accepted (the same one page).
- **The join rules are unchanged** (T-0094): the invite is looked at only after sign-in and any join question.
- **No people directory**, and no "offer members by name" in the share dialog (revision 1 had it). Under V3 b, a page for the team goes in the team's space, so naming one member to grant a Personal page adds little. And a grant that appears in someone's list without them accepting is what review S8 warned about.

## 11. Agents

- **A key or connection acts as its person** (`user:<account>`), within `roleOf`. Nothing new to connect.
- **`whoami`** adds `organizations: [{id, name, role}]`, so an agent can pass `organization` and `scope: "org:<id>"`.
- **`list_artifacts`** gains `scope`: `"mine"` (default, Personal, today's answer), `"org:<id>"`, `"shared"`. Each entry adds `role`, `visibility` and, for others' pages, `owner: {name}` (a display name or an organization's name, never an account id).
- **Comment labels** (R-0016 C10) carry over: "Claude, for Sam"; a person's comment shows their display name ("You" for your own). The labels come from the credential and the display name, never from input. **[read: `toCommentView`]**
- **Acting on comments.** The server instructions already say an agent acts only on threads its own person named. On a shared page several people's agents read the same threads, so the words gain "the person in your chat, not the page's other people". **[read: `COMMENT_ASK_WORDS`; inferred]**

## 12. Cost

- **Free plan limits** **[read: R-0001]**: D1 5M rows read and 100k rows written a day; Workers 100k requests a day, 10 ms CPU per invocation; R2 10 GB, 10M Class B reads a month.
- **A public page view:** the same query and rows as today. **+0.**
- **A restricted page opened in the app:** the session (1 row); the page with its organization, the caller's membership and grants (a handful of rows; grants capped at 50); one R2 read for the html and one per inlined picture. A few hundred opens a day is well under 0.1% of the reads. **[inferred]**
- **Limits per organization** multiply what one person may store: 3 organizations of 100 MB plus their own 100 MB is 400 MB per account at most, against 10 GB of R2. Sign-up is open to anyone (decision of 2026-12-13), so the number that matters is accounts, not organizations; the founder can lower an organization's `limit_bytes` as an account's. **[inferred]**
- **Writes:** a move, a grant, an invite, an acceptance: a few rows each.
- **Nothing new to buy:** no email, no domain, no product. **$0** of the $15. No Browser Run call is added; restricted pages make fewer.

## 13. Build tasks, in order

Each is one worker and one review. "Needs" names what must be merged first. Every task: capabilities in the core, then the adapters (review S10: a capability serves MCP, `/v1` and the app alike, so each task lists the capabilities it changes, not only the routes).

**B1. Private pages for your own Personal space** (`risk: boundary`: what the viewer serves).
- **Build:** migration `0021` (`artifacts.visibility`, `accounts.new_pages`). The condition in the store's viewer reads (§3.1, about five edits) and in **both** screenshot queries (S3). `publishArtifact`: default from `accounts.new_pages`, `visibility: "restricted"` accepted, `"public"` refused; the answer of §7.3 on MCP and `/v1`; `getArtifact` adds `visibility` and `appUrl`. `setMyPageVisibility` and `setMyNewPages` (session, form token). The page view and frame address serve a restricted page to its owner: `previewMyPage`, `listMyComments`, `/_frame/` unchanged in rule (still `mayActOn`), with the loader moved to `readMyPage` (`GET /_api/pages/<id>`). The hop at `/pages/<uuid>` (S1) and resume after sign-in (S12). The card's **Private** / **Public** badge and the switch with its warnings (S4, S5); **Open** and **Open page** go to the app view for a restricted page (S4). Account → New pages. Links out by the app's Open button. Tool and instruction words (§7.3). Smoke: an `e2e` page published restricted answers unknown at `/a/`, `preview.jpg` and `/s/` byte for byte, and its `viewUrl` is an app address. README.
- **Acceptance:** with your default restricted, a page your agent publishes opens from the returned address in the app (also when the address is clicked in another site) and nowhere on `speck.page`. Made public, it serves at its link with the same bytes as a page that was never restricted. Every existing viewer test passes unchanged. A restricted page gets no Browser Run call, and other pages still get screenshots.
- **Needs:** T-0119 (merged). **Founder steps:** have an agent publish a page; open its address on your phone; open it in a private window (sign-in); make it public; open the link.

**B2. Pictures inline for restricted pages** (`risk: boundary`: what the frame and chat view serve).
- **Build:** §9 in the frame address and `previewArtifact`, the budget as a constant, the fallback. Tests: a restricted page with pictures in `src`, in CSS and built by script; over the budget; a public page unchanged byte for byte.
- **Acceptance:** in the app and the chat view a restricted page's pictures draw with no request to `speck.page/i/` (the two exact forms, within budget); the others still draw from `/i/`.
- **Needs:** B1. **Founder steps:** a restricted page with a picture, in the app and in Claude.

**B3. Organizations, owner alone: spaces and moving** (`risk: boundary`: who acts on a page).
- **Build:** `orgs` and `org_members` (owner rows only in practice); create, rename, delete (§6.6), the New pages setting. `roleOf` (rules 1 to 5) in place of `mayActOn` / `mayReach` in every capability that names a page, both adapters and the app's. `guardSql` overrides from `orgs`; `writeGuard` / `commentGuard` count against the page's owner. Folders keyed by the space (the existing `owner` column; `listMyFolders` etc. take an optional `space` checked against membership). `listMyPages` by space. `movePagesToSpace` (§6.4). The rail, the space button on a phone, drag onto a space, Move to… with spaces, the move dialog (§8). `whoami` organizations; `list_artifacts` `scope: "org:<id>"`; `organization` on publish (§6.1, §7.2). The account join carries `org_members` (§5.1). Smoke: organization routes refuse no session, a stranger's `Origin` and a key.
- **Acceptance:** you make "Acme", drag a page into it, file it in Acme's folder, and it keeps its link and visibility. Your agent publishes into Acme with `organization`. Acme's pages count against Acme's limits. Deleting Acme is refused while it holds a page and works after Move-all. Another account (test) sees nothing of Acme and gets the unknown answer for its pages. Every existing test of Personal pages passes unchanged.
- **Needs:** B1. **Founder steps:** make an organization, move pages in and out, set its New pages.

**B4. Members by invite link** (`risk: boundary`: secrets and access).
- **Build:** `invites` (kind org). The form post that shows the link once; `/invite/<secret>` with the signed-out page, the hop and resume (S1, S12), Accept and No thanks, and the display-name prompt; acceptance as one conditional batch (S9) with "the maker may still invite" (S7). Remove, leave, make owner, make member, with S7's revocation. `roleOf` rule 6 (members edit). Labels without account ids (S6). The view and comments for members (needs T-0121 for writing).
- **Acceptance:** a second account accepts, sees Acme's space, opens a restricted page there, comments on it labelled with their name, and their agent revises it. A used, expired, revoked or unknown link, or one made by a removed owner, shows the one page. A removed member gets the unknown answer at once. Two accepts at once make one member. The secret is stored only as its hash.
- **Needs:** B3; T-0121 merged. **Founder steps:** invite your second sign-in, accept, comment, remove it.

**B5. Share a page with a person** (`risk: boundary`).
- **Build:** `page_grants` (account), page invites (kind page, view or edit), `roleOf` rule 7 for accounts, the Sharing dialog's people list (manage only, S13), revoke and remove, **Shared with me** (`/pages/shared`, `listMyPages` `scope: "shared"`, `list_artifacts` `scope: "shared"`), grants cap (S9), viewer limits per §5.4.
- **Acceptance:** an invited account with view sees and comments on a Personal restricted page but cannot revise, resolve or read old versions, by the app and by its agent. With edit, it revises. Removing the grant ends it at once. Every refusal is the unknown answer.
- **Needs:** B4 (invites). **Founder steps:** share one Personal page with view, one with edit, with your second sign-in.

**B6. Organization guests and the last words** (`risk: standard`).
- **Build:** page invites for an organization's pages by its owners (guests); the organization screen's member list and invites (§8.6) if not done in B4; the comment-acting words (§11); README sections on spaces and sharing.
- **Needs:** B5.

**B7. Share a Personal page with a whole organization** (`risk: boundary`; build when you ask for it).
- **Build:** `page_grants` grantee_kind `org`; only to an organization the granter is in (S8); removed when the granter leaves it (§6.5); "Everyone in Acme: Can view / Can edit" in the Sharing dialog.
- **Why last:** under V3 b, a page for the team usually goes in the team's space. This is for "the team may view my page, but it stays mine", which your first message asked for. **[inferred]**
- **Needs:** B5.

**In parallel:** B2 and B3 can be built side by side after B1 (B2 touches the frame and preview only; B3 the rule and the screens). B4, then B5, then B6 and B7 go in order (shared tables and `roleOf`). B1 alone gives you private pages and the setting; B3 alone gives you organization spaces; B4 lets someone else in.

**Left out, and why:**
- Public edit: you said not yet.
- A "comment" role: V2 a.
- An admin role: owner and member are enough (§5.2).
- Organization keys: no person answers for one (§5.2).
- A default space setting: §6.1.
- Folders crossing spaces: §6.4.
- Filing a shared page in your own folders: a grant is not a place in a space.
- State (`/s/`) on restricted pages: no capability address for it yet.
- "Change the link"; email (decided: links); a people directory (it reveals who has an account).
- An operator tool for an organization with no active owner: §6.5.
- A hint in the unknown-link answer: §3.3.

## 14. Decision for you

- **O1, what an organization's members may do with its pages.**
  - (a) **Edit**: publish into it, revise, comment and resolve, file in its folders. Owners alone archive, put back, change visibility, share outside, and move pages out. Small, and what leaves the organization (a public link, a guest, a page moved out) stays an owner's act, as Notion's members get pages "as set by owners".
  - (b) **Manage**: members also archive, put back, change visibility, share and move out; owners only run the organization (members, settings, delete). Fewer requests to an owner in a busy team, but any member can make a company page public or take it away into their Personal space.

  **Recommended (a).** (b) is one line of `roleOf` (rule 6 gives "manage") and the dialogs, if you find (a) too tight.

  Reply: **"O1 a"** or **"O1 b"**.

## 15. The review's notes, and where each went

| Note | Where |
| --- | --- |
| S1 hop for a cross-site click | §3.1, §10; B1, B4 |
| S2 a4 wording | §3.2 |
| S3 both screenshot queries | §3.1; B1 |
| S4 Open and the state warning | §3.1, §8.4; B1 |
| S5 previews already posted | "Three facts"; §8.4; B1 |
| S6 no account ids to collaborators | §5.4; B4 |
| S7 a removed owner's old invites | §6.5, §10; B4 |
| S8 granting to an organization one is not in | §6.5, §10, B7 |
| S9 one conditional accept; a cap on grants | §10; B4, B5 |
| S10 split by capability; T-0119's routes | §5.4 (rows for `readMyPage`, `previewMyPage`, `/_frame/`, `listMyComments`, T-0121's two); §13 |
| S11 order; R-0019 B3 | B4 needs T-0121 (R-0019 B3), in review; B1 needs only T-0119 |
| S12 reuse `resumeTarget` | §3.1, §10; B1 |
| S13 who sees the access list | §8.4: manage only |
| S14 hint in the unknown answer | §3.3: left out, with the reason |
| The view's loader reads one's own list | §3.1 `readMyPage`; B1 |
| F1 (V3) | Superseded by V3 b: an organization owns its pages, so a departing member takes nothing (§6.5) |
| F2 (V6) | §9.2: c narrows it; the remaining exposure is stated |
| F3 founder key | "Three facts" 1 |
| F4 edit on a public page | "Three facts" 2; §8.4 |

## 16. Sources

Read on **2026-12-16**. Web pages were read through a fetch tool that returns a summary with quotations, and were treated as data.
- **Notion Help**, "Navigate with the sidebar", notion.com/help/navigate-with-the-sidebar: Private, Shared, Teamspaces; "others will lose access".
- **Notion Help**, "Intro to teamspaces", notion.com/help/intro-to-teamspaces: owner and member, Move to, Leave teamspace, archive only.
- **Notion Help**, "Sharing & permissions", notion.com/help/sharing-and-permissions (revision 1).
- **Excalidraw+**, "Collaborative Workspace", plus.excalidraw.com/excalidraw-for-teams: collections, invite by link, read-only links, role-based access control.
- **Excalidraw+ changelog**, plus.excalidraw.com/changelog: private scenes (2026-03-31, 2026-09-30), personal and workspace-wide collections (2026-04-30), the move/duplicate modal (2026-07-31).
- **Google Drive Help** and **GitHub Docs** as in revision 1.
- **Ours at `fd3a7e4`:** `packages/core/src/capabilities.ts` (`mayActOn`, `mayReach`, `writeGuard`, `commentGuard`, `publishArtifact`, `ACCOUNT_LIMITS`, `personOf`, folders, `MAX_HTML_BYTES`, `MAX_IMAGE_BYTES`); `workers/api/src/store.ts` (`guardSql`, `suspended`, `SHOWN`, `create`, the viewer reads, the screenshot queries); `workers/api/src/app.ts` (`resumeTarget`, `hopPage`); `workers/api/src/mcp.ts` (the publish description); `workers/view/src/header-constants.ts`; `workers/api/migrations/0009`, `0020`; `workers/api/DESIGN.md`; R-0001.
- **Tasks:** T-0118 and T-0119 `result.md`; T-0121 `result.md` on `t-0121-main` (`8d28577`); the T-0120 review.

## 17. What I could not read or verify

- **Excalidraw+'s roles and who may move a scene** between personal and workspace collections: no page I found says. I took only its one move picker and the private-beside-team layout.
- **Notion's rule for what happens to a page's own sharing when moved into a teamspace**: not stated on the pages read.
- **Workers CPU for inlining:** measured in Node 22 on this machine, not in workerd or on Cloudflare. B2 should measure a 2 MB open in `wrangler dev` and lower the budget if it is near 10 ms.
- **Chat apps' limits on the size of a chat view's html** (the inlined pictures make it larger): unknown; B2 uses the same budget there and should try one in Claude.
- **Firefox and Safari**, **HTTPS on the real hosts**, **real chat-app unfurlers**: as in revision 1 and T-0119.
- **The rows `roleOf`'s joins read** on real D1: estimated, not measured.
- **The account join's batch** (T-0094) was not read line by line for what it must carry (§5.1); B3 must check it.
- **T-0121** is in review, not on `main`; its capability names are from its branch.
