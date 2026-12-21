# T-0222 result

## What changed
Only `workers/api/app/src/routes/page-comments.tsx`. `#comments-toggle` is now a plain `<button>` (the touch area, `max-md:min-h-10`, invisible) holding a `Badge` that is drawn exactly like the visibility tag: same variant rule (filled `secondary` when the page is public and the person manages it, `outline` otherwise), so the same padding, text size, corner shape (round; 2px in arcade through the existing `[data-slot=badge]` rule) and 12 px icon. Hover, focus ring and pressed state (`aria-expanded`: primary fill) are drawn on the Badge through `group-*` classes. Count, open/close and `aria-expanded` are unchanged.

I first tried the invisible strip as a `::before` on the Badge, but the existing tests (`app-comments-react`, `app-comment-write-react`) measure the button's own rect as 40 px on a phone, so the button itself had to stay 40 px tall; hence the button-around-badge shape.

## Measured (getBoundingClientRect, public page with one comment)
| Width / theme | Public tag | Comments tag | Comments button (touch area) | Bar |
| --- | --- | --- | --- | --- |
| 390, default light | 22 px | 22 px | 40 px | 53 px |
| 1280, default light | 22 px | 22 px | 22 px | 45 px |
| 390, arcade | 22 px | 22 px | 40 px | 53 px |
| 390, default dark | 22 px | 22 px | 40 px | 53 px |

Fill, radius (round; 2px in arcade), font size 12px, padding 2px 8px and icon width 12px are identical in all four. Bar heights are as before, since the button was already 40 px.

## Screenshots (2x, looked at)
`/tmp/claude-0/s/646247094658/scratchpad/t0222-390-default.png`, `t0222-1280-default.png`, `t0222-390-arcade.png`, `t0222-390-dark.png`, each with a `-open.png` (comments open). 390 default: two same-size lilac pills, Public and Comments (1). 1280: Public, version 1 and Comments (1) the same size in a row. Arcade: both boxy. Open state shows a dark primary fill.

## Checks
- `npm run check`, `npm run lint:react`, `npm run build:app`: clean.
- Browser tests: page-view-react 2/2, app-comments-react 12/12, app-comment-write-react 13/13, no-sideways-scroll-react 24/24 (no test changed).

## Scope item 3
The version tag is also 22 px (1280). At 390 it is hidden (sr-only). The "Can edit"/"Can view and comment" tag was not on a page I own, so not measured; it is the same outline Badge, unchanged.

## Not verified
Keyboard focus ring and hover appearance were not screenshotted. The Private (outline) variant of the visibility tag was measured only via code (same rule), not screenshot. The dark-theme screenshot of the open state was not inspected.
