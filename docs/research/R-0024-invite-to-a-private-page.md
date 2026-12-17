---
id: R-0024
task: T-0164
title: Inviting a person to a private page, in the fewest build tasks
author: architect
date: 2026-12-17
revision: 1
status: design (a re-order of R-0020 revision 2; three questions for the founder)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0024 Inviting a person to a private page, in the fewest build tasks

## The answer in short

- **Three build tasks reach R-0020's B5 outcome without organizations:** **I1** the rule (`roleOf`) and the grants table, with no way to make a grant yet; **I2** the invite link, view or edit; **I3** "Shared with me" and agents finding shared pages. The founder can share a Personal restricted page by link at the end of I2. I3 finishes what R-0020's B5 lists.
- **Nothing in R-0020 is redesigned.** The tables, columns, rule numbers, words and limits are R-0020's. The order changes, and three things R-0020 put in B3 and B4 come forward: `roleOf` for persons, limits counted against the page's owner, and labels without account ids (review S6).
- **Pictures (B2) do not have to come first.** Today an invited person's browser would load a restricted page's pictures from `speck.page/i/`, which serves them for any visibility (§3). B2 stays a separate privacy improvement (question Q2).
- **Organizations later still fit.** They add tables, a join and two rules to the same function. No later migration rewrites data, and there is no second rule engine (§4).
- **Cost: $0.** Two add-only D1 migrations and code in the existing Workers. No new product, no Browser Run call (AP-025).

Code is cited at `c53a888` (`origin/main` plus this task's contract). "R-0020 §n" points at `docs/research/R-0020-sharing-visibility-organizations.md`, revision 2. Statements about today's code name a file and a function. Statements marked **[inferred]** are my conclusions, not facts read in the code.

## 1. What exists today (B1 is live)

- **Who may act** is two functions in `packages/core/src/capabilities.ts`. `mayActOn` lets a person's key, connection or session act on pages whose `owner` is its account. `mayReach` adds the `founder` key for reading and take-down. Every refusal is `noSuchArtifact` ("no such artifact").
- **Where they are called** (`capabilities.ts`). `getArtifact` uses `mayReach` (and so does `showArtifact`, through it). So do `readArtifact`, `previewArtifact` and `listComments`. `actableState` uses `mayActOn`, or `mayReach` for take-down and put-back. It is the check of `takeDownArtifact`, `putBackArtifact`, `setState`, `addComment`, `setCommentResolved` and `addImage`. `reviseArtifact` and `readState` call `mayActOn` themselves, and so do `myStatePage` (the app's state read and write) and `readPagePicture` (the card's picture).
- **The app's page reads are tied to the owner.** `readMyPage` and `setMyPageVisibility` read through `store.listMine`, which keeps only `a.owner = ?1` (`workers/api/src/store.ts`, `listMine`). `setMyPin` uses `store.ownedPages`. A page of someone else's is therefore "not found" in the app, even when a rule would allow it.
- **The app's wrappers** `previewMyPage`, `listMyComments`, `addMyComment`, `setMyCommentResolved`, `takeDownMyPage` and `putBackMyPage` each build the session's principal with `personOf`, then call the capability above. When the capability changes its rule, they follow without being changed.
- **The frame address** `/_frame/pages/<id>` (`workers/api/src/app-react.ts`, `frameRoute`) calls `previewMyPage`. Its policy is `framePolicy(VIEW_BASE origin)` (`packages/core/src/preview-policy.ts`). `img-src` there allows `data:` and `<viewer>/i/`.
- **Visibility** (`0021_visibility.sql`): `artifacts.visibility` NULL means public, and `'restricted'` means not public. The viewer's reads (`readLinked`, `readLinkedPage`, `readLinkedScreenshot` in `store.ts`) require `a.visibility IS NULL`.
- **Limits** are counted against `writeGuard(...).owner` and `commentGuard(...).owner` (`capabilities.ts`). Both are `principal.account`, the caller's account, not the page's owner.
- **Labels carry account ids.** `toCommentView` returns `label: c.label`, which is `user:<account id>` for a person (`capabilities.ts`). `readState` returns each slot's `by` and each change's `by` as stored, which is the writer's `principal.label`. `getArtifact` returns the stored record, with each version's `createdBy` (`ArtifactRecord` in `packages/core/src/store.ts`). Today only the owner and the founder key can reach any of these. After I1, other people can.
- **Store reads for the rule:** `stateOf` returns `createdBy, owner, currentVersion, live, takenDownByFounder`. It has no suspension fact. `previewOf` returns `shown`, which is live and not suspended (`store.ts`).
- **A secret shown once** is a plain form post to a server-rendered page: `makeKey` (`workers/api/src/app.ts`) answers `shownKey`, with no redirect and no cookie.
- **Hop and resume:** `wantsHop` and `HOP_ADDRESSES` (`app.ts`) answer `hopPage` for a cross-site navigation that arrives with no cookie. `resumeTarget` (`app.ts`) accepts exactly `page=<uuid>` or an `/authorize` query. `handleReact` (`app-react.ts`) sets that cookie for `/pages/<uuid>` with `authorizeCookie`.
- **Account join:** `addWay` (`capabilities.ts`) absorbs an account only if `accountFacts(...).empty` holds (no pages, no keys) and the account has no allowed agents (`nothingHeld`). The batch in `store.addIdentity` moves identities and ends sessions. It moves nothing else.
- **Migrations** end at `0023_visitor_edits.sql`. Next free: `0024`.

## 2. The build tasks

Each task is one worker and one review. Every capability is written in `capabilities.ts` first (AP-009), then wired to its adapters. "Needs" names what must be merged first.

### I1. One rule for who may do what on a page, and the grants table (`risk: boundary`)

**Builds:**
- **Migration `0024_page_grants.sql`:** R-0020 §5.1's `page_grants` table and its `page_grants_grantee` index, exactly as written there. In this task only `grantee_kind = 'account'` is ever written, and only by tests.
- **Store:** `stateOf`, `previewOf`, `find` and `screenshotTargetOf` take the caller's account (or null). Each returns `grant` (`'view' | 'edit' | null`): the caller's row in `page_grants`, read by its key in the same query. `stateOf` also gains `ownerSuspended`, from the existing `suspended(...)` expression. The account-join batch in `store.addIdentity` carries the absorbed account's grants to the survivor, as R-0020 §5.1 requires: an `UPDATE OR IGNORE` of `grantee_id`, then a `DELETE` of what is left. If the survivor already has a grant on that page, the survivor's grant is kept.
- **Core:** `roleOf(principal, page)`, which returns `"manage" | "edit" | "view" | null`. It has R-0020 §5.3's rules 1, 2, 3, 5 and 7, in that order, with rule 7 for account grants only. `mayReach` stays beside it unchanged, for the founder key. Every call site listed in §1 asks `roleOf` for the role that R-0020 §5.4's table requires:
  - **view:** `getArtifact` and `showArtifact`, `previewArtifact`, `listComments`, `readState`, `addComment`, `readPagePicture`, and the read in `myStatePage`. A viewer's `getArtifact` gets title, version, live and `role`, with no `versions` list. A viewer's `readArtifact` reads the shown version only.
  - **edit:** `reviseArtifact`, `setState`, `addImage`, `setCommentResolved`, the write in `myStatePage`, and `readArtifact` of any version.
  - **manage:** `takeDownArtifact` and `putBackArtifact` (with `mayReach` for the founder), `setMyPageVisibility`, `setMyPin`, and the folder capabilities. These already use `listMine` or `ownedPages`, which only an owner passes. They stay as they are.
- **`readMyPage`** reads through `stateOf`, `previewOf` and `roleOf`, not `listMine`. Its `MyPage` gains `role` and `ownerName` (the owner's display name, or null). For a page the caller does not manage, it sets `putBackId` and `takenDownByFounder` to null and false. `getArtifact` gains `role`.
- **Limits** (R-0020 §5.4): `writeGuard` and `commentGuard` count against the page's `owner` when the page has one. `publishArtifact` and `copyTemplate` still pass the caller's account, because a new page is the caller's.
- **Labels without account ids** (R-0020 §5.4, review S6):
  - In `listComments` (`label`), `readState` (`by`, and `changes[].by`) and `getArtifact` (`versions[].createdBy`), a `user:<id>` label that is not the caller's own becomes `person:<authorKeyOf(artifactId, id)>`.
  - `authorKeySecret` must then reach these contexts from both adapters.
  - The display name is already in `author` (`toCommentView`).
  - The founder key is an exception (question Q3).
- **Adapters:** no new route or tool. `get_artifact` and `GET /v1/artifacts/{id}` add `role`. The MCP and HTTP tests must give the same answers.
- **README:** a short "Roles" paragraph in `workers/api/README.md`.

**Acceptance (as a person or agent would see it):**
1. Every existing test passes unchanged. The smoke passes. The founder's agents and app behave as before.
2. With a grant row put in by a test, a second account's key, connection and session can each do exactly what R-0020 §5.4's V column allows (view grant) or its E column allows (edit grant). Anything else gets the unknown-page answer, byte for byte.
3. A grantee gets the unknown answer on an archived page and on a suspended owner's page.
4. Deleting the grant row ends access on the next request.
5. A grantee's revise and comment count against the owner's limits.
6. Nothing a grantee reads contains the owner's account id.

**Needs:** nothing new. B1 (T-0124) and T-0121 are merged.

**Founder steps:** none visible. Use the app and an agent as usual. Nothing should change.

### I2. Invite a person by link, view or edit (`risk: boundary`: secrets and access)

**Builds:**
- **Migration `0025_invites.sql`:** R-0020 §5.1's `invites` table and its `invites_target` index, exactly as written there. Only `kind = 'page'` is written.
- **Core** (all by session only, through `personOf`; every write needs the form token):
  - `makePageInvite({artifactId, role})` (manage only). It returns the secret once. R-0020 §10's bounds apply: 7 days, at most 20 live invites a page, 50 made per account per UTC day, 50 grants a page.
  - `listPageAccess` (manage only): the people with access (display name, role) and the live invites (role, expiry; never a secret).
  - `revokePageInvite` and `removePageGrant` (manage only).
  - `readInvite({secret})`: what the invite page may say.
  - `acceptInvite` and `declineInvite`.
  - Accepting is R-0020 §10's single conditional batch (S9). "The maker may still invite" means the maker still manages the page.
- **Server-rendered** (`app.ts`, no script, as `makeKey` and `shownKey` do):
  - `POST /pages/<id>/invite`, a form post that answers a page showing `https://app.speck.page/invite/<secret>` once, with a Copy button. The page sends `no-store`.
  - `GET /invite/<secret>` gives one of three pages:
    - Signed out: R-0020 §10's sentence, with no title, inviter or role.
    - Signed in: "Dana invited you to view/edit the page Plan", with Accept and No thanks. If the person has no display name, a name prompt comes first.
    - Otherwise: the one "This invite link can't be used…" page.
  - `POST /invite/<secret>`: Accept or No thanks. Accept redirects to `/pages/<id>`.
  - `/invite/<hex64>` joins `HOP_ADDRESSES`, and `resumeTarget` accepts `invite=<hex64>`, checked against that one pattern (S1, S12).
- **App (React):**
  - The page view and the card menu gain **Sharing** for manage: "People with access" (Can view or Can edit, Remove), **Invite with a link** (a plain form to the route above), and live invites with Revoke. Its reads and writes go through new `/_api/` routes: `GET /_api/pages/<id>/access`, `POST /_api/pages/access/revoke-invite` and `POST /_api/pages/access/remove`.
  - The page view of a grantee shows "Dana's page" and the controls its role allows. It has no Archive, Make public, Pin or Sharing.
- **Smoke** (`scripts/smoke`), checking boundaries only:
  - `GET /invite/<random hex64>` with no cookie answers the signed-out page and does not reveal that the invite is unknown.
  - The invite form post and the access routes refuse a request with no session, and a request with a foreign `Origin`.
- **README:** "Sharing a page" in `workers/api/README.md`.

**Acceptance:**
1. The founder makes a view invite for a restricted Personal page and copies the link. A second account opens the link from another site (hop), signs in, and lands back on the invite (resume). After Accept it sees the page in the app, with its pictures, and comments on it. It cannot revise or resolve, by app or by agent. With an edit invite, its agent revises the page.
2. A used, expired, revoked or unknown link, and the link of a maker who no longer manages the page, each give the one page.
3. Two accepts at the same time make one grant.
4. Remove ends access on the next request.
5. Only the invite's SHA-256 is stored.
6. The founder's own invite, opened by the founder, spends nothing and says so.

**Needs:** I1.

**Founder steps:**
1. Sign in on a second browser with a second identity that is not joined to the founder's account.
2. Send yourself a view link and an edit link for two restricted pages, by any chat.
3. Accept both. Comment on the view page. Have the second account's agent revise the edit page.
4. Remove one grant and reload.

### I3. Shared with me (`risk: boundary`: what a list reveals)

**Builds:**
- **Store:** `listShared({account, words, before, limit})`. It lists the pages where the account has a grant, the page is live, and the owner is not suspended. Each row carries the role and the owner's display name.
- **Core:** `listMyPages` takes `scope: "shared"`. `listArtifacts` takes `scope: "mine" | "shared"` (default `"mine"`, today's answer). Each shared entry adds `role` and `owner: {name}`, never an account id (R-0020 §11).
- **App:** a "Shared with me" screen at `/pages/shared` (where it is reached from is question Q1). It must be added to `SCREENS` and `HOP_ADDRESSES`, with cards that show the role and "Dana's page". There are no folders, pins or tick boxes: a grant is not a place in a space.
- **MCP and HTTP:** `list_artifacts` and `GET /v1/artifacts` accept `scope`. Their descriptions gain one sentence.

**Acceptance:**
1. The second account sees both shared pages under Shared with me, with their roles, and its agent finds them with `scope: "shared"`.
2. A removed grant drops out on reload.
3. Today's lists are unchanged without `scope`.

**Needs:** I2.

**Founder steps:** open Shared with me on the second account, then ask its agent to list shared pages.

**In parallel:** B2 can be built beside I1, I2 or I3 (it touches `previewArtifact`'s html and the frame only). B3 (organizations) can start after I1.

## 3. Pictures: does B2 have to come first? No

- An invited person sees a restricted page in two places: the frame address (`frameRoute` → `previewMyPage` → `previewArtifact`) and the chat view (`previewArtifact`). Both send the stored html unchanged. Its `<img src="/i/<id>">` resolves against the `<base>` that `frameRoute` writes, which is `VIEW_BASE`'s origin. `framePolicy` and `previewPolicy` both allow `<viewer>/i/` in `img-src` (`preview-policy.ts`, `IMAGE_SOURCE` in `workers/view/src/header-constants.ts`).
- `store.readImage` serves a picture when its page has a link with `revoked_at IS NULL` and the owner is not suspended. It does **not** check `visibility`. A restricted page keeps its link: `store.create` writes the `links` row for every page, and `setVisibility` leaves links alone.
- So once I1 lets the invited person through `previewArtifact`, their browser loads the pictures from `speck.page/i/`, as the owner's does today. **[read; inferred]**
- **What B2 would add:** the page as shown would carry no picture address in the common case. Today an invited person, like the owner, holds working `/i/` addresses, and keeps them after being removed, until the page is archived. That is R-0020's review note F2. B2 narrows this exposure; it does not close it (R-0020 §9.2). This is a privacy choice, not a precondition (Q2).

## 4. What comes forward from R-0020's B3 and B4, and what stays behind

| From | Comes forward (task) | Stays behind |
| --- | --- | --- |
| B3 | `roleOf` with rules 1, 2, 3, 5 (I1); `writeGuard`/`commentGuard` against the page's owner (I1); the rule's facts read in `stateOf`/`previewOf` in one query (I1) | `orgs`, `org_members`; rules 4 and 6; `guardSql` overrides from `orgs`; folders and `listMyPages` by space; `movePagesToSpace`; the rail, space button and move dialog; `whoami.organizations`; `organization` on publish; `scope: "org:<id>"`; the account join carrying `org_members` |
| B4 | `invites` (kind `page` only), the form post shown once, `/invite/<secret>` with the signed-out page, hop, resume, Accept, No thanks, display-name prompt, the conditional accept (S9), "the maker may still invite" for pages (S7) (I2); labels without account ids (S6) (I1) | kind `org`; remove, leave, make owner, make member; S7's revocation of a demoted owner's invites; the organization screen |
| B5 | all of it, for accounts (I1 rule 7, I2, I3) | — |
| B6, B7 | — | guests on an organization's pages; grants to a whole organization |

**Why organizations still fit later, with no data rewrite and no second rule:**
- **Same function.** B3 adds `ownerIsOrg` and `callerOrgRole` to the facts `stateOf` and `previewOf` already return (one more join on `orgs` and `org_members`), and inserts rules 4 and 6 at their numbered places in the `roleOf` from I1. Every call site already asks `roleOf`, so nothing is re-wired. **[inferred]**
- **Same tables.** `invites.kind` and `page_grants.grantee_kind` are free text with no CHECK constraint, in R-0020's schema. `'org'` rows need no migration. B3's `0026`-or-later migration only creates `orgs` and `org_members`. **[inferred]**
- **Same rows.** A grant names `artifact_id` and an account. When B3 moves a page into an organization, it changes `artifacts.owner` and keeps grants (R-0020 §6.4), so no grant is rewritten. Limits already follow the page's owner (I1), so an organization's page counts against the organization with no change to the guards. **[inferred]**
- **Same screens.** "Shared with me" at `/pages/shared` becomes the rail entry R-0020 §8.1 describes. The Sharing dialog gains the fixed line "Everyone in Acme can edit" for an organization's page. **[inferred]**

## 5. Risks worth naming

- **I1 is the widest change.** It touches every capability that names a page. Keeping it separate from I2 means a reviewer can check the rule against R-0020 §5.4 before any way in exists. If a rule is wrong, no real grant exists yet to be harmed. Merging I1 and I2 into one task would make two tasks, but one large boundary review.
- **The resume cookie holds the invite's secret** for the length of a sign-in (`__Host-authorize`, HttpOnly, SameSite as today). R-0020 §3.1 (S12) chose this. The alternative is to ask the person to click the link again after sign-in.
- **The founder key** reads every page, shared ones included (R-0020, "Three facts" 1).
- **A second test account:** the join question (`signInOrAsk`) asks to join accounts that share a verified email. The founder must answer "no", or use an identity with another email.

## 6. Questions for the founder (open; not decided here)

**Q1. Where "Shared with me" sits before organizations exist** (R-0020 puts it in the B3 rail).
- (a) Two tabs at the top of Pages, "My pages" and "Shared with me" (`/pages`, `/pages/shared`). These become the rail later.
- (b) Its own item in the app's main navigation.
- (c) No list until B3: invited people reach a page only through the invite and their browser history.

*Recommended (a).* It is one small control on a screen that exists, and it moves into the rail unchanged.

**Q2. Build B2 (pictures inline) before inviting anyone?**
- (a) No. Invite first; build B2 in parallel or later.
- (b) Yes, B2 before I2.

*Recommended (a).* Pictures already draw for invited people (§3). B2 narrows, and does not close, a removed person's hold on picture addresses that they already loaded (R-0020 §9.2). Archiving the page ends it in either case.

**Q3. Does the `founder` key still see raw account ids in labels** (S6, I1)?
- (a) Yes. The operator's key keeps `user:<id>` in `list_comments`, `read_state` and `get_artifact`, because `suspend_account` and `list_artifacts accountId` take account ids.
- (b) No. Everyone but the label's own account sees `person:<key>`.

*Recommended (a).* R-0020 §5.4 states the rule for collaborators. The founder key already reads every page.

Reply: "Q1 a, Q2 a, Q3 a", or your choices.

## 7. What I could not verify

- **I did not run anything.** Every statement about behaviour after a task is inferred from the code cited above.
- **Whether the chat apps the founder uses** load `speck.page/i/` inside their chat views was not checked. The owner's own chat view does so today (T-0142); a grantee's would be the same request.
- **The account-join batch's statement limit:** the two added statements were not counted against D1's batch size.
- **Other branches in flight** could take migration number `0024` or `0025` first. Each task should take the next free number when it starts.
