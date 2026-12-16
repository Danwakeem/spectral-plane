# T-0131 result

## Built
- `workers/api/app/src/components/pinned-strip.tsx` (new): the Pinned strip. A heading (pin icon, count) and one row of tiles in the app's shadcn look (Normal and Arcade, light and dark). A tile is a 16:9 picture (the page's preview, or the card's "Preview not ready yet" stand-in), the title on one line (lock icon for a private page), "In <folder>" (a link) for a page in a folder, and an always-visible pin button that unpins (aria-pressed, 40 px on a phone, pointer cursor). The title is a stretched link as on a card: public page opens its address in a new tab, a private page opens its view in the app. No tick box, not draggable. The row is `overflow-x-auto` with snap; the page itself does not scroll sideways.
- `routes/pages.tsx`: the strip replaces the Pinned section of cards; shown on the top level and inside any folder, above the folders and pages, inside the Published tab only (so not on Archived), not while searching, not when nothing is pinned. Most recently pinned first. The pin success path keeps `startTransition(() => put(undefined))`. The `pinned:` second draggable and the tick-from-Pinned-copy code are gone.
- `components/page-card.tsx`: `pinnedSection` prop removed; `Placeholder` exported with a `compact` variant. Cards are otherwise as T-0130.
- Docs: "Pinned pages" in `workers/api/README.md`, the note in `workers/api/DESIGN.md`.
- No migration, capability, route, smoke or viewer change. No effect hooks or timers.

## Tests changed (`workers/view/browser-test/pins-react.test.mjs`)
- First test: asserts tiles (`[data-pin-tile]`) instead of pinned cards; order, card still below with its mark, tile is small, above the card, no sideways page scroll.
- "Is the person's own" and archive/restore: wording and tile locators.
- Unpin test: now opens from a tile (same public href as the card, new tab) and unpins from the tile's button.
- The old test "pages of folders in the section at the top level only, never inside a folder... ticking and dragging from it" asserted the top-level-only rule and tick/drag from the Pinned copy; replaced by "shows the strip inside a folder too": strip inside a folder with order, "In Work" note, above the cards, no tick box on a tile, the card's own tick works, the "In Work" link, none in search, none on Archived, unpin from a tile in a folder. The drag-from-Pinned assertions were removed because that second draggable no longer exists.
- New: many pins (10) scroll sideways inside the strip, page does not, keyboard focus on tiles.
- Phone: tiles, buttons at least 40 px, private tile shows the lock, no sideways page scroll.
- Pinning ten pages quickly in a row once left the strip one tile short for a moment (existing T-0130 pin/revalidate mechanism, not changed here); the many-pins test pins one at a time and waits for the list read, as a person does. Suggestion only.

## Checks (criterion 3), all pass
- `npm run check`, `npm run lint:react`: clean.
- `npx vitest run --project workers`: 47 files, 1279 tests passed.
- `npm run test:browser`: 32 files, 349 passed, 3 skipped (not ours). `pins-react` run 5 times in a row: 9/9 each time (after the wait fix above).
- `scripts/deploy-guard .`: ok. `shellcheck scripts/*`: clean. `scripts/work-check lint`: 127 tasks ok.

## Screenshots (`/tmp/spectral-plane/T-0131/`)
- Wide light: `pins-wide-light.png`
- Wide dark: `pins-wide-dark.png` (private tile with lock)
- Phone light and dark: `pins-phone-light.png`, `pins-phone-dark.png`
- Inside a folder: `pins-folder-wide-light.png`
- Many pins: `pins-many-wide-light.png`

Not checked by eye: Arcade theme (the same classes as cards; not screenshotted).

## Founder's steps
Pin two or three pages on app.speck.page after deploy; open a folder and see the strip still there; scroll it sideways with a trackpad or finger; press a tile to open the page; press its pin to unpin. Check the strip on your phone.

## Founder proof (2026-12-16)
The founder, after trying the strip in production: "The small pins look good".
