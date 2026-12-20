# Result: T-0202

## Before
- The Pinned strip tile always shows a pressed pin button (primary colour, filled) with its own heading above the strip; nothing weak there.
- A page card's pin button (`PinButton` in `page-card.tsx`, `.pin-button` in `app.css`) is hidden until hover only under `@media (hover: hover)`. On touch it is always shown, pinned or not: a pinned card differs from an unpinned one only by the icon's colour and light fill, which is hard to see. With hover, a pinned card's pin button is already forced visible (`aria-pressed="true"`), so desktop was not invisible.

## Changed
`workers/api/app/src/components/page-card.tsx` only (7 lines): a pinned card gets an outline `Badge` "Pinned" with a small filled pin icon, in the meta row beside Public/Private. It is `hidden` and turns `inline-flex` only under `@media (hover: none)`, so desktop is unchanged. It is plain text inside the card (not a button, no pointer target), so taps on the card, the pin button and the menu are unaffected. Its text is its accessible name; the icon is `aria-hidden`. The existing badge style gives Arcade square corners; both themes, light and dark, use the primary colour tokens.

Test: three lines added to the phone test in `pins-react.test.mjs` (touch context, 390 px): the pinned card shows "Pinned", the unpinned one has none.

## Screenshots (phone 390 px, touch, deviceScaleFactor 2; Beta pinned, Gamma not)
- Soft: /tmp/spectral-plane/T-0202/phone-touch-soft.png
- Arcade: /tmp/spectral-plane/T-0202/phone-touch-arcade.png
Both viewed: the mark is clear, quiet, matches the Public/Private tags (boxy in Arcade). Other `pins-*.png` files in the same folder (`soft/`, `arcade/`) are by-products of the test's own shots, at scale 1.

## Commands
- `npm run lint:react`: clean. `npm run check`: clean.
- `npm run build:app` after the last source change, then browser files: `pins-react` 7/7, `no-sideways-scroll-react` 23/23, `app-react` 12/12 (each passed first time).
- Screenshots came from temporary copies of the pins test (deleted, not committed).

## Limits
Dark mode was not screenshotted (same tokens). The strip tile is untouched. `workers` project not run (no capability changed).
