---
task: T-0188
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ad6f5772b5f56871f0eca199578b107b30d19cd0
verdict: pass-with-notes
---

# T-0188 independent review

Reviewed the rebased head `ad6f577` (worker's commit on top of main with T-0184, T-0186, T-0189/T-0190), in `.worktrees/T-0188`.

## What I ran (in this order, on the rebased tree)

- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0188/...` (correct).
- `npm run lint:react`: clean.
- `npm run check`: clean.
- `npx vitest run --project workers`: 58 files, 1522 tests passed.
- `npm run build:app`: built.
- `npx vitest run --config vitest.browser.config.ts` (whole suite): 35 files, 34 passed, 1 failed; 346 passed, 3 failed, 3 skipped. The three failures are all in `visitors-react.test.mjs` (`expect.poll` on the `visitor_edits` column after the menu's "Let visitors change data" write, lines 141/164/197) while other agents' browser suites were running. Rerun alone twice: 4/4 passed both times. No `ERR_ADDRESS_IN_USE`. `app-comment-write-react` (phone case included) passed. `app-react`, `pins-react`, `folders-react`, `browse-react` passed.
- A scratch Playwright probe against a real local stack (`$TMPDIR/spectral-plane/T-0188/review/probe.mjs`, not committed): 12/12 checks passed, no page errors, no new tab opened during the whole run. Details below.

## Acceptance criteria

1. **Met.** A public card's title (and the board copied from Browse) links to `/pages/<id>` with no `target`; clicking it navigates in the same tab (no `page` event on the context) and the frame shows the page. `app-react` covers click on the picture area and Enter on the title; the probe did the same for the board.
2. **Met.** The Pinned strip tile's link is `/pages/<id>`, `target` null; clicking it lands on the page view in the same tab (probe; `pins-react`). Private tiles keep their "(private)" screen-reader words.
3. **Met.** Page view of a public page: toolbar Copy link puts `openUrl` (`http://…/a/<linkId>`) on the clipboard, notice "Public link copied. Anyone with it can open the page." Private page, More menu Copy link: `<app origin>/pages/<id>`, notice "Link copied. It opens only for people with access to this page." (probe). Toolbar button is `max-md:hidden`; the More menu item is always there for a published page.
4. **Met.** Tile menu Copy link: public page copies the public address, private page the app address, with the same two notices in the list's `role="status"` notice; URL unchanged (probe; `app-react` for public).
5. **Met.** Archived card: title is plain text (no link), menu is Comments / Pin / Move to… / Restore, no Copy link; archived page view has no Copy link button (probe). Removed pages fall under the same `state === "published"` gate in `linkOf`, the card and both menus (code).
6. **Met.** Changed tests are named in the result; the main-path test is in `app-react.test.mjs` (one width, one scheme). See "Tests" below.
7. **Met** on my rerun (lint, check, workers, build, then the whole browser suite), with the known `visitors-react` flake described above.

Other points the executive asked about:

- **Hand-merge of `page-card.tsx`:** correct. `ActionsMenu` takes both `onShare` and `onCopyLink`; the menu has "Sharing…" (T-0184 handler) then "Copy link", both gated on published. `pages.tsx` passes `onShare={openSharing}` and `onCopyLink={(p) => copyLink(p, say)}`. In the probe: tile menu Sharing… opened the dialog over the list at `/pages?sharing=<id>`, Escape closed it and dropped the parameter, then the same tile's Copy link copied the public address. The page view's More menu reads Reload, Copy link, Sharing, Make private…, Open page (opens in a new tab).
- **Shared with me:** `readMyPage` gives a grantee `openUrl: null` (`capabilities.ts` ~2936), so `linkOf` returns the app address. Not run in a browser.
- **Refused clipboard:** with `navigator.clipboard.writeText` rejecting, the page view shows `role="alert"` "The link could not be copied here. Select it and copy it yourself: http://…/pages/<id>"; the list shows the same words (probe).
- **Nothing secret:** `linkOf` returns only `openUrl` (the public `/a/<linkId>` the capability already gives the owner) or `origin + /pages/ + id`. No invite, key or token is read or copied.
- **FDN-027:** no `useEffect`/`useLayoutEffect`/`setTimeout`/`setInterval` or lint suppression in the changed files; the notice is state set by the click.
- **Tests:** expectations changed only where behaviour changed (new tab → same tab). `app-react` keeps the "menu button opens no tab" check and the keyboard path; `folders-react` now also asserts no tab opened. `browse-react` went from an exact public URL to `/^\/pages\/[0-9a-f-]+$/` (see S2). Nothing else loosened.

## A public page that saves state, inside the app's frame

Examined in Chromium on a real local stack:

- **Board from Browse (public, visitors off):** opened from its card, the frame shows the five lanes and all 6 cards, "Updated <time>", and after an agent `set_state` the Refresh button shows the change. Its "How it works" prompt names the page **by id** ("a page in my pages, titled "Board", with the page id …"), not by its public link as at `/a/…` (T-0157 design). Its Copy button says "Copied". Copy link on the page view copies the public `/a/` address.
- **The documented state example (`STATE_PAGE_EXAMPLE`), public:** visitors off — both the public address and the frame show "View only" and hide Take it. Visitors on — in the frame the owner presses Take it and it saves; the slot is recorded `updated_by: user:<account>` (the owner), where the same press at the public address is a guest's. The public address then shows "taken".

What a person would notice: the page works as at its public address. Two differences: the board's prompt gives the page's id, not its link. And in the frame the owner's writes are their own, allowed whatever the visitors setting. A page whose own save button ignores `visitorsCanChange` would save for the owner in the frame but be refused for visitors at the public address. Neither is new code or a boundary issue. Both are worth knowing now that public pages open in the frame by default.

## Blocking findings

None.

## Suggestions

- S1. Tell the founder the two in-frame differences above (board prompt by id, not link; owner writes always allowed in the frame). The board prompt with the link is one Copy link + "Open page" away.
- S2. `browse-react` could assert the exact `/pages/<artifactId>` (the id is in the D1 query a line above) instead of a pattern.
- S3. No automated check of the private-page and refused-clipboard paths (worker said so). Verified by hand here; a workers-side test is not possible for this, and a second browser test is not required by the contract.
- S4. `visitors-react` flaked again under parallel load (3 of its 4 tests, menu write never seen in D1), passed alone 2/2. Worth a separate look; not caused by this change.
