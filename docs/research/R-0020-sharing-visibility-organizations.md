---
id: R-0020
task: T-0120
title: Sharing a page, who may see it, and organizations
author: architect
date: 2026-12-16
revision: 1
status: design proposal (informs founder decisions; is not a decision, except where it records one the founder made)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0020 Sharing a page, who may see it, and organizations

On 2026-12-16 you asked for three things, in your words:

- "we should add the ability to invite other people to contribute to a site so they can comment and things like that with their agents";
- "a visibility policy for pages so you can have a page that's only visible to you when you're authenticated for people you've shared explicitly shared the page with and then you can have public where anybody can see it. I don't think I want public edit yet";
- "users are part of an organization and can belong to many organizations and you can set up organizations. … when you grant share access you can specify that you want anyone in the organization to be able to view or edit the page."

The same day you decided how people are invited: **"Invite should come via an invite link that they share however they like."** That is recorded here as **decided** (§6). No email is sent, and none is designed.

Today every page has one owner account. Anyone holding the link may view it at `speck.page`. Only the owner (by key, OAuth connection or session) may change it or comment.

**The answer in short.**

- **The model.** A page keeps one owner, a person. It gains a **visibility**: *public* (today's behaviour) or *restricted* (only people with access). It gains **grants**: to a person or to an organization, each **view** or **edit**. "Private" is restricted with no grants; "shared" is restricted with grants. An **organization** has members, each **owner** or **member**. Nothing more is needed now. **[inferred]**
- **Serving a restricted page: only where we already know who you are.** That is the app (your session, in R-0019's sandboxed frame address) and your agent's chat view (your key or connection). **`speck.page` keeps serving public pages only.** A restricted page's public link gives the unknown-link answer, byte for byte. No cookie, token or new origin is added to the viewer. **[tried: §4, scenarios a1 to a6]**
- **Why not a signed address or a viewer session.** A signed address on `speck.page` is a bearer link: copied from the address bar it opens the page for anyone until it expires **[tried: b3]**. A session cookie on `speck.page` puts a session on the origin that runs every stranger's page, and breaks a rule held since R-0003 ("never set a cookie on `speck.page`") **[read]**. Both are compared in §3.
- **The authorization rule** is one function in the core, `roleOf`, which every capability that names a page calls (AP-009). It is in §5, with every capability's answer for an owner, an editor, a viewer, an organization member and a stranger.
- **Public pages: unchanged byte for byte.** Every page today becomes "public, owned by its account" with no data change: the new column is NULL, and NULL means public. **Take-down: unchanged**, and an archived page serves nothing to anyone but its owner. **No grant or invite ever holds or shows a publish key.**
- **Cost: $0.** A few more D1 rows read per page opened in the app; nothing per public view. **[inferred, §9]**

**Decisions for you** (options and reasons in §11):

| | Decision | Options | Recommended |
| --- | --- | --- | --- |
| **V1** | How a restricted page is served | (a) in the app and the chat view only; (b) a signed short-lived address on `speck.page`; (c) a session on `speck.page`; (d) secret links only | **(a)** |
| **V2** | What "view" allows | (a) see and comment; (b) see only (commenting needs edit); (c) three roles: view, comment, edit | **(a)** |
| **V3** | Who may own a page | (a) a person only, organizations get access by grants; (b) also an organization, now | **(a)** |
| **V4** | How many people one invite link admits | (a) one; (b) a number the inviter picks, up to 25 | **(a)** |
| **V5** | Visibility of a new page | (a) public, as today, unless the agent asks for restricted; (b) restricted unless made public | **(a)** |
| **V6** | Pictures of a restricted page | (a) served by their unguessable address while the page is live, as today; (b) not shown at all while restricted | **(a)** |

The reply you can type: **"V1 a. V2 a. V3 a. V4 a. V5 a. V6 a."**

Code is cited at commit `61531ae` (`origin/main` plus this task's contract). Outside facts are marked **[read: source]** and were read on 2026-12-16 (§13). Things I ran are marked **[tried]**; the prototype is `work/tasks/T-0120-sharing-design/prototype/proto.mjs`, run with `node proto.mjs` in that folder, and its output is `run-output.txt` there. Conclusions are marked **[inferred]**. What I could not verify is in §14.

## 1. What exists

- **Who may act** is two functions in `packages/core/src/capabilities.ts` **[read]**:
  - `mayActOn` (line 182): a person's key, OAuth connection or session acts on pages its account owns; a house key on pages with no owner; `e2e` only on its own.
  - `mayReach` (line 192): `mayActOn`, plus the `founder` key on any page not made by `e2e`, for reading and take-down only.
  - Every refusal is the unknown-page answer, `not_found` "no such artifact".
- **The principal** (`packages/core/src/auth.ts`) has `label`, `via`, `account`, `house` and `name`. A key, an OAuth grant and a session of one account all give `user:<account id>`; `personOf` builds the session's principal. **[read]**
- **"Live"** means the page has a link that is not revoked; take-down revokes the links (R-0005 §6). Suspension hides every page of the account in the viewer's queries (`suspended(...)` in `workers/api/src/store.ts`). **[read]**
- **The viewer** serves `/a/<linkId>` when the link is live and the owner is not suspended (`readLinked`, `readLinkedPage`), `/a/<linkId>/preview.jpg` on the same rule, `/i/<imageId>` while the image's page has a live link, and `/s/<linkId>` on the link alone. "Holding the link id is the whole authorization." It never sets a cookie. **[read: `workers/view/README.md`]**
- **Screenshots** load the public address with no credential (`takeScreenshot`, line 3032). The card picture `GET /_api/pages/<id>/picture` is owner-only (`readPagePicture`, `mayActOn`). **[read]**
- **The chat view** gets the html through `previewArtifact` (`mayReach`, live, not suspended) and draws it in a sandboxed `srcdoc` frame; its pictures load from `speck.page/i/`. **[read]**
- **R-0019's frame address** `GET /_frame/pages/<artifactId>?v=` (sandbox in its own header, only for a frame of the app, a session, a live page) is designed and reviewed (T-0114, pass-with-notes) but **not built**: no `_frame` route is in `workers/api/src` at `61531ae`. **[read]**
- **Folders** are per account, app-only; `page_folders` has `artifact_id` as its primary key, so a page sits in one folder for everyone (`0020_folders.sql`). **[read]**
- **Sign-in** keeps only a keyed hash of a verified email (R-0012 A2), never the address, and a join by address is always asked first (T-0094). There is no "return to" after sign-in: the callback redirects to a fixed place. **[read: README, "The app"]**

## 2. How others model this (only what informs a choice)

- **Google Drive** **[read: support.google.com/drive/answer/2494822]**: roles Viewer, Commenter and Editor. General access is "Restricted" ("Only people who have been given access can open the file") or "Anyone with the link" ("viewing is the only action allowed"). Editors "can share and change permissions by default", which the owner can switch off.
- **Notion** **[read: notion.com/help/sharing-and-permissions]**: Full access, Can edit ("not share the page with others"), Can comment, Can view ("won't be able to comment, edit, or share"). Guests are "people who aren't part of your Notion workspace" and need their own account. Publishing to the web is separate, and "Visitors must be logged in to comment or edit."
- **GitHub organizations** **[read: docs.github.com, "Roles in an organization"]**: owners have "complete administrative access"; the member is "the default, non-administrative role". Other roles (moderators, billing managers) exist for scale.

**What this informs.** All three split "who can see" (a general setting) from "who has a role" (a list of grants), as this design does. All three keep public access read-only, which matches "I don't think I want public edit yet". Notion's "Can edit" without sharing is the default I take for "edit": sharing stays with the owner. GitHub's two basic roles are enough for one founder's organizations. A separate "comment" role is in all of them, which is why V2 offers it. **[inferred]**

## 3. Serving a restricted page: the options

The question is how a person who has access, and only such a person, sees a page that is not public, given that `speck.page` serves untrusted pages with no cookie and no storage of its own, on purpose.

Common to every option **[inferred unless marked]**:
- **A hostile page** here means one written by someone with edit access (or their agent). It already holds the content, so "leaking the page" by itself gains it nothing. What matters is whether it can reach *other* pages, a session, or a key.
- **WebRTC**: in Chromium a page can send packets out by STUN despite `webrtc 'block'` (T-0114 verification, tried there). This holds in every option and on public pages today; it is not new here.
- **Search engines**: `robots.txt` disallows everything but `/a/` and `/i/` for preview bots, and every viewer answer is `noindex` **[read]**. A restricted page has no `/a/` answer at all in (a).

### 3.1 (a) Only in the app and the chat view (recommended)

**What it is.** A restricted page is shown at `https://app.speck.page/pages/<artifactId>`, the page view of R-0019 (B2), inside its sandboxed frame address, to a session whose `roleOf` is view or more. In a chat app it is shown by `show_page` / `preview_page` to a key or connection with access. At `speck.page`, `/a/<linkId>`, its `preview.jpg` and `/s/<linkId>` give the unknown-link answer.

**What changes** **[inferred]**:
- The viewer's Worker: **nothing**. Its reads in `workers/api/src/store.ts` (`readLinked`, `readLinkedPage`, `readLinkedScreenshot`, `isLinkLive`, `readLinkedSlots`, `changeSlotAsGuest`) gain `AND a.visibility IS NULL` (NULL is public). For a public page that condition is true, so the same row and the same bytes come back.
- The app: the frame address answers for `roleOf ≥ view` instead of "your own page"; the shell already has R-0019's `frame-src`.
- The address to share for a restricted page is the app address. Copied from the address bar, it opens only for people with access. **[tried: a6]**

**What leaks and what does not.**

| Channel | Result |
| --- | --- |
| A hostile page in the frame | As R-0019 §4.3 and its review: opaque origin, no cookie, no storage, `connect-src 'none'`, cannot move the top page or its frame elsewhere. **[tried there; here a1: origin `null`, `document.cookie` throws]** |
| The page's own address | `href` is `app.speck.page/_frame/pages/<artifactId>`: an id, not a secret. **[tried: a1]** |
| A leaked or forwarded app address | Nothing without access: a signed-in person with no grant gets `404 Not found`, the same bytes as an unknown id; with no session, `303 /`. **[tried: a6]** |
| A link preview (a chat app unfurling the app address) | It has no session, so it gets `303 /` and the app's home page: no title, no picture of the page. **[tried: a6, a bot request with no cookie]** |
| Referrer | The frame request and the page's own requests carry none (`no-referrer`). **[tried: a1, `referer=-` on the frame and on `/i/`]** |
| Screenshot (Browser Run has no session) | The public address answers unknown, so no screenshot is taken while restricted. The job must skip restricted pages so it does not spend a call (B1). A screenshot taken while the page was public stays, shown only in the app to people with access. **[inferred]** |
| `og:image`, `/a/<linkId>/preview.jpg` | Not served: unknown-link answer. **[inferred from the same queries]** |
| Pictures `/i/` | Loaded from the frame with no cookie, `Sec-Fetch-Site: cross-site`. **[tried: a1, a1b: the picture drew]** Under V6 a they keep being served by their unguessable address while the page is live, whatever its visibility. Someone who once had access and kept an address can still load that one picture until a take-down. |
| State `/s/` | Not available in the frame (`connect-src 'none'`, as in the chat view), and `/s/<linkId>` answers unknown for a restricted page, so a former viewer who kept the link id cannot read or write it. A restricted page that uses state shows "no state". **[inferred]** |
| A cached copy | Every answer is `no-store`. **[read]** |
| Telling a restricted page from an unknown or archived one | Same answers everywhere for someone without access: `/a/` unknown-link bytes; the app `404 Not found` page; tools `not_found` "no such artifact". **[tried: a6 for the app; inferred for the rest]** |
| Links out of the page | In the frame they are refused by the shell's `frame-src` and nothing reaches the other site. **[tried: a2]** §3.1.1 gives the fix. |

**Cost:** one session read and one access read per open, plus the R2 read (§9).

#### 3.1.1 Links out of a page in the frame

A person reading a shared page expects its links to work. In the frame they do not (a2), and R-0019 §6.6 already plans for the frame script to cancel such clicks. What to do instead **[tried]**:
- The frame script turns a click on a link that leaves the page into one message, `{speckLink: href}`.
- **Opening it at once is not safe.** When the app called `window.open` straight from the message, a new tab opened; a page that posted `{speckLink}` with no click at all, 6 seconds after the last click, **also** got a tab opened in headless Chromium with its popup blocker on. **[tried: a3, a4]** So a hostile page could open sites unprompted.
- **Recommended: the app shows the address as text with its own Open button** ("This page links to https://… — Open"). The person's click in the app opens it with `noopener,noreferrer`; the other site sees no referrer. **[tried: a5]**

### 3.2 (b) A signed, short-lived address on `speck.page`

**What it is.** The app mints, for a signed-in person with access, `https://speck.page/a/<linkId>?t=<HMAC(page, version, person, expiry)>` valid for a few minutes. The viewer asks the API (by RPC) whether the token is good and serves the page as a public one.

**What changes:** a secret for the HMAC on the API, a new RPC, the viewer reading a query parameter, and the API's `/i/` and `/s/` rules (the page's own subresources carry no token). **[inferred]**

**What leaks.**

| Channel | Result |
| --- | --- |
| The page itself | Reads its own address, token included. **[tried: b1]** |
| The address bar, copied and pasted (the natural way to share) | **Opens the page for anyone** while the token is valid. **[tried: b3]** This is the opposite of "only people I shared with", and it then stops working, which is confusing. |
| A link to it on another site | Opens the page. **[tried: b4]** |
| Link previews | A chat app that unfurls the copied address inside the token's life gets the page's title and description (share metadata is required on every page). **[inferred]** |
| Referrer when following a link out | None (`no-referrer`). **[tried: b2]** |
| Browser history, extensions, screen shares | Hold the token; harmless after expiry. **[inferred]** |
| Screenshot | Possible with a token minted for the job. **[inferred]** |
| `/i/`, `/s/` | `/i/` as in (a). `/s/` needs the token too, which a page's script does not send today; state breaks unless pages change. **[inferred]** |
| Telling restricted from unknown | Possible to keep the same without a token. **[inferred]** |

**Verdict:** works, but its natural failure (sharing the address bar) gives the page away. Not recommended.

### 3.3 (c) A session on the viewer's origin

**What it is.** A cookie on `speck.page` (`__Host-`, `HttpOnly`), set by a sign-in hand-off from the app (a one-time code redeemed by the viewer through the API). The viewer serves a restricted page to that cookie.

**What changes:** the viewer sets a cookie, which `workers/view/README.md` forbids ("Never set a cookie on any `workers.dev` or `speck.page` host", R-0003 decision 7), a hand-off route, the smoke's "no `Set-Cookie`" rule, and a session read on every view. **[read; inferred]**

**What leaks** (tried with both `SameSite` values):

| Channel | `Lax` | `Strict` |
| --- | --- | --- |
| A link to the page clicked in a chat or mail | Shown **[tried: c2]** | **Not shown**: "Not found" on the first click from anywhere else **[tried: c2]**, so sharing by link barely works |
| A hostile public page fetching the private page (even with `connect-src` opened to the whole origin) | No cookie is sent from the sandboxed page's opaque origin **[tried: c3]** | Same **[tried: c3]** |
| A hostile public page navigating itself to your private page | Your page is shown, with your cookie **[tried: c4]**. Harmless by itself (the hostile page is gone), but every stranger's page now runs one click from your session | Not shown **[tried: c4]** |
| Another site opening your page in a window | `Cross-Origin-Opener-Policy` severs it: the opener sees the window closed and reads nothing **[tried: c5]** | Not shown |
| If the sandbox were ever lost on any answer of the viewer | Every stranger's page would run on the origin that holds the session: same-origin requests would carry it **[inferred]** | Same **[inferred]** |
| Link previews, screenshots | No session: nothing shown, no screenshot **[inferred]** | Same |
| `/i/`, `/s/` | Subresources from the opaque origin carry no cookie **[tried: c3]**, so they need capability addresses as in (a) | Same |

**Verdict:** the defence rests on the sandbox of every page on the origin, the very thing the separate viewer origin exists not to rely on. Not recommended. A separate origin for restricted pages with its own cookie (`private.speck.page`) is the same idea one step removed, and needs `infra/` work. **[inferred]**

### 3.4 (d) Secret links only

**What it is.** "Private" means a page whose link is not listed anywhere; whoever has the link sees it. This is what exists today. **[read]**

**Why it does not meet the ask:** a forwarded link gives the page to anyone; access cannot be taken from one person without changing the link for everyone; there is no "when you're authenticated". It stays what *public* means. **[inferred]**

### 3.5 At a glance

| | Viewer changes | Copied address bar | A link-preview bot | Hostile page reaches a session | State | New secret or cookie |
| --- | --- | --- | --- | --- | --- | --- |
| **(a) app and chat view** | **none (one SQL condition in the API's store)** | **only people with access** | **app home page** | **no [tried]** | no | **no** |
| (b) signed address | token check, RPC | anyone, minutes **[tried]** | title, inside the token's life | no | breaks | HMAC secret |
| (c) viewer session | sets a cookie, hand-off | only you (Lax) | nothing | one lost sandbox away | needs capabilities | a second session |
| (d) secret link | none | anyone, forever | title and picture | no | yes | no |

No option needs a new origin, a paid product or a session on the viewer's origin to serve a restricted page safely: (a) does it with what exists. **[inferred]**

## 4. What was tried

`work/tasks/T-0120-sharing-design/prototype/proto.mjs`, run with `node proto.mjs` in that folder. One Node server stands for three sites told apart by `Host`; Chromium maps `*.localhost` to 127.0.0.1 (a secure context, so `__Host-` cookies and `Sec-Fetch-*` behave as on HTTPS): `app.localhost` (the app, with `__Host-session` exactly as `app.ts` sets it), `speck.localhost` (the viewer, with its exact `CSP` and header set) and `evil.localhost` (any other site). Every request is logged with its cookie, `Sec-Fetch-Dest`, `Sec-Fetch-Site` and `Referer`. Chromium 156.0.8078.4 (the repository's Playwright), headless, **with Playwright's default `--disable-popup-blocking` removed**, so popups behave as in a person's browser. Output: `run-output.txt` (two runs gave the same text).

| Scenario | What it does | Result |
| --- | --- | --- |
| a1 | Alice (session, has a grant) opens `/pages/<id>`-like address; the page in R-0019's frame reports what it sees | origin `null`, cookie throws, no referrer; the frame request carries the session (`dest=iframe site=same-origin`); the picture request to the viewer carries no cookie |
| a1b | Did the `/i/` picture draw in the frame? | yes |
| a2 | A click on a link out, frame left alone | nothing reached the other site |
| a3 | Link out posted to the app, app opens at once | a tab opened, no referrer |
| a4 | Frame posts a link with **no click**, 6 s after any click; app opens at once | **a tab opened anyway** |
| a5 | App shows the address and its own Open button; the person clicks it | a tab opened, no referrer |
| a6 | Bob (session, no grant) on the page, and on an unknown id; a request with no cookie | both `404 Not found`, same bytes; no cookie: `303 /` |
| b1 to b4 | Signed address on the viewer | the page reads its token; a link out sends no referrer; the copied address opens for another person; a link from another site opens it |
| c1 to c5 | A viewer cookie, `Lax` then `Strict` | see §3.3 |

The prototype's "app" decides access from the cookie's value; it stands for the real checks, which are §5's. Not tried: Firefox and Safari; a headed browser's popup blocker for a4; a real chat app's unfurler.

## 5. The model and the rule

### 5.1 The data (one add-only migration per build task)

```sql
-- B1
ALTER TABLE artifacts ADD COLUMN visibility TEXT;   -- NULL: public (every page today); 'restricted'
-- B2
CREATE TABLE page_grants (
  artifact_id TEXT NOT NULL,
  grantee_kind TEXT NOT NULL,     -- 'account' | 'org'
  grantee_id TEXT NOT NULL,       -- an account id or an organization id
  role TEXT NOT NULL,             -- 'view' | 'edit'
  granted_by TEXT NOT NULL,       -- the label that granted it: always the owner's user:<id>
  created_at TEXT NOT NULL,
  PRIMARY KEY (artifact_id, grantee_kind, grantee_id)
);
CREATE INDEX page_grants_grantee ON page_grants (grantee_kind, grantee_id);
CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,   -- SHA-256 of the secret in the link; never the secret
  kind TEXT NOT NULL,                 -- 'page' | 'org'
  target_id TEXT NOT NULL,            -- the artifact id or the organization id
  role TEXT NOT NULL,                 -- 'view' | 'edit' for a page; 'member' for an organization
  created_by TEXT NOT NULL,           -- the inviter's account id
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_by TEXT, used_at TEXT,         -- the account that accepted, once
  revoked_at TEXT
);
-- B4
CREATE TABLE orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE org_members (org_id TEXT NOT NULL, account_id TEXT NOT NULL, role TEXT NOT NULL /* 'owner' | 'member' */,
                          added_at TEXT NOT NULL, PRIMARY KEY (org_id, account_id));
CREATE INDEX org_members_account ON org_members (account_id);
```

- **"Private", "shared", "public"** are what the app says. Stored, there are two states: `visibility` restricted or not, and the grants. Private is restricted with no grant. **[inferred]**
- **Existing pages:** `visibility` NULL is public, so nothing is migrated and nothing a person or agent sees changes. **[inferred]**
- **Changing visibility** keeps the link. Restricted then public again makes the old link work again; it was public before. "Change the link" is left out. **[inferred]**

### 5.2 Organizations

- **Anyone signed in may create one** (at most 10 created per account) and is its first owner. **[inferred]**
- **Roles: owner and member.** No more is needed for one founder's use (GitHub has more only for scale). **[read; inferred]**
- **Owners** rename it, invite (by link, §6), remove members, make a member an owner or an owner a member, and delete it. **Members** see the member list (display names) and the pages shared with the organization, and may leave.
- **The last owner** cannot leave or step down: they delete the organization or make someone else owner first.
- **At most 200 members** per organization, 50 organizations per account. **[inferred: room for a team; numbers in one constant, as `ACCOUNT_LIMITS`]**
- **Removing or leaving** ends every access that came through the organization at the next request (grants are evaluated per request; nothing is copied). The person's own pages, comments and keys are untouched.
- **Deleting an organization** deletes its members and every grant to it, in one batch. No page is deleted or archived.
- **Pages are owned by a person (V3 a).** A company's pages are a member's pages shared with the organization. If that person leaves, their pages leave with them, and the organization keeps access only as long as the owner keeps the grant. That is the cost of V3 a; V3 b is a later task when a real company needs it (§11).
- **An organization holds no keys.** Every key and connection is a person's, acting as that person within their grants. An organization key would be a credential no person answers for. **[inferred]**

### 5.3 The rule: `roleOf`

One function in `capabilities.ts`, called by every capability that names a page. `mayActOn` and `mayReach` stay as they are and become parts of it.

```text
roleOf(principal, page) -> "owner" | "edit" | "view" | none
  page = { createdBy, owner, shown, grants }   -- shown: a live link and an owner not suspended (as previewOf computes it)

  1. if mayActOn(principal, page.createdBy, page.owner)          -> "owner"
  2. if principal.account is undefined                           -> none   (house keys, founder, e2e get nothing more)
  3. if page.owner is null or page.createdBy == "e2e"            -> none   (house and e2e pages cannot be shared)
  4. if not page.shown                                           -> none   (archived, or its owner suspended: nothing to anyone but the owner)
  5. roles = [g.role for g in page.grants
              if (g.kind == "account" and g.id == principal.account)
              or (g.kind == "org" and principal.account is a member of g.id)]
  6. "edit" if "edit" in roles, else "view" if roles, else none
```

- **Visibility does not appear in `roleOf`.** Public means "the viewer serves the link"; it gives no key, session or connection any role. A stranger's agent cannot read a public page through the API, exactly as today. **[read: `mayReach`]**
- **`mayReach`** (the founder's reach) stays beside it, unchanged: read and take-down on any page not made by `e2e`.
- **One read.** The store's `stateOf` (and `previewOf`) gain the caller's best grant in the same query: a join on `page_grants` by `artifact_id`, and on `org_members` by the caller's account. **[inferred]**
- **Every refusal stays the one unknown-page answer** ("no such artifact", or "no such artifact, or it is not live…" for comment writes). A viewer asking for what needs edit also gets it, so a role is never revealed to someone probing. **[inferred]**

### 5.4 What each role may do

`O` owner, `E` editor, `V` viewer, `M` an organization member (as the grant to that organization says: E or V; with no grant to the organization, a stranger), `S` a stranger signed in or with a key, `L` someone with only the public link. "—" is the unknown answer.

| Capability (tool / route) | O | E | V | S | L |
| --- | --- | --- | --- | --- | --- |
| `publishArtifact` | own new page | — | — | own new page | — |
| `getArtifact`, `get_artifact`, `/v1/artifacts/{id}`, `lookup` | yes | yes | title, version, live, `role`; no `versions` list | — | — |
| `listArtifacts` (`list_artifacts`) | own pages, as today | in `scope: "shared"` | in `scope: "shared"` | own only | — |
| `readArtifact` (`read_artifact`) | any version | any version | the shown version only | — | — |
| `showArtifact` (`show_page`), `previewArtifact` (`preview_page`, `/preview`) | yes | yes | yes | — | — |
| `reviseArtifact` (html, restore, title) | yes | yes | — | — | — |
| `takeDownArtifact`, `putBackArtifact` | yes | — | — | — | — |
| `setState` | yes | yes | — | — | — |
| `readState`, `wait_for_state` | yes | yes | yes | — | — |
| `listComments` | yes, also while archived | yes | yes | — | — |
| `addComment` (new thread, reply) | yes | yes | yes (V2 a) | — | — |
| `setCommentResolved` | yes | yes | — | — | — |
| `addImage`, `add_preview_image` | yes | yes | — | — | — |
| `whoami` | unchanged | | | | |
| `viewPage`, `viewPreview`, `viewState`, `writeState` (`/a/`, `preview.jpg`, `/s/`) | public pages only, for everyone, as today | | | | |
| `viewImage` (`/i/`) | while the page is live, any visibility (V6 a) | | | | |
| Account and founder capabilities | unchanged | | | | |
| `listMyPages` (Pages screen) | own pages | in "Shared with me" | in "Shared with me" | — | — |
| `readPagePicture` (the card's picture) | yes | yes | yes | — | — |
| `takeDownMyPage`, `putBackMyPage` | yes | — | — | — | — |
| Folders (`moveMyItems` and the rest) | own pages | — (shared pages are not filed, §7) | — | — | — |
| `setMyPageVisibility`, grants, page invites (new, §6) | yes, by session only | — | — | — | — |
| Keys, agents, profile, ways to sign in | own account only, unchanged | | | | |

- **"Edit" allows:** revise (new html, title, restore an old version), read every version and the version list, set and read state, add pictures, comment, resolve and reopen threads, and show the page in a chat. **Stays with the owner:** visibility, grants and invites, take-down and put-back, folders, and anything about the owner's account. Like Notion's "Can edit", an editor cannot share. **[read: Notion; inferred]**
- **"View" allows** (V2 a): see the shown version (in the app and the chat view, and by `read_artifact` of that version), read state, read comments, and write comments and replies. Not: resolve, old versions, the version list.
- **Limits.** A revise by an editor adds bytes to the **owner's** storage and page count (the page is theirs), and counts against the **editor's** 200 writes a day. Comments count against the writer, as today (`commentGuard`). Screenshots count against the page's owner, as today. **[inferred; B3 splits `writeGuard`'s single `owner`]**
- **Sharing is changed only by the owner's session**, never by a key or connection. A key can make a page restricted at birth (`publish_artifact` with `visibility: "restricted"`, V5 a), which only narrows. A prompt injected through a comment or a page cannot make an agent share or publish something. **[inferred]**
- **A suspended account** has no session, key or connection, so it acts on nothing; its pages answer unknown to everyone (rule 4). An editor's suspension does not touch the pages they edit.

## 6. Inviting: the invite link (decided)

**Decided by you on 2026-12-16:** "Invite should come via an invite link that they share however they like." The design of the link:

- **What it grants.** For a page: view or edit, chosen when made. For an organization: membership (as a member; owners are made in the organization's screen). Accepting adds a `page_grants` row for the accepting account, or an `org_members` row. It never joins accounts, never makes one, and never gives a key.
- **Who makes one.** A page's owner, for that page; an organization's owner, for it. **Only from the app, by a plain form post to a server-rendered page that shows the link once** with a Copy button, because the link is a secret (AGENTS.md: "A change that creates or shows a secret stays a plain form post"). No tool or `/v1` route makes one. **[read; inferred]**
- **The link.** `https://app.speck.page/invite/<secret>`, the secret 32 random bytes in hex (as a session token). **Stored hashed:** only its SHA-256 (`invites.fingerprint`), as keys and sessions are. It cannot be shown again; a lost link is revoked and made anew.
- **Single use (V4 a).** The first account to accept spends it. A team gets one link each. V4 b would allow up to 25 uses for an organization's link.
- **Expiry: 7 days.** At most 20 live invites per page and 50 per organization; at most 50 made per account per UTC day.
- **Revoking.** The owner sees live invites (made when, which role, expires when; never the secret) and revokes any. A grant made by an accepted invite is removed like any grant.
- **Opening it signed out** (or as a link preview): a fixed page, "Someone invited you to something on Speck. Sign in to see what it is." **No title, inviter or role** is shown, so a chat app's unfurl shows nothing of the page. `GET` changes nothing, so an unfurler cannot spend it. **[inferred]**
- **Sign in, then come back.** The invite page's **Sign in** is a form post that sets `__Host-return` (`Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600`) to exactly `/invite/<secret>` (checked against that one pattern) and goes to sign-in. After sign-in, including after the join question, the callback sends the person there once and clears the cookie. Any other value is ignored. **[inferred]**
- **Opening it signed in:** "Dana invited you to **view** the page **Plan for Q1**", or "…to join **Acme**". Buttons **Accept** and **No thanks**. If the person has no display name, the screen asks for one, prefilled with their sign-in name, because collaborators see it on comments (§7). **Accept is a form post with the form token.** It is never silent: nothing is granted until the person presses it, as the join question is never silent.
- **What a used, expired, revoked or unknown link shows:** one page, "This invite link can't be used. Ask the person who sent it for a new one." The same words for all four, so the link reveals nothing. **[inferred]**
- **A leaked or forwarded link** gives its one grant to whoever accepts first, with their own account. The inviter sees who accepted (display name and sign-in name) in the page's sharing list and can remove them. Before it is used, the inviter can revoke it. After use, it gives nothing. It never shows or carries a publish key. **[inferred]**
- **Accepting your own invite**, or one for a page you already have a better role on, spends nothing and says so. An invite to a page that was archived, or whose owner was suspended, cannot be accepted (same words as above).
- **The join rules are unchanged.** A new person signs in and gets their own account as anyone may (founder decision of 2026-12-13); a sign-in whose verified address matches one account gets the join question first, as today. The invite is only looked at after that, by the person, signed in. **[read: README, "The app"; inferred]**
- **Picking a person instead of a link.** There is no directory of people: it would tell anyone who has an account. Once you share an organization with someone, the share dialog may offer its members by display name (B4), since members already see each other. **[inferred]**

## 7. What people and agents see

### 7.1 In the app

- **Sharing**, on the owner's card menu and in the page view: a dialog with **Who can see this**: "Only people with access" or "Anyone with the link (public)"; the list of people and organizations with access, each **Can view** or **Can edit**, with Remove; **Invite with a link** (view or edit; the plain form post of §6); live invites with Revoke.
- **The page view** `/pages/<artifactId>` (R-0019's view) is the one place a restricted page is seen, by the owner and by collaborators. Its caption says whose page it is ("Dana's page" for a collaborator). Comments and their actions follow §5.4. Links out follow §3.1.1.
- **The address to send** for a restricted page is that app address; **Copy link** in the dialog copies it (it opens only for people with access). For a public page it copies the `speck.page` link, as **Open** does today.
- **Pages: a "Shared with me" tab** listing live pages the person has a grant on, directly or through an organization: title, owner's display name, role, picture. It has search (the same `query` rule) and no folders: `page_folders` has one row per page for everyone, so filing someone else's page needs its own table (later). An archived shared page disappears from the tab.
- **Organizations** (B4): a screen listing yours, each with members, roles, invites, and the pages shared with it.

### 7.2 Agents

- **A collaborator's own key or connection acts as them** (`user:<their account>`), within `roleOf`. Nothing new to connect: they make a key or allow an agent in their own Access screen.
- **Tools and `/v1` routes** answer per §5.4. `list_artifacts` gains `scope: "shared"` (default `"mine"`, so today's answers do not change); each entry adds `role` and the owner's display name (`owner: {name}`, text, never an account id). `get_artifact` adds `role`.
- **Comment labels** (R-0016 C10) carry over: an agent's comment reads "Claude, for Sam"; a person's comment in the app shows their display name ("You" for your own); in the chat view "Signed in" or "in Claude", as today. The labels already come from the credential and the display name, never from input. **[read: `toCommentView`]**
- **Acting on comments.** The server instructions already say an agent acts only on threads its own person named. On a shared page several people's agents read the same threads; the words gain "the person in your chat, not the page's other people". **[read: `COMMENT_ASK_WORDS`; inferred]**
- **The chat view** works for a collaborator with view or more: `preview_page` uses `roleOf` instead of `mayReach`. Its picture comes from `/i/` (V6 a).

## 8. The three boundaries, and what must keep working

- **Publish keys.** No grant, invite, organization or answer holds, shows or shares a key. An invite is its own secret, shown once and stored hashed. Keys stay per person; an organization holds none. **[inferred]**
- **Take-down.** Only the owner (and the `founder` key, `mayReach`) archives and puts back a page, shared or not. An archived page answers nothing to anyone but the owner: `roleOf` rule 4 gives collaborators none, the viewer gives the unknown answer. Comments stay readable to the owner, as today. **[inferred]**
- **What the public viewer serves.** Public pages: the same bytes and headers; the only change is one SQL condition that is true for them. `workers/view` is untouched. Restricted pages: the unknown-link answer at `/a/`, `preview.jpg` and `/s/`. **[inferred]**
- **Keeps working:** every existing page (public, owned as now); folders (own pages); comments; the chat view; search; link previews (public pages); screenshots (public pages); the smoke's house and `e2e` keys (house and `e2e` pages are never shared, rule 3).

## 9. Cost

- **Free plan limits** **[read: R-0001]**: D1 5M rows read and 100k rows written a day; Workers 100k requests a day.
- **A public page view:** the same query and rows as today. **+0.**
- **A restricted page opened in the app:** the session (1 row), the page with its grants and the caller's memberships (about 1 + grants + memberships rows, under 60 with the limits above), one R2 read for the frame. A few hundred opens a day is well under 0.1% of the reads. **[inferred]**
- **Writes:** a grant, an invite, an acceptance: one or two rows each.
- **Nothing new to buy:** no email, no new domain, no product. **$0** of the $15. Inviting by link (decided) needs no email product.

## 10. Build tasks, in order

1. **B1. Private and public for your own pages** (`risk: boundary`: what the viewer serves).
   - **Build:** migration `0021` (`artifacts.visibility`); the condition in the store's six viewer reads; screenshots skip restricted pages; `setMyPageVisibility` (session, form token) and `POST /_api/pages/visibility`; `publish_artifact` / `POST /v1/artifacts` accept `visibility: "restricted"` and then answer `viewUrl` with the app address; the page view `/pages/<id>` with the frame address (R-0019 B2; if B2 is not built by then, this task builds it); the card's **Private** / **Public** badge and switch; links out by the app's Open button (§3.1.1); `scripts/smoke` publishes an `e2e` page restricted and checks `/a/`, `preview.jpg` and `/s/` give the unknown answer byte for byte; README.
   - **Acceptance:** a restricted page shows in the owner's page view and nowhere on `speck.page`; switching it public serves the same link with the same bytes as before; every existing viewer test passes unchanged; a restricted page has no screenshot call.
   - **Founder steps:** V1, V5, V6. Make one of your pages private; open its old link in a private window (Not found); open it in the app (shown); make it public again (the old link works).
2. **B2. Share a page with a person, by invite link** (`risk: boundary`: secrets and access).
   - **Build:** `page_grants` and `invites`; `roleOf` in the core, used by every capability of §5.4 that reaches people (the app's routes and the page view); the sharing dialog; invite made by a plain form post shown once; `/invite/<secret>` with the signed-out page, `__Host-return`, Accept and No thanks; revoke invite, remove grant; "Shared with me"; display name on accept; comments by collaborators in the page view; smoke steps (an unknown invite answers the one page; invite routes refuse no session and a stranger's `Origin`).
   - **Acceptance:** an invited person (second test account) accepts, sees and comments on a private page in the app, labelled with their name; a stranger, a used, expired or revoked link, and a removed person get the same answers as for an unknown page; the link is stored only as its hash.
   - **Founder steps:** V2, V4. Invite yourself from a second sign-in (another provider, or a friend), accept, comment, then remove the access and see it gone.
3. **B3. Collaborators' agents** (`risk: boundary`: keys reaching other people's pages).
   - **Build:** `roleOf` in every key and MCP capability of §5.4 (get, read, list `scope: "shared"`, revise, state, images, comments, show and preview); `writeGuard` split (storage to the owner, daily writes to the writer); tool words; README; smoke step (a key with no grant is refused on another account's page, as today).
   - **Acceptance:** an editor's agent revises a shared page and comments; a viewer's agent reads the shown version and comments but cannot revise, resolve or read old versions; refusals are the unknown answer.
   - **Founder steps:** the second account's agent revises a page you shared with edit.
4. **B4. Organizations** (`risk: boundary`).
   - **Build:** `orgs`, `org_members`; create, rename, delete, invite by link, accept, remove, leave, change role; grants to an organization in the sharing dialog; members offered by name in the dialog; the Organizations screen.
   - **Acceptance:** a member sees and edits a page shared with the organization; removal or leaving ends it at once; deleting the organization removes its grants and touches no page; the last owner cannot leave.
   - **Founder steps:** V3. Make an organization, invite your second account, share a page with it.

**In parallel:** B1 can start now, alongside R-0019 B3 (writing comments in the view). B3 and B4 can be built side by side once B2 has `roleOf`. Each task ships alone: after B1 you have private pages; after B2 you can share one.

**Left out, and why:** public edit (you said not yet); organization-owned pages (V3); organization keys (§5.2); state on restricted pages (no capability address for it yet); filing shared pages in your folders; "change the link"; email (decided: links); a people directory (it reveals who has an account); a "comment" role (V2 c).

## 11. Decisions for you

- **V1, how a restricted page is served.**
  - (a) Only in the app's page view (your session, R-0019's sandboxed frame) and your agent's chat view. `speck.page` serves public pages only, unchanged. A copied app address works only for people with access. Loses state and in-place links on restricted pages.
  - (b) A signed address on `speck.page` for a few minutes. Copying the address bar gives the page to anyone until it expires.
  - (c) A session cookie on `speck.page`. Breaks the no-cookie rule; every stranger's page then runs beside the session.
  - (d) Secret links only. Does not meet "only people I shared with".

  **Recommended (a).**
- **V2, what "view" allows.**
  - (a) See and comment (and reply). Matches "so they can comment … with their agents".
  - (b) See only; commenting needs edit.
  - (c) Three roles: view, comment, edit (as Google and Notion).

  **Recommended (a).** (c) is an easy later step: one more value of `role`.
- **V3, who may own a page.**
  - (a) A person only; organizations get view or edit through grants. Small; when a member leaves, their pages leave with them.
  - (b) Also an organization: storage and limits per organization, who may archive, what happens when its last owner leaves. A larger task, better built when a real company asks.

  **Recommended (a).**
- **V4, how many people one invite link admits.**
  - (a) One; a team gets one link each. A forwarded link admits at most one person, whom you see and can remove.
  - (b) A number you pick, up to 25, for one link in a team chat. A forwarded link admits more strangers.

  **Recommended (a).**
- **V5, visibility of a new page.**
  - (a) Public, as today, unless the agent asks for restricted. Nothing changes for agents or the smoke.
  - (b) Restricted unless made public in the app. Safer for a company's knowledge, but every agent's "here is your link" changes, and a page must be made public by hand before its link works.

  **Recommended (a)** now; revisit when organizations are used.
- **V6, pictures of a restricted page.**
  - (a) Served at `speck.page/i/<id>` while the page is live, as today, by their unguessable address. Someone who once saw the page and kept a picture's address can load that picture until the page is archived.
  - (b) Not served while the page is restricted: restricted pages show no pictures, in the app or the chat.

  **Recommended (a).**

## 12. What changes, per option, at a glance

See §3.5.

## 13. Sources

Read on **2026-12-16**. Web pages were read through a fetch tool that returns a summary with quotations, and were treated as data.

- **Google Drive Help**, "Share files from Google Drive", support.google.com/drive/answer/2494822: roles, "Restricted", "Anyone with the link", editors "can share and change permissions by default".
- **Notion Help**, "Sharing & permissions", notion.com/help/sharing-and-permissions: Full access, Can edit ("not share the page with others"), Can comment, Can view; guests; publishing, "Visitors must be logged in to comment or edit".
- **GitHub Docs**, "Roles in an organization", docs.github.com/en/organizations/managing-peoples-access-to-your-organization-with-roles/roles-in-an-organization: owner, member and other roles.
- **Ours at `61531ae`:** `packages/core/src/capabilities.ts` (`mayActOn`, `mayReach`, `getArtifact`, `listArtifacts`, `readArtifact`, `previewArtifact`, `reviseArtifact`, `takeDownArtifact`, `putBackArtifact`, `setState`, `readState`, comments, `credentialOf`, `toCommentView`, `viewImage`, `viewPage`, sign-in, `readSession`, `personOf`, `listMyPages`, folders, keys, agents, `takeScreenshot`, `readPagePicture`); `packages/core/src/auth.ts`; `workers/api/src/store.ts` (`previewOf`, `readLinked`); `workers/api/migrations/0001`, `0003`, `0006`, `0008`, `0009`, `0010`, `0020`; `workers/view/src/header-constants.ts`; `workers/api/README.md` and `workers/view/README.md`.
- **Designs:** R-0019 and its review (`work/tasks/T-0114-browser-comments-design/verification.md`, with its prototype); R-0016 §5.2, §8, §9; R-0012 A2 and Amendment 2; R-0010 §6; R-0007 §4; R-0001 (the Free plan's limits).
- **Tried:** `work/tasks/T-0120-sharing-design/prototype/` (§4).
- **Not read:** T-0119 (no such task on `main` at `61531ae`); AP records in Notion (the contract quotes the four that apply).

## 14. What I could not read or verify

- **Firefox and Safari:** everything in §4 is Chromium 156 only.
- **Popups in a headed browser (a4):** headless Chromium opened a tab for a message posted with no click, with the popup blocker on. Whether a desktop browser blocks it I did not try; the design does not depend on it (the app's own button).
- **Real chat apps' unfurlers** on the app address and on an invite link: inferred from "no session, so `303 /`" and "signed-out invite page shows nothing", not tried with Slack or WhatsApp.
- **HTTPS on the real hosts:** the prototype used `*.localhost`; as in R-0019 §14.
- **The R-0019 frame address** is not built; (a) relies on its reviewed design, and B1 depends on it.
- **The cost of `roleOf`'s join** on real D1 (rows read per query) is estimated, not measured.
- **Whether a sign-in "return to" cookie survives every provider's callback** (`SameSite=Lax` on a top-level return) is inferred from the existing `__Host-oauth-state` cookie, which does the same today.
