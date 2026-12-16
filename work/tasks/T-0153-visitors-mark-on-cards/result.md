# T-0153 result

## What changed
- `workers/api/app/src/components/page-card.tsx`: `VisitorsButton` beside the pin on public, published cards (`.pin-button`, 40 px at phone width). View only: muted `PencilOff`, hidden until hover/focus on hover devices, always on touch. Visitors can change data: `Pencil` in the primary colour with tinted fill, always shown, `aria-pressed="true"`. Names as in the contract. It calls the existing `onVisitors`, so it does what the menu item does (dialog to allow, at once to stop). Private and archived cards have none. Menu items unchanged.
- `workers/api/app/src/components/pinned-strip.tsx`: a small `Pencil` mark (an image, not a button) on a tile whose public page lets visitors change data.
- `workers/api/DESIGN.md`: one paragraph after the pins paragraph.
- `workers/view/browser-test/visitors-react.test.mjs`: the main-path test reads the mark off, turns on via the menu, reads it on, uses the mark to turn off; the private step checks no mark.
- No new route, capability or request shape.

## Verification
- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/work-check lint`: pass.
- Browser files: visitors-react 4/4, pins-react 9/9, folders-react 12/12, no-sideways-scroll-react 42/42. No timeouts.
- Screenshots (deviceScaleFactor 2): `/tmp/claude-0/s/723811970401/scratchpad/t0153/` pages-390-light/dark, pages-1180-light/dark, pinned-1180-light.

## Notes
- The screenshots came from a throwaway browser test file, deleted and not committed.

## After review (executive)
- The browser test now also turns the setting on through the mark (the press opens the confirmation), as the reviewer suggested.
- Left as suggestions: the mark ignores `busy` as the pin button does (the request is idempotent); the tile mark's label is read as part of the tile's link name; "<title>'s" reads oddly for a title ending in "s".

## Founder proof (2026-12-16)
- The founder saw the mark in production: "The icon looks good."
