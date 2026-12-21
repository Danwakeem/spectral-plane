---
task: T-0212
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: aaa9701d25206eb3f5ab10704f72e364576375d8
verdict: pass-with-notes
---

# T-0212 verification

## Round 2

Reviewed the product change in `3bcc056..aaa9701` on branch `clanker/practical-clarke-it48ap`. It is one commit, `aaa9701`, which changes `routes/pages.tsx` and `components/space-picker.tsx`. The picker now sits on the heading's own line, in an `h-9` row, aligned to the right. Its menu opens aligned to the end, and the button is capped at 55% of the row (`sm:max-w-xs` from the `sm` width up). The other commits in that range touch only the task files.

**What I ran (all pass):**

| Command | Result |
| --- | --- |
| `npm run build:app` | pass |
| `npm run check` | pass |
| `npm run lint:react` | pass |
| `npx vitest run --config vitest.browser.config.ts` with `stay-signed-in`, `spaces-react`, `app-react`, `folders-react`, `pins-react`, `bulk-react`, `browse-react`, `page-invites-react` | 8 files, 56 tests, all pass (66.8 s, run side by side) |

`stay-signed-in` is the test that failed in CI on `3bcc056`, and it now passes.

**Tests.** No test file is in `3bcc056..aaa9701`, so no test was changed, skipped or weakened by the fix.

**How I looked at it.** I used a throwaway Playwright file on the test stack, in the light theme. I deleted it from the tree afterwards; a copy is in `/tmp/spectral-plane/T-0212-review/shots/`. It covered three states, each at 1280 and 390 wide, with the picker closed and open:
- a shared space whose name is 59 characters long ("The quarterly planning space for the whole design team 2027"),
- Personal,
- the not-found state.

I took the open-menu screenshots after the menu's animations had finished. My first attempt caught the menu while it was still fading in.

Measured positions (at device scale 1):
- **Search field.** The top of the search field is at y = 180 in every state at both widths. The heading row keeps the place the loading shapes draw.
- **Heading and picker.** The heading is at y = 88 and is 36 px tall in every state.
- **Horizontal scrolling.** None. The page is never wider than the window (`scrollWidth` equals `innerWidth`).
- **At 1280 wide.** The picker is 320 px wide. The long name is cut with an ellipsis ("The quarterly planning space for the…"; its text is 402 px wide in a 246 px box).
- **At 390 wide.** The picker is 197 px wide, from x 177 to 374. The name is cut to "The quarterly pla…", and the picker stays clear of the heading, which ends at x 102. The picker is 40 px tall (`max-md:h-10`) in the 36 px row, so it reaches 2 px above and below the row. It does not overlap anything and does not move what is below it.
- **The open menu.** It opens below the button, aligned to the right edge, inside the window at both widths (at 390: x 119 to 374). It covers the subtitle and the search row while open, which is what a dropdown does. The space's name in the menu is also cut with an ellipsis, with "Admin" and the check beside it.
- **Not-found state.** "Pages" and the picker, which reads "Personal", sit on one line, with the card below.

**Nothing overlaps, is cut off wrongly or looks broken.** The 390-wide and 1280-wide screenshots of the shared space, with the picker closed, are at `/tmp/claude-0/s/646247094658/scratchpad/t0212-r2-phone.png` and `/tmp/claude-0/s/646247094658/scratchpad/t0212-r2-wide.png` (device scale 2). The others are in `/tmp/spectral-plane/T-0212-review/shots/`.

**Blocking findings:** none.

**Suggestions:** the round-1 suggestions S-1 to S-4 stand as they were; this round adds none.

**What I could not verify:** the dark and arcade themes, and widths other than 390 and 1280.

## Round 1

Reviewed `origin/main..3bcc056` in `.worktrees/T-0212` (3 commits: contract, the build, a result fix). Read `AGENTS.md`, the contract, `result.md`, the whole diff, the Spaces section of `workers/api/README.md` and the `/_api/` routes in `workers/api/src/app-react.ts`.

## What I ran

| Command | Result |
| --- | --- |
| `npm run build:app` | pass |
| `npm run check` | pass |
| `npm run lint:react` | pass (0 warnings) |
| `npx vitest run --project workers` | 62 files, 1592 tests, all pass |
| `npx vitest run --config vitest.browser.config.ts` with `spaces-react`, `app-react`, `folders-react`, `pins-react`, `bulk-react`, `browse-react`, `page-invites-react` | 7 files, 44 tests, all pass (48.9 s for the batch, run side by side) |
| A browser probe I wrote and did not commit (a copy of the new test's harness; it set the person's role with `UPDATE space_members` between rounds) | 1 test, passes; the file was deleted from the tree afterwards (`git status` clean) |

What the probe did: it made a space, copied a template into it and made folder `F1`. Then for each of Admin, Contributor and Viewer it opened `/pages?space=<id>` and recorded the tabs, the buttons, the page card's menu, the folder's controls and the bulk bar after ticking the page. It pinned as each role and recorded the request. It opened a space someone else owns (a row inserted by hand) and `?space=` with an empty value. It made a template copy through `/browse?space=<id>` as a Contributor and archived a page as an Admin. Back in Personal it pinned, made a folder and archived, logging every `/_api/` request.

## Acceptance criteria

1. **No shared space: Pages as before, plus the picker showing Personal. Holds.** `app-react`, `folders-react`, `pins-react`, `bulk-react`, `browse-react` and `page-invites-react` pass unchanged. No existing test file is in the diff. The Personal path in `pages.tsx` changes only in these ways: `getSpaces()` is called first; Shared with me and the landing notices are read only when `id === null`, which is always true in Personal; the addresses come from `pagesAddress(null, …)`, which gives the same `/pages`, `/pages?folder=`, `/pages?tab=shared` and `?q=` addresses as before. In my probe, Personal sent these requests: `GET /_api/pages`, `/_api/folders`, `/_api/landing`, `/_api/pages?scope=shared`, and `POST /_api/pages/pin`, `/_api/folders/make`, `/_api/pages/take-down`. None of them had a `space` key, either in the query or in the body. In the code, every POST helper uses `inSpace()`, which leaves the key out for null. The two GET helpers add `space` only when it is not null. The router action and the fetcher `send` add `space` only when `spaceId !== null`.
2. **New space, its address, an empty list, a folder made in the space, reload keeps it. Holds.** `spaces-react` does this end to end and checks in the database that `Plans` is not owned by the account. The space name `Studio <b>one</b>` is shown as literal text, and there is no `<b>` element in `main`. In the probe, folder and page actions in the space sent the space's id. The revalidation after an action reloaded `GET /_api/pages?space=…` and `/_api/folders?space=…`.
3. **Roles: actions not allowed by the role are not offered. Holds.** I read `canIn` (`lib/spaces.ts`) and each place that uses it: `pages.tsx` (tabs, New folder, template button, sharing loader, `PageCard`, `FolderCard`, bulk bar), `page-card.tsx`, `folder-card.tsx`, `bulk-bar.tsx` and `browse.tsx`. I also checked this in the browser probe:
   - Admin: tabs Published and Archived. New folder and New page from a template are shown. Folder: tick, drag handle and menu. Page menu: Comments, Pin, Move to…, Make public…, Sharing…, Copy link, Archive. Bulk bar: Move to…, Make public…, Make private, Archive…, More (Pin, Unpin).
   - Contributor: tab Published only. New folder and New page from a template are shown. Folder: tick, drag handle and menu. Page menu: Comments, Pin, Move to…, Make public…, Copy link. Bulk bar: Move to…, Make public…, Make private, More (Pin, Unpin). There is no Archive, Sharing or Archived tab.
   - Viewer: tab Published only. No New folder, no template button, no folder tick, folder menu or page drag handle. Page menu: Comments, Pin, Copy link. Bulk bar: More (Pin, Unpin).
   - Every role's pin sent `space`. Shared with me is read and shown only in Personal (`onShared` needs `id === null`).

   This matches scope item 3 and R-0026 §3. The only exception is "where the space allows public pages", covered in S-1.
4. **The fourth space shows the server's limit words in the dialog. Holds.** `spaces-react` checks that the alert in the dialog contains "you have made 3 spaces your account may make". The words come from the server's `message`, passed through `makeSpace` and `NameDialog`.
5. **The checks pass. Holds.** See the table above.

Other scope items:
- **Not found.** An unknown id, a space someone else owns, and `?space=` with an empty value all show "That space is not among yours" with a "Back to Personal" link. For the space someone else owns, no request in the probe carried its id, because the loader returns before asking for anything. The picker reads "Personal" there.
- **Only own role shown.** `SpaceData` is `{id, name, role}` and only the person's own role is shown. Nothing in the diff shows another member's account id or sign-in name.
- **Template copy in a space.** In the probe this sent `space` with `visibility: restricted`. The new page's `owner` is the space id and its visibility is restricted. The app then opened the page view, which loaded.
- **FDN-027.** The changed app files have no `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval` or `eslint-disable`. The lint runs with `--no-inline-config` and passes.
- **The browser test is honest.** It follows the main path the contract names: make a space, land in it, make a folder, reload, see the limit, see the not-found state, go back to Personal. It checks the database rather than only the screen. Its "names no space" check catches an empty query value and a `"space"` key in a body, so it would see `space: null` or `""`. The worker reports about 9 s; within the 15 s bar.

## Blocking findings

None.

## Suggestions

- S-1 (the gap the worker reported). `GET /_api/spaces` has no `publicPages` flag, so Contributors and Admins are offered "Make public…" in every space. **This does not block at this stage.** `POST /_api/spaces/make` always creates a space with `public_pages = 1`, and no route can set it to 0, so no person or agent can reach the server's conflict answer by using the product. Add the flag to the list route, and gate `can.visibility` on it, in the build that adds the public-pages setting.
- S-2. The page view's back link (`page-comments.tsx`, "Pages") still goes to `/pages` or `/pages?folder=<id>` without the space. From a space page it lands in Personal. If that page is in a space folder, it shows "That folder is not among yours". The page view is outside this contract's Pages-screen scope. It is the first thing a person sees after copying a template into a space, so it should be the next small fix.
- S-3. The Pages loader now waits for `GET /_api/spaces` before it starts the other requests, even in Personal. That adds one round trip to every Pages load, and a failure of that one route now breaks the Personal screen too. In Personal (no `?space=`), it could run in parallel with the other requests.
- S-4. The `spaces-react` test records only requests that name a space. A check that every request made inside the space names it (pin, folder make) would also catch a missing `space`. My probe saw it present; this is a test-strength note, not a gap in the feature.

## What I could not verify

- Phone width and the arcade and dark themes: I took no screenshots. The picker uses the app's own `Button`, `DropdownMenu` and `NameDialog` with `max-md` sizes, so I judged it by reading only.
- Drag and drop as a Viewer: I checked by reading only. The drag handles are not rendered, and `useDraggable` and `useDroppable` are disabled when `!can.file`. I did not try a drag.
- What the page view (`/pages/<id>`) offers a space Viewer or Contributor. That screen was not changed and is out of scope.
- The time the new test adds to CI. My batch ran seven files side by side; I did not time `spaces-react` alone.

## Note from the executive
The branch was replayed onto `main` after T-0210 merged, before this review; the reviewed head is the replayed one. S-1 goes into the contract of the build that adds the public-pages setting. S-2 (the page view's "Pages" link leaves out the space) and S-4 go into the next app build for Spaces (the Move dialog). S-3 is not done. Phone width and the arcade and dark themes were not looked at.
