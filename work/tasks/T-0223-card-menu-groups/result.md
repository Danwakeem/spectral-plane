# T-0223 result

## What changed
- `workers/api/app/src/components/page-card.tsx`: the card's ⋯ menu is built with `DropdownMenuGroup`, `DropdownMenuLabel` and `DropdownMenuSeparator`, like the page view's: on top, no label: Copy link (published pages); a group "Organize": Pin/Unpin, Move to…, Move to a space…; a group "Access": Sharing…, Make public…/Make private…, Let visitors change data… (the Access group, with its separator, is drawn only when the page is published and the person may share or change visibility); last, after a separator, the state action (Archive or Restore). Items, wording, icons, conditions and behaviour are as before. Menu width went from `w-44` to `w-52` so "Let visitors change data…" and the labels sit well.
- `workers/api/app/src/components/ui/dropdown-menu.tsx` (scope item 4, T-0218 note S-2): `DropdownMenuGroup` makes an id and sets `aria-labelledby` to it; `DropdownMenuLabel` inside a group takes that id. Every labelled group, in the card and in the page view, is now announced with its label. A group with no label points at nothing (ignored by browsers). The page view's menu itself is unchanged.

## Decisions
- Founder's scope change (2026-12-21): the "Comments" item is removed from the card menu, because the tile opens the page view. Checked: a published card's title is a stretched link to `/pages/<id>` in every place the card is drawn (it is one component; the link depends only on `page.state === "published"`, not on role, space or tab). An archived or removed card is not a link, so for those cards (only) the "Comments" item is kept, as the top item of the menu. The contract's "Organize" group has Pin/Unpin and Move first, as asked.
- Because the top part for a published page is now only "Copy link", it is a one-item group without label.

## What the menu shows (390 px, 2x, `/tmp/claude-0/s/646247094658/scratchpad/`)
- `t0223-public-pinned.png`: own public pinned page, Personal. Copy link | Organize: Unpin, Move to… | Access: Sharing…, Make private…, Let visitors change data… | Archive (red). All fit on screen without scrolling (menu 325 px high, no inner scroll).
- `t0223-private.png`: own private page. Copy link | Organize: Pin, Move to… | Access: Sharing…, Make public… | Archive. No visitors item, as before.
- `t0223-space-admin.png`: a page in a shared space (Studio) as its Admin. Copy link | Organize: Pin, Move to…, Move to a space… | Access: Sharing…, Make public… | Archive. 357 px high, fits.
- `t0223-archived.png`: archived page in Personal. Comments | Organize: Pin, Move to… | Restore. No Access group, no empty label, no doubled separator.
- Not screenshotted: grid vs list (one component, no variant), "Shared with me", a space as Contributor or Viewer, a removed page. Their menus follow from the same code and `can`: no Move to…/Move to a space…/Access items where `can` forbids them, and Organize always has Pin/Unpin, so no group is empty. I did not draw those in a browser.

## Tests changed (the Comments item left published cards' menus)
- `app-comments-react.test.mjs` (2 places): opened Comments through the card's menu; now clicks the card's title link (same page view asserted after). The archived-page test still presses "Comments" in the menu and is unchanged.
- `no-sideways-scroll-react.test.mjs` ("the commenting view"): same, now clicks the tile's title link.
- `spaces-react.test.mjs` (`menuOf`): waited for the "Comments" item to know the menu was open; now waits for "Copy link".
No assertion was removed.

## Checks
- `npm run check`: passes. `npm run lint:react`: passes. `npm run build:app`: passes.
- Browser tests (each run alone): app-react 12/12, folders-react 12/12, pins-react 7/7, bulk-react 7/7, spaces-react 2/2, page-invites-react 1/1, page-view-react 2/2, no-sideways-scroll-react 24/24, app-comments-react 12/12 (run because I changed it).
- Throwaway screenshot test deleted. No new automated test (appearance).

## Not verified
- Screen reader announcement itself was not tested with a reader; the `aria-labelledby`/id pairing was read back in the browser for the card's groups (each group's name resolved to "Organize"/"Access").
- The roles and tabs listed above as not screenshotted.
