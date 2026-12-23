# T-0250 result: a signed-in person can change a page's saved data without the visitors setting

## What was built

1. **In the app's page view the page is told what this person may do.** `readMyPageState` (`packages/core/src/capabilities.ts`) answers `visitorsCanChange: true` for an edit role or better and `false` for a view role. The write path is unchanged. The app's own controls read the owner's setting from `readMyPage` and the list, which are unchanged.
2. **`GET https://app.speck.page/open/<linkId>`** (`app-react.ts`, capability `openMyPage`). Signed in with a view role or better on a live page: `303` to `/pages/<artifactId>`. Signed out: `303` to `/`, keeping exactly `open=<linkId>` through sign-in (`resumeTarget`), with nothing looked up first. No right, taken down or unknown: the same `404` as any unknown route. The address is on the cross-site hop list (`HOP_ADDRESSES`), without which a signed-in person coming from `speck.page` would look signed out (the session cookie is `SameSite=Strict`). `openMyPage` uses the rule of `readMyPageState` (view role, live page).
3. **"Sign in to change this"** in `state-example.ts`, the two MCP tool texts that teach saved data, and the RSVP page template (its Browse template is now version 2). Shown only when view only and the path is `/a/<linkId>`. `target="_top"`: the viewer's policy is `sandbox allow-scripts`, so `_blank` would be blocked, while a page may navigate its own window.
4. `workers/api/README.md`. The viewer's README and `workers/view/src` are unchanged.

**Out of scope, unchanged:** the direct link does not know a person is signed in (no cookie or credential on the viewer); who may write; the chat preview.

## Where the contract did not match the code

- **The `list` template saves nothing** (its ticks are written by the maker), and **neither does the quiz; the board only reads state** and never says "View only". So the only template that takes changes is RSVP; the others are unchanged, and the board's `version` was not touched. Criterion 1's browser test therefore uses a to-do list page written the way the tool text teaches, not the `list` template. Making the `list` template tickable would be new work.

## Decisions taken

- RSVP's line "Anyone with the link can see the answers." now reads "Everyone who can open this page can see the answers.": the form now also shows on a private page in the app, where the old words were wrong.
- A view grantee or Viewer gets `false`, as before.

## Acceptance criteria

1. Workers (`test/open-link.test.ts`): owner (private, and public with the setting off), edit grant, space Admin and Contributor read `true` and the write is saved; view grant and space Viewer read `false` and the write is refused. Browser (`signed-in-changes-react.test.mjs`): the owner ticks an item in the page view and it is there after a reload.
2. `workers/view/src` not changed; view project passes unchanged. The new browser test shows the direct link view only, signed in and out.
3. `test/open-link.test.ts` (page view, one 404 for all the no-right cases, only the link id kept when signed out, query ignored, hop) and `test/allow.test.ts` (after sign-in: exactly `open=<linkId>` to `/open/<linkId>`, nothing else).
4. `test/open-link.test.ts`: the state read says `true` while `/_api/pages` and `/_api/pages/<id>` say `false`; the browser test checks the stored setting stays off.
5. Browser test: from the sandboxed direct link the link reaches `/open/<linkId>` and lands in the page view, signed in at once and signed out after sign-in; the example and RSVP show it on a link and not in the app. The test answers `app.speck.page` with a refresh to the local app.
6. Below.

## Checks

- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`: pass.
- `npx vitest run --project workers`: 74 files, 1874 passed.
- `npx vitest run --project view`: 18 files, 475 passed.
- `npm run test:browser` (all): 41 files, 371 passed, 3 skipped (none in files this task adds or edits). The new file takes about 11 s.
- Not run: the `smoke` project and `scripts/*.test.sh` (nothing they cover changed). No smoke step was added for `/open/`.

## Existing assertions changed

All asserted that the app's own read says `false` to the owner, which scope 1 changes:

- `test/app-page-state.test.ts`: the owner's first read is `visitorsCanChange: true`.
- `test/app-templates.test.ts`: the owner's read of a private board copy, and of private or view-only RSVP copies, is `true` (guests are still refused).
- `browser-test/browse-react.test.mjs`: a private RSVP copy in the app shows its form, not "Answers are not being collected here."

## Worth knowing

- On a private or view-only RSVP page the owner in the app no longer sees "Answers are not being collected here"; guests on the link still cannot answer.
- "Sign in to change this" shows to every visitor of a view-only link, including people who will then get "There is nothing at this address." after signing in.
- Pages already published and copies keep their old text until revised. In the app they work without a revision; on their links they offer no sign-in link.
