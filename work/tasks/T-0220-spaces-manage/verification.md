---
task: T-0220
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 756f9d53723f34fdeb3549b62a8185a89779f564
verdict: pass-with-notes
---

# T-0220 verification: the screen to manage a space

I reviewed `d08db69..c5a3d72` (the contract commit and the build commit). First I read `AGENTS.md` ("What matters now", the code map row on a secret shown once, FDN-095, and "Effects and timers", FDN-027), `work/README.md`, the contract with its threat model, and `result.md`. Then I read the whole diff: `routes/space-manage.tsx`, `components/space-invite-dialog.tsx`, `components/space-picker.tsx`, `lib/api.ts`, `lib/spaces.ts`, `main.tsx`, `routes/page-comments.tsx`, `workers/api/src/app-react.ts`, `workers/api/src/app.ts`, the README and the new browser test. I also read the server code these depend on: `shell()`, `handleReact`, `hopPage`/`wantsHop`, `listSpaces`, `movePage`, `setVisibility` and `setSpacePublicPages` in `workers/api/src/store.ts`.

## What I ran (in the worktree, at the reviewed head)

| Command | Result |
| --- | --- |
| `npm run build:app` | built, exit 0 |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | `deploy-guard: ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | 65 files, **1659 passed** |
| `npx vitest run --config vitest.browser.config.ts spaces-manage-react spaces-react stay-signed-in app-react page-view-react page-invites-react no-sideways-scroll-react bulk-react` | 8 files, **61 passed**, 63 s |
| `spaces-manage-react` alone | 1 passed; the test takes 7.7 s, the file 14.2 s with the stack's start-up (the result says about 11–13 s; under 15 s either way) |
| `git diff d08db69..HEAD --stat -- workers/api/test` | empty: no server test changed, none of T-0217's weakened |
| Temporary workers probe (below), removed afterwards | 1 passed |
| Mutation: the dialog also writes the link to `sessionStorage` | `spaces-manage-react` **failed** with `session: expected '{"leak":"http://localhost:…/invit…' not to contain '6ae232d2…'`; restored, rebuilt, tree clean |
| Scratch browser test of Leave, the last-Admin refusal, Revoke and the switch back on, removed afterwards | 1 passed (below) |

## What I checked

**The invite link in the browser (FDN-095).** `makeSpaceInvite` is a plain `fetch` (no router action or fetcher). Its answer goes only into `SpaceInviteDialog`'s own `useState`. The dialog is rendered only while `dialog.kind === "invite"`, so closing it unmounts that state. `onMade` takes no argument and only revalidates the loader, and the loader (`getSpaces`, `getSpaceAccess`) never holds a link. No storage, `console`, `history` or address write appears anywhere in the diff. An error message in the dialog is the server's refusal text or a fixed string, never the link. "Copy link" elsewhere copies page addresses and cannot reach this component's state. The browser test checks, after Done, the DOM, `location`, `history.state`, local and session storage, the cookie and the D1 row. The sessionStorage mutation shows the test catches a leak. Outside-click does not close the dialog while a link shows; Escape and Done do.

**The two server changes.**
- `SPACE_VIEW` is `^\/spaces\/<lower-case uuid>$`, as strict as `COMMENT_VIEW`.
- `handleReact` serves the same `shell(env, pathname)` for it. `pathname` reaches only `skeletonFor`, which picks a skeleton kind and does not write the path into the page. With no session the answer is `redirect("/")` with no cookie (unlike `/pages/<id>`, which keeps the address through sign-in).
- In `HOP_ADDRESSES`, the hop target is `url.pathname + url.search` of the same request, escaped, and is reached only for a matched path. A GET of the shell changes nothing, so it fits the list's stated rule. The list holds `/`, the screens, `/pages/<id>`, `/next…` and the invite address. The new entry adds no redirect target from the request and no sign-in step.
- The existing tests of these lists (`stay-signed-in.test.ts`, `app-react.test.ts`) pass but do not name `/spaces/<id>`. I checked it with a temporary probe. With a session, `/spaces/<id>` and `/pages/<id>` answer 200 with identical headers apart from the nonce, and the policy is identical once the nonce is masked. The id is not in the HTML. With no session the answer is 303 to `/` with no cookie. `/spaces/<id>/x`, an upper-case id, `/spaces/abc`, `/spaces/`, `/spaces`, `/spaces//<id>` and `/spaces/<id>x` do not get the shell, and neither does a POST. A cross-site navigation gets the hop page, refreshing to exactly `/spaces/<id>?x=1` with no cookie. Bad paths get no hop. See S-1.

**What a role sees.** The loader asks `GET /_api/spaces/access` only for `role === "admin"`. Every other role gets `access: null`, and the screen draws only the header and Leave. A space not in the person's list draws "That space is not among yours". The server stays the protection: the actions call the T-0217 routes, which refuse a non-Admin, and those tests are untouched. The browser test checks a Viewer and a Contributor (no Invite, no Remove, no switch, no members; the picker says "Leave space…").

**Names as text.** Space and member names are JSX text children or plain template strings in a dialog title and an `aria-label`. There is no `dangerouslySetInnerHTML`. The test names the space `Studio <i>one</i>` and finds it as literal heading text.

**Revalidation.** Remove, Revoke, the switch and a new link call `revalidator.revalidate()`. Leave navigates to `/pages`, whose loader reads the space list again. The scratch test confirmed it: after Leave the Viewer lands on `/pages`, the picker no longer lists the space, and Back shows "That space is not among yours". A `key={space.id}` resets the screen's local state between spaces.

**`canIn` and the page view.**
- Personal (`space === null`) is unchanged.
- In a space, `visibility` adds `&& space.publicPages`, so a space that allows public pages behaves as before.
- Hiding Make private as well is safe, because the server keeps the invariant: `setSpacePublicPages` makes every public page private in the same batch, `movePage` makes a page private when it moves into such a space, and `setVisibility` refuses public there. No page of such a space can be public.
- The page view hides only "Make public…" (`page.visibility === "restricted"`), so a public page keeps "Make private" there in any case.
- Between a setting change and a reload, a screen with old data errs towards offering the control, which the server refuses in its own words. The one stale direction is S-3.

**FDN-027.** No `useEffect`/`useLayoutEffect`/`useInsertionEffect`, no `setTimeout`/`setInterval` and no lint suppression in the diff (grep, and `lint:react` with `--no-inline-config`). The browser test waits on locators and `expect.poll` only.

**Leave and the last Admin (no committed browser test).** I read the path: `Ask` calls `leaveSpace`. On a refusal it shows `done.message` (the server's `LAST_ADMIN_WORDS`) through `Said` and keeps the dialog open. On success it navigates to `/pages`. A scratch browser test, not committed, drove it:
- the sole Admin pressed Leave: an alert appeared inside the dialog and the address stayed `/spaces/<id>`;
- Cancel closed it;
- a Viewer joined by link, took "Leave space…" from the picker, confirmed, landed on `/pages`, and the picker no longer listed the space;
- Revoke emptied the live invites, and the switch went off (after the question) and back on.

My `console.log` of the exact refusal text did not show in the reporter output, so I verified the wording from the code path, not on screen.

**Screenshots.** `t0220-wide.png`, `t0220-phone.png` (arcade), `t0220-link-dialog.png` and `t0220-picker.png` show:
- no overflow or clipped text;
- the switch knob inside its track at both widths;
- rows that wrap cleanly at the phone width;
- only a localhost test link in the dialog.

In the picker shot the menu is caught mid-fade over the toolbar, which is how a dropdown overlays.

**README.** The Spaces section describes the screen, the roles, the one-time link, revalidation, Leave and the public-pages rule as built.

## Findings

None blocking.

## Suggestions

- **S-1.** Add `/spaces/<id>` to the `screens` list in `workers/api/test/stay-signed-in.test.ts`, and a bad form (for example `/spaces/abc`) to its `never` list. One shell assertion in `app-react.test.ts` would also help. Today no committed test names the new address: the behaviour is right (my probe), but a later edit of either list would go unnoticed.
- **S-2.** A signed-out person who opens `/spaces/<id>` lands on `/pages` after sign-in, not on the space screen (`/pages/<id>` keeps its address). This is a convenience, not a contract item.
- **S-3.** A stale Pages tab that loaded a space with public pages off hides "Make private" until reload, even if another Admin has since allowed public pages and someone made a page public. It lasts only until the reload, and the server is consistent.
- **S-4.** The Leave card and confirm tell a Viewer or Contributor that "invite links you made stop working", but only an Admin makes links. The line could be for Admins only.
- **S-5.** The browser test checks the storage locations only after the dialog closes. A write while it is open would still be caught, because nothing clears them. A write that is cleared on close would not be caught, but no such code exists.

## Not verified

- The exact on-screen wording of the last-Admin refusal (verified through code, not captured from the screen).
- The dark theme, and the arcade theme at a wide width (as in the result).
- `workers/view/test/sdk.test.mjs` and the smoke project were not run: this diff touches neither.

## Note from the executive

The branch was built and reviewed at `c5a3d720f2426694b8e7a41e0462fe32581ced16` on a local base that held T-0218, T-0217 and T-0219 before they merged. After #272, #273 and #274 merged it was replayed onto `main` with no conflict; the code commit is now `756f9d53723f34fdeb3549b62a8185a89779f564` and `reviewed_head` points to it. No code differs from what was reviewed. Checks were run again on the replayed branch (see the pull request). Suggestions S-1, S-2 and S-4 are taken up by T-0221.
