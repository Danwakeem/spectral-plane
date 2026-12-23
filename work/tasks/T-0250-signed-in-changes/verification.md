---
task: T-0250
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 3ff9cf5255a8894acb0dff770f3ec18daca5bf7a
verdict: pass
---

# T-0250 verification

## Blocking findings

None. All six criteria hold and none of the three boundaries is open.

## Suggestions (none needs another round)

1. **Another website can learn that its visitor may open a given page.** Tried in Chromium, in a scratch copy. A page on another site opens `https://app.speck.page/open/<linkId>` in a new window on a click and reads `window.length` of it: 1 when the visitor is signed in and may see the page (the page view holds a frame), 0 when not (the 404 has none). So a site that knows a public page's link id can tell whether its visitor is that page's owner or a member. It learns only that yes or no: no id, title or data, and it can change nothing. Published speck pages cannot do it, because their sandbox blocks `window.open` (tried: `null`). The cause is older than this task: the app sends no `Cross-Origin-Opener-Policy`, and `/pages/<artifactId>` gives the same signal today. What is new is that the link id, which people share, is now enough; the artifact id is not in the page's link. Fix: `Cross-Origin-Opener-Policy: same-origin` in the app's `SECURITY_HEADERS` (`workers/api/src/app.ts`). With that one line in the scratch copy the opener sees a closed window and 0 in every case, and the new browser tests still pass. Worth a small follow-up soon, and before there are outside users. The full suite was not run with it.
2. **The owner of a view-only RSVP page is no longer told that guests cannot answer.** In the app they see a working form and "Everyone who can open this page can see the answers."; before, they saw "Answers are not being collected here." Someone who makes a public copy without ticking the box, tries the form in the app and sends the link will believe it works, while guests find it closed. The Browse card's note and the page's menu still tell the truth, and no data is at risk, so it does not block, but it is the most likely real confusion from this change. The app's page view could say "Visitors can't change this page's data" beside the frame, from the real setting it already has.
3. **On an RSVP link, "Sign in to change this" is shown to invited guests**, for whom it leads to making an account and then "There is nothing at this address." The contract asks for it and the result says so. Words such as "Is this your page? Open it in the app" would mislead less.

## What was checked

**The open address.**
- The right to the page is `myStatePage`, the very function `readMyPageState` uses: a view role or better, live page. A stranger's private page, a public page with no role, a taken-down page (its owner too) and an unknown link id give the same 404 and body as any unknown route. A page in a space the person left is the same "no role" case, by reading. An unknown link costs one database read fewer than a known one; that is the only difference, it is the same for every lookup by link, and it needs a signed-in caller who already holds the link id.
- Signed out, nothing is looked up; the cookie keeps exactly `open=<linkId>`. After sign-in only `^open=[26 link id characters]$` becomes `/open/<linkId>`. A full address, `//host`, `../`, a backslash, `@`, encoded slashes, a longer or upper-case id, and control characters all fail that pattern and fall to `/authorize?…` on the app's own origin, which refuses them. Not an open redirect.
- **The cross-site hop list** (`HOP_ADDRESSES`). For a top-level GET navigation from another site with no session cookie, the app answers a small page that refreshes to the same address, and that second request carries the `SameSite=Strict` cookie. The list held `/`, the screens, a page's and a space's own address, `/next` and the invite address; `/open/<linkId>` joins it. Adding it is right and needed. The first answer is the same for everyone, the second is a GET that changes no page or account data (as on every address, a session may be renewed, and signed out the ten-minute "come back to" cookie is set, as `/pages/<id>` already does). The target is built from the stored artifact id; the linking page controls only the link id. Suggestion 1 is the one channel found. Referrers are off on both hosts.
- Invocation logs are off, `logEvent` never receives the path, and nothing goes to a third party.

**What the page is told.** `visitorsCanChange` is `atLeast(role, "edit")`, the same test the write makes. `writeMyPageState` and `myStatePage` are not in the diff; neither are `workers/view/src`, `workers/api/src/view.ts`, `store.ts`, `state-shim.ts`, nor the guest read and write in `capabilities.ts`. The React app is not in the diff: its visitors menu, dialog and marks take the setting from `/_api/pages` and `/_api/pages/<id>`, which still give the owner's setting; the state read goes only to the frame.

**Changed assertions.** All follow from the intended change. The checks that a guest is refused on a view-only and a private RSVP and on a private board are still there and pass.

**Top navigation in production.** The viewer sends `sandbox allow-scripts`, with no `allow-top-navigation` and no `navigate-to`. That is enough here: the page is itself the top window, and the sandbox restricts moving a window above the page, not the page's own. The browser test uses the real viewer with the real header, and the click really navigates to `https://app.speck.page/open/…`; the stand-in only answers in place of that host. It does not hide a sandbox failure: with `_blank` in place of `_top` the test fails. Its refresh is also cross-site, so the hop is exercised: without the list entry the test fails.

**Templates.** The result is right: `list` and the quiz save nothing, the board only reads and never says "View only", RSVP is the only template that writes.

**The founder's case.** A to-do page that follows `visitorsCanChange` works in the app with no revision. On its direct link an existing page stays view only and has no sign-in link until an agent revises it; a revised page needs one click. Ticking on the direct link itself while signed in is still not possible, as the contract says. A copy of the `list` template cannot be ticked anywhere, which someone may also expect.

## Checks run

- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`: pass.
- workers: 74 files, 1877 passed. view: 18 files, 475 passed. smoke: 1 file, 55 passed.
- Browser (`signed-in-changes-react`, `browse-react`, `page-state-react`, `no-sideways`): 4 files, 33 passed.

## Mutations (scratch copy)

| Change | Caught by |
| --- | --- |
| `openMyPage` skips the role check | `open-link.test.ts`, "…as one screen" |
| the live-page check is dropped | `open-link.test.ts` and `app-page-state.test.ts` |
| the read says true for a viewer | `open-link.test.ts`, both role tests |
| sign-in accepts any `open=` value | `allow.test.ts`, "exactly open=<linkId>" |
| signed out keeps the query too | `open-link.test.ts`, "keeping only the link id" |
| `/open/` not on the hop list | `open-link.test.ts` and the browser test |
| `_blank` in the to-do page | the browser test |

## Not checked

Production, real GitHub or Google sign-in, Safari and Firefox, and the full browser suite (CI runs it).
