# T-0188 result

## Files changed
- `workers/api/app/src/lib/copy-link.ts` (new): `linkOf`, `copiedWords`, `copyLink` (copies inside the click; says how it went).
- `components/page-card.tsx`: a published page's title is always `<Link to=/pages/id>` (same tab); no `target=_blank`; new "Copy link" menu item (published pages only); new `onCopyLink` prop.
- `components/pinned-strip.tsx`: the tile title always links to `/pages/<id>`.
- `routes/pages.tsx`: passes `onCopyLink` using the list's existing notice (`say`).
- `routes/page-comments.tsx`: "Copy link" toolbar button (hidden on a phone), More-menu item, and a notice under the toolbar (`data-link-notice`, `role=status`, `alert` on refusal). The iframe block and the "version" span are untouched.
- `workers/api/README.md`: tile and page view lines.
- Tests: `app-react.test.mjs` (the main-path test: public card click opens the page view in the same tab, frame shows the page, Copy link in the page view and in the tile menu puts the public address on the clipboard), `pins-react.test.mjs`, `folders-react.test.mjs`, `browse-react.test.mjs`.

## Criteria
1. Title/picture of a public card opens `/pages/<id>` in the same tab; frame shows the page (browser test).
2. Pinned strip: same (`pins-react` checks href `/pages/…`, no target).
3. Public: copies `openUrl`, notice "Public link copied. Anyone with it can open the page." Private or shared with no `openUrl`: copies `<origin>/pages/<id>`, notice "Link copied. It opens only for people with access to this page." Refused: "The link could not be copied here. Select it and copy it yourself: <url>". The private branch is not covered by a browser test.
4. Tile menu item, list notice, no navigation (tested for public).
5. Offered only when `state === "published"`.
6. Tests changed to match (named above); one main-path test.
7. Order: last source change, `npm run build:app`, then the whole browser suite.

## Commands
- `npm run lint:react` clean; `npm run check` clean.
- `npx vitest run --project workers`: 58 files, 1518 tests passed.
- Final, after rebuilding the app: `npx vitest run --config vitest.browser.config.ts`: 35 files, 349 passed, 3 skipped.
- `visitors-react` failed in some earlier runs (2-3 tests, mark did not turn on); it passed in 3 of 4 runs alone on the base commit too (also failing once there), so it is flaky, not caused by this change. No `ERR_ADDRESS_IN_USE`. `app-comment-write-react` phone case passed.

## Not done
- No change to core, `/_api/`, Sharing, invite links, the frame, the iframe block, the Sharing… item.
- Shared-with-me cards (`SharedCard`) were not touched; they already open the page view.
- No browser test of the private branch or the refused-clipboard path.

## In the app's frame
Nothing differed that I noticed in the browser test (the public test page loads and shows its content in the frame). Public pages' own visitor-data saving inside the frame was not examined.
