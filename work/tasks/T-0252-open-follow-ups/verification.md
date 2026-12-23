---
task: T-0252
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 5e3d810d5d6c57611b5c3ae08bd6d7f436f5e70d
verdict: pass
---

# T-0252 verification

Re-confirmed on 2026-12-23 after a rebase onto `7c58070` (#307, #308, #309): the review was made at `17d525d`, and all its commits are unchanged by `git range-diff`. Nothing merged since changes the findings: T-0251's class is reached by no request path (its test passes with this branch's code), and `handleApp` is not touched by it. Run again on the rebased branch: build, check, lint and deploy-guard pass; workers 76 files, 1883 passed; view 18 files, 475 passed; browser files `allow`, `signed-in-changes-react`, `log-guard`, `browse-react`, `screenshots` and `access-account-react`, 40 passed, which start all four changed fixtures. The smoke project, the rest of the browser suite and the mutations were not run again; the counts below are from the first round.

## Blocking findings

None. The five criteria hold and none of the three boundaries is open.

## Suggestions (none needs another round)

1. **No test catches the owner's line being shown to a person with edit access.** With the condition changed from "manages" to "any role but view", `signed-in-changes-react.test.mjs` still passes; it tries a view grantee only. The code is right today. It matters a little because the server hides the real setting from a person given edit access to a personal page (it always says "off" to them), so the line would then be wrong as well as misplaced. One more grantee in the same test would do.
2. **"A tick stays with its item when a revision moves it" is not always true.** The slot's name is the item's Latin letters and digits, cut to 40 characters including `item-`, with a number added on a clash. Items in Japanese, Cyrillic or emoji are all `item`, `item-2`, `item-3` by position; so are items that differ only in punctuation, or only after about 35 characters. Tried: milk, eggs, bread in Japanese, and the same list with the first two swapped, give the same three names, so the ticks would move to other items. Nothing renders this template again with changed data today (its only use is copying the fixed example), so no one can meet it yet. Correct the comment in `list.ts` and the README now; choose another name for such items before an agent can fill the template in.
3. **Copying a long checklist would fail part way on Workers Free, once that is possible.** Each item is one D1 batch, and a batch counts as one query of the 50 allowed per request (Cloudflare's D1 limits page). Counted in workerd: `copyTemplate` makes 9 queries for the 5-item example, so roughly 45 items would reach the limit with the request's own reads on top, and the template allows 60. Only the 5-item example can be copied today. Write the slots in one batch before that changes.
4. The rate limit's 429 and the outermost 500 are answered in `index.ts`, before or around `handleApp`, so they carry no header at any path. They have no frame and do not depend on access to a page, so nothing leaks. The README says "every answer `handleApp` gives", which is exact; the result's "every answer of the app" is not.

## The header rule

**Connecting an agent is safe.** By reading and by test, no answer at `/`, `/authorize` or `/auth/…` has the header:

- Signed out: the hop page, the sign-in page, the redirect to the provider, the callback (success, failure, provider not answering), the join question, its answer and its "closed" page, the refresh back to `/authorize`, the Allow screen, its POST (allowed, denied, refused, expired, limit reached) and the page that refreshes to the client. All stay on those three paths until the client's own address.
- Signed in: the hop, the Allow screen, its POST, the client.
- Errors: a thrown error is answered inside `answer`, by the same path rule. A failed sign-in goes to `/?signin=…`, also exempt.

The app leaves the exempt paths only when the person does (the Access link), or when a sign-in fails in a browser that still has a session (`/` then leads to `/pages`).

The browser test in `allow.test.mjs` would catch a regression: with the header on every answer it fails, as does the workers test. It uses a stand-in for GitHub and no Google, so it cannot show what the real providers' pages do.

**The path match is not confused.** Tried through the Worker: `/authorizeX`, `/authorize/`, `/AUTHORIZE`, `/%61uthorize`, `/auth`, `/auth%2fgithub`, `//` and `//pages/x` are 404 with the header. `/auth/../pages/x`, `/auth/%2e%2e/pages/x` and `/auth\..\open\x` are turned into `/pages/x` and `/open/x` before the rule and the routes see them, and have it. `/auth/..%2fpages/x` and any other unknown `/auth/…` are the fixed 404 without it. The rule and the routes read the same parsed path, so they cannot disagree.

**The channel is closed.** `/open/…`, `/pages/…`, `/spaces/…`, `/invite/…` and unknown addresses have the header on every status, redirects and hop pages included. Opening an exempt address first and then sending the window on is cut off too (browser test, run). With the header missing on `/pages/…` that test fails.

**Nothing exempt depends on access to a page or space.** `/` ignores `open=` and reads only `signin=`, against a fixed table. The way back after sign-in is a page with a refresh, the same shape for every target, and `/open/…` then judges the right under the header. The Allow screen does list the person's spaces, but no answer on these paths has a frame and all refuse to be framed, so an opener cannot read or count anything.

**What is left.** A site that opens `/` can tell whether its visitor is signed in to Spectral Plane: the window is cut off if so, and stays if not. That is one yes or no about the service, nothing about an account, page or space. It needs a click and opens a visible window. It does not matter at this stage, and closing it would break connecting through a popup.

**What could have broken.** Links from the app to `speck.page` are already `noopener`. The app opens no window by script. A link in an email or chat opens the invite and page addresses as before. The header does nothing inside a frame, so `/_frame/` is unaffected; the chat preview is not an answer of the app. A page's own `_blank` link was already blocked by its sandbox.

## The list template

- **Names.** Always unique, always a valid slot key (at most 64 characters), never equal to a group's id or one of the template's own. Group ids are given first and are unchanged. The one exception: a group called like `list-count` now gets a number.
- **What a guest may write.** The existing `/s/` path, not in the diff: only where the owner allows it, only a slot that exists, at most 2 KB, 200 changes a day for a page. A guest can store any small value, but not make a slot.
- **A hostile value cannot inject.** The script uses a slot only as `value.done === true`. It writes no html, and the only text it sets is its own words and counts. Item text is escaped; a script tag as an item came out as text.
- **Ranked lists** have no script, ids or slots. A checklist with no slots looks as before; its html now has item ids and an unused script.

## The owner's line

Shown for the `manage` role only, on a published public page with the setting off, after the frame read a slot or saved a change. The server gives a person who may only view the page no real setting (`seenWith`, not in the diff). "Allow…" asks first and sends only that setting. No effect or timer. In the screenshots it is one line at 390 px and on desktop, and the bar keeps its shape.

## Changed assertions

Each follows from the change. The two exact header lists gained one header. `list` joined `rsvp` as a template with slots, with its own new test. The slots are sorted on both sides of the comparison because the rows are read by key. The link's name changed in the browser test. No refusal check was removed.

## Checks run

- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`: pass.
- workers, view and smoke together: 94 files, 2411 passed.
- Full browser suite: 41 files, 374 passed, 3 skipped. `pins-react` passed.

## Mutations (scratch copy)

| Change | Caught by |
| --- | --- |
| the header on every answer | `app-opener.test.ts` (second test) and the popup test in `allow.test.mjs` |
| no header on `/open/…` | `app-opener.test.ts` (first test) |
| no header on `/pages/…` | `signed-in-changes-react.test.mjs`, "nothing to count" (only the browser file was run) |
| the line shown to an edit grantee | **nothing** (suggestion 1) |
| the line shown to every role | `signed-in-changes-react.test.mjs`, the list test |
| the boxes enabled when view only | `signed-in-changes-react.test.mjs`, the list test |
| the server lets guests write with the setting off | `app-templates.test.ts`, three tests |

## Not checked

Production, the real GitHub and Google pages, a real client that connects through a popup, Safari and Firefox. Pinning a comment to a tickable item was only read, not tried: the script redraws the item's box and label, so a pin on exactly those parts is worth one look.
