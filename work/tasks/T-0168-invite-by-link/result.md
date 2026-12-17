---
task: T-0168
author: worker
---

## Summary
R-0024 I2 is built: the owner of a private page can invite a person to it by a link, to view (and comment) or to edit; the link is shown once by a plain form post, opened and accepted by the other person with their own account, and the owner can see who has access, Remove them and Revoke links. Only the person's own session does any of it: there is no key, connection, `/v1` route or MCP tool for invites. Build 1's `roleOf` and `page_grants` are what the grant feeds; nothing in them changed.

## What was built
- `workers/api/migrations/0025_invites.sql` (new): `invites` and `invites_target` exactly as R-0020 §5.1; only `kind = 'page'` is written.
- `packages/core/src/store.ts`, `workers/api/src/store.ts`: `makeInvite` (one `INSERT … SELECT` that counts the three bounds as it writes), `inviteOf`, `acceptInvite` (one D1 batch: the conditional `UPDATE` that spends the invite, then `INSERT OR IGNORE` of the grant only for the row that statement spent), `revokeInvite`, `liveInvites`, `pageGrants`, `removeGrant`; the account join's batch gains two statements at the end (`created_by`, `used_by`).
- `packages/core/src/capabilities.ts`, `index.ts`: `makePageInvite`, `listPageAccess`, `revokePageInvite`, `removePageGrant`, `readInvite`, `acceptInvite`, `declineInvite` (session only through `personOf`; every write needs the form token), and the bounds as exported constants.
- `workers/api/src/app.ts`: `POST /pages/<id>/invite` (the link shown once, `no-store`, no redirect, no cookie), `GET` and `POST /invite/<64 hex>` with the pages, `INVITE_ADDRESS` (the one pattern) in `HOP_ADDRESSES`, and `invite=<64 hex>` in `resumeTarget`.
- `workers/api/src/app-react.ts`: `GET /_api/pages/<id>/access`, `POST /_api/pages/access/revoke-invite`, `POST /_api/pages/access/remove`.
- React: `components/sharing.tsx` (dialog: people with Remove, the plain make-a-link form, live invites with Revoke), `routes/page-comments.tsx` (Sharing button, `?sharing=1` loads the list, a grantee's view: "Dana's page", the role badge, no Resolve for a viewer, no switch, no Open page), `components/page-card.tsx` (Sharing… in the card menu), `lib/api.ts`.
- `scripts/smoke` and `workers/api/smoke-test/smoke.test.mjs`: the two boundary checks with 15 failing cases.
- Tests: `workers/api/test/page-invites.test.ts` (25), one case in `allow.test.ts` (resume), `workers/view/browser-test/page-invites-react.test.mjs` (1).
- `workers/api/README.md`: "Sharing a page"; Roles and the hop list updated.

## Decisions where the contract left a choice
- **No Copy button.** R-0024 says "with a Copy button"; the app's server-rendered pages have no script (CSP `default-src 'none'`), so the link is in a `<pre>` to select, as the key screen does. Nothing was added to the policy.
- **No thanks changes nothing** (the link stays usable until its maker revokes it): a link is a bearer secret, and a stranger who holds it must not be able to burn it for the person it was meant for.
- **A used link opened by the person who used it is the one page**, like any other used link (strict reading of threat 2). A double-click on Accept can therefore show the one page on the second request even though the first made the grant; noted as a suggestion.
- **Any existing grant means "you already have access"** and spends nothing, including a view-holder opening an edit link (changing a role in place is out of scope: remove and invite again).
- **The referrer on pages that hold the secret** is `strict-origin` (a `<meta>`, as `SAME_ORIGIN_POSTS` is used): the exact origin to our own site (a form post must send its `Origin`), never a path, so the secret never reaches a `Referer` (including the request for `/app.css`).
- **`handle`** in the access list is `authorKeyOf(page, account)`, the same opaque key the owner already sees for that person's comments; Remove matches it against the page's grants, so no account id leaves the server.
- **Sessions in the hold of a join by address** may not make an invite (as they may not make a key: the link outlives the session).
- **Sharing's list is loaded by the page's route loader** when the address has `?sharing=1` (the card menu links there), so no effect or timer is needed (FDN-027).
- Production request logs are off (`invocation_logs: false` in `wrangler.jsonc`), as they must be for any address that holds a secret; no code logs a request.

## Existing tests whose expectation changed
One: `workers/api/test/rollback.test.ts`, the list of migration files gains `0025_invites.sql` (the same edit build 1 made). Nothing else changed.

## Threat model: how each item is met and where it is shown
1. **The secret leaks.** It is only in the answer of the make form (`no-store`, no `Location`, no `Set-Cookie`), in the address, and in the cookie `invite=<hex>` of the signed-out visitor that carries it back (as `page=<id>` does); the database holds the SHA-256 only; invite pages send `strict-origin`; access answers carry ids and roles only; the accept redirect is `/pages/<id>`. `page-invites.test.ts`: "shows the link once…" (row has the fingerprint and no column holds the secret), "the secret stays out of everything else" (no log line, no header, no access/page answer holds it), "signed in: the offer … sends no path as a referrer"; "lists display names…" (no secret or fingerprint in the list).
2. **A link used by someone who should not.** One page, the same bytes, for used, expired, revoked, unknown, archived, suspended-owner and maker-no-longer-owner. `page-invites.test.ts`: "a used, expired, revoked and unknown link…" (compares bytes against an unknown link for every case, both the GET and the Accept POST). Signed out: "signed out, every address of the right shape is the one sentence" (same bytes for a live and an unknown link, nothing named) and the smoke's first check. Single use: "two accepts at once make one grant" (two accounts; the same account twice); a mutation that dropped `used_at IS NULL` failed two tests.
3. **More than meant.** Role stored at making, view or edit only ("only view or edit…": manage and every other value make nothing); Accept ignores a `role` field ("Accept makes the one grant at the stored role…"); "an invite for one page grants nothing on another"; the maker's own link spends nothing ("the maker opening their own link…", also "already have access").
4. **A non-manager invites, lists, revokes or removes.** `pageToShare` requires owner-and-manage; "a grantee of either role, a stranger and an unknown page all get the same answer" covers make, list, revoke and remove (byte-identical 404s); keys: no route or tool exists ("is a same-origin form post…": the MCP tool list has no invite tool, `/v1` paths are 404, a Bearer key on the form is 403).
5. **Cross-site.** Every write is a form post with the exact `Origin` and form token or an `/_api/` call with the app's rules; "is a same-origin form post…" (8 refusals), "an answer needs the session, its form token and our own origin…" (8 refusals), revoke/remove with a wrong token, a foreign origin and no session; the hop target is only the request's own `/invite/<hex64>` path ("a cross-site click… the hop is never a redirect elsewhere"); `allow.test.ts` "brings the person back to an invite after sign-in" shows only the one pattern resumes.
6. **Removal does not remove.** "Remove ends access on the next request, by the app and by the person's agent": the next session and key requests equal a stranger's byte for byte; "Revoke makes the link the one page".
7. **The lists leak.** "lists display names, roles and live invites, and no account id, address or secret": the answer holds names, roles, an opaque handle; grantee, stranger, no session and a key cannot read it.
8. **Bounds dodged.** "at most 20 live invites a page, under 25 calls at once" (exactly 20 made), "at most 50 made per account per UTC day … under calls at once" (exactly one of the last two made; yesterday's do not count; another account is free), "at most 50 people hold a grant a page" (the 51st accept is the one page and is unspent; making is refused).
9. **Existing behaviour.** The full workers project passes (below); the one expectation changed is the migration list. `scripts/smoke` passes its own test. Existing browser tests run locally (see below) pass.

## Acceptance criteria
1. Founder makes a link, second account opens it from another site, signs in, lands back, accepts, sees the page, comments, cannot revise or resolve; an edit link lets its agent revise: `page-invites.test.ts` "Accept makes the one grant at the stored role…" and "an edit link: the grantee's agent revises the page"; `allow.test.ts` (resume); the browser test shows the whole path with the hop. Pictures: the frame the grantee loads is the same page document and `readPagePicture` is build 1's (tested in `page-roles.test.ts`); the invite test checks the frame answers 200.
2. One page for each case: "a used, expired, revoked and unknown link…".
3. "two accepts at once make one grant".
4. "Remove ends access on the next request…".
5. "shows the link once…" (hash only).
6. "the maker opening their own link spends nothing and says so".
7. Commands:
   - `npx tsc --noEmit -p .`: no output (pass).
   - `npx vitest run --project workers`: 56 files, 1450 tests passed.
   - `npx vitest run --project smoke`: 1 file, 55 tests passed.
   - `npm run lint:react`: no output (pass). `npm run build:app`: built.
   - `scripts/work-check lint`: "164 task(s) ok".
   - Browser (rough check only; this session's Chromium is older than CI's): `npx vitest run --config vitest.browser.config.ts page-invites-react`: 1 passed; also `app-comments-react`, `app-react.test`, `restricted`: 3 files, 30 tests passed. **CI is the browser test's real check.**

## Not verified / limitations
- The browser test and the three existing ones above ran only on this session's Chromium; the rest of the browser suite was not run here. The page card's new "Sharing…" menu item is not itself covered by a browser test (the card menu's other items have none in this task's scope); the Sharing dialog is covered through the page view.
- No real GitHub or Google sign-in, no deployed service, and no Browser Run call: sign-in is the existing stand-in.
- The Sharing dialog reloads the page view's loader (page, comments, preview) when opened and when a row changes; if that ever flickers the frame, the access list could move to a fetcher-loaded route.
- Suggestions (not blocking): after Accept, a second request by the same person (double click) shows the one page; a "Shared with me" list is build 3.
