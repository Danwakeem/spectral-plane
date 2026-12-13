---
task: T-0064
author: worker
---

## Summary
`https://app.speck.page/pages` now lists the signed-in person's pages (title, made, updated, versions, shown or taken down; 50 a page, plain "Older" link), with Open, Take down and Put back.

- Core (`packages/core/src/capabilities.ts`): `listMyPages`, `takeDownMyPage`, `putBackMyPage`, a fourth caller kind "signed-in person" beside the key kinds. The session and the form token are checked there. The actions call the existing `takeDownArtifact` / `putBackArtifact` as `user:<account>`. `mayActOn` gains one clause: a principal with `house: true` (set only for a session whose GitHub number equals `HOUSE_GITHUB_ID`, never by `authenticate`) also acts on pages with no owner not made by `e2e`.
- Store: `listMine` (one query; returns the stored link id, for this list only), `NewArtifact.linkId`, migration `0009_link_id.sql` (add-only `links.link_id`, NULL for every page that exists today; old code inserts links without it, covered by the rollback test).
- Adapter (`workers/api/src/app.ts`): `GET /pages`, `POST /pages/take-down`, `POST /pages/put-back`. It parses, calls the core, renders. Exact `Origin`, form body, size bound, `__Host-session` cookie; result is a `303 /pages?done=<fixed word>` with a one-line sentence from a fixed table. `<meta name="referrer" content="same-origin">` stays on the page with forms.
- Open is a plain `<a rel="noreferrer">` to `VIEW_BASE/a/<id>`, only for a shown page with a stored link; older pages say the link was not kept. The id never appears in `/v1`, `/mcp`, `list_artifacts`, `get_artifact`, logs, redirects or error pages (tests).
- Docs: `workers/api/README.md` (new "My pages" section, routes table). Smoke: one step (a take-down with no session and no Origin is refused), with its failing case.

## Acceptance criteria
1. Browser test `workers/view/browser-test/my-pages.test.mjs`: sign in through the stand-in GitHub (Authorize page), an agent publishes with that account's personal key (made by the founder key), `/pages` lists it as plain text (a title full of markup stays text, no script runs) with "Shown."; Open (href equals the `viewUrl`, `rel=noreferrer`) reaches the page on the viewer.
2. Same file: Take down returns to `/pages?done=down` still signed in (same-origin form POST then same-site 303, Strict cookie sent, proved in Chromium), the list says "Taken down.", the viewer answers 404 for the link; Put back restores it (200).
3. Same file: the house account (GitHub number 1753824) sees the house page published with a house key, can take it down and put it back, and sees not the person's page; the first person never saw the house page; a second person sees nothing. e2e pages: `my-pages.test.ts` ("lists only the pages of their own account", the house test).
4. `workers/api/test/my-pages.test.ts`: a changed page id (another account's, a house page, e2e's, made-up, malformed, empty) gives one identical answer and changes nothing; so do a take-down number of another page, a stale number, a crafted cursor; wrong, missing, speck.page, look-alike Origins; missing, wrong or another session's token; no cookie; wrong body type; oversized body; GET with the form's fields. Browser: a form from another site carrying the real id and token gets 403 and changes nothing.
5. Existing tests pass (changes listed below). `/v1`, `/mcp`, `list_artifacts`, lookup, whoami, tools/list, the app's redirects and refusals and the console hold no link id (`my-pages.test.ts`); the API Worker's dev log in the browser test holds none.

Threat model lines, one test group each: not theirs (list, take down, put back, cursor, number); forged request (Origin, token, GET); the stored link only in the owner's list; title cannot inject markup or forge a link (all tags and hrefs in the page are checked; hrefs are only `https://speck.page/a/<26 chars>`); session gives no `/v1` `/mcp`, a key gives nothing in the app, suspended account sees and does nothing at once; the founder's take-down is not undone from the app, even after the owner takes the page down again.

## How to verify
```
scripts/deploy-guard && scripts/infra-guard
shellcheck scripts/*
npx tsc --noEmit -p .
npx vitest run --project workers     # 19 files, 645 tests pass (23 are new: my-pages.test.ts)
npx vitest run --project smoke       # 60 tests pass
npx vitest run --project view        # 11 files, 397 tests pass
npm run test:browser                 # 9 files, 77 tests pass (6 are new: my-pages.test.mjs)
scripts/work-check lint
```

## Existing tests and guards changed
- `workers/api/test/api.test.ts`, "link secrecy / returns viewUrl only from publish and stores only the link hash": it dumped every row of `artifacts`, `versions` and `links` and asserted the raw link id was in none. The contract (S9: A) now stores the id in `links.link_id`. The assertion is not weakened for any other column or table: it now reads `links` by its five old columns, and a new assertion says `link_id` holds the id. The HTTP and MCP response assertions and the R2 assertion are unchanged.
- `workers/api/test/rollback.test.ts`: the expected list of migration names gains `0009_link_id.sql`. The old-code publish/serve/clean-up tests still pass against the migrated schema.
- `workers/view/browser-test/stack.mjs`: with a GitHub stand-in the stack also knows a founder key (to make personal keys) and returns `query()` (a read of the local D1, to find the account id of the person who signed in). Stacks without a stand-in are unchanged.
- `scripts/smoke` and `workers/api/smoke-test/smoke.test.mjs`: one new step and its passing line and failing case. No guard changed.

## Limitations and follow-ups
- Pages published before this migration have no stored link: they show "the link to this page was not kept" and no Open (as the contract says). The founder's own existing pages are in that case.
- The `?done=founder` sentence is chosen from the core's refusal wording (a match on "person who runs the service"); if that message is reworded, the app falls back to the neutral "stale" sentence, not a wrong action. A better fix is a distinct error code from the core.
- When the owner takes a founder-taken-down page down again, the refusal of their later Put back reads as "stale" (the core's own wording rule looks only at the latest take-down); the list still says whose take-down is in force and offers no Put back.
- `sign-in.test.mjs` and `my-pages.test.mjs` each carry a copy of the stand-in GitHub (about 40 lines); I left the old test file untouched. A shared module is a cheap follow-up.
- Not run: nothing was sent to production, Cloudflare or GitHub; the post-deploy smoke against `speck.page` runs in CI after merge. Nothing was pushed.

## Proposals
- A distinct `ErrorCode` (or a `reason`) for "taken down by the founder" in `putBackArtifact`, so the app need not read a message.
