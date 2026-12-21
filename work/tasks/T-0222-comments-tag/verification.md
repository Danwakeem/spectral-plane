---
task: T-0222
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: c76125a47fbd126054c6a00d463c0e844e5e8b9a
verdict: pass
---

# T-0222 verification

Change reviewed: `origin/main` (9ba1dee) `..c76125a`, the contract commit and one implementation commit. The only product file is `workers/api/app/src/routes/page-comments.tsx` (+14 −4). No test file changed.

## What I ran

| Command | Result |
| --- | --- |
| `npm run build:app` | builds (only the usual chunk-size warning) |
| `npm run check` | exit 0 (both tsc projects) |
| `npm run lint:react` | exit 0, 0 warnings |
| `npx vitest run --config vitest.browser.config.ts page-view-react app-comments-react app-comment-write-react no-sideways-scroll-react` | 4 files, 51 tests, all pass (54.8 s) |
| A grep of the diff for `useEffect\|useLayoutEffect\|useInsertionEffect\|setTimeout\|setInterval\|eslint-disable` | nothing in code (the only hit is the contract's own rule text) |
| A throwaway Playwright probe, not committed (`/tmp/spectral-plane/T-0222-review/probe.mjs`), against the local stack with a GitHub stand-in, 2x | see below |

The probe signed in as an owner and made two pages with one comment each: one private (the default for a new account) and one public (its `visibility` set to NULL in SQL). It measured the bar at 1280, 390 and 320 in the default theme and at 390 in Arcade, on both pages. On the public page at 390 it also checked hover, keyboard focus and the pressed state.

## Acceptance criteria

1. **Same height and look as the visibility tag.**

   | Page | Width / theme | Visibility tag | Comments tag | Comments button (touch area) | Bar | Rows |
   | --- | --- | --- | --- | --- | --- | --- |
   | Public | 1280 default | 22 | 22 | 110×22 | 45 | 1 |
   | Public | 390 default | 22 | 22 | 110×40 | 53 | 1 |
   | Public | 390 Arcade | 22 | 22 | 110×40 | 53 | 1 |
   | Public | 320 default | 22 | hidden | `display: none` | 53 | 1 |
   | Private | 1280 default | 22 | 22 | 110×22 | 45 | 1 |
   | Private | 390 default | 22 | 22 | 110×40 | 53 | 1 |
   | Private | 390 Arcade | 22 | 22 | 110×40 | 53 | 1 |
   | Private | 320 default | 22 | hidden | `display: none` | 53 | 1 |

   - In all six visible cases the two tags have the same computed background, border radius, font size (12px) and padding (2px 8px). Public is filled (secondary). Private is outline. Arcade has a 2px radius.
   - The rule that picks the variant, `manages && page.visibility !== "restricted" ? "secondary" : "outline"`, is the same one the version tag uses. It matches `VisibilityBadge`. For a person the page is shared with, it gives `outline`, like their role tag.
   - The document never scrolls sideways.
   - The implementer's eight screenshots (`/tmp/claude-0/s/646247094658/scratchpad/t0222-*.png`) look right. At 390 the two pills are the same size. At 1280, Public, version 1 and Comments (1) sit in one row at the same size. Arcade is boxy. In the open state, light and dark, the tag has the dark primary fill.
2. **Checks.** All pass (table above).

## The points I was asked to check

- **A real button with the count in its name.** `#comments-toggle` is a `<button type="button">`. `getByRole("button", { name: "Comments (1)" })` finds exactly one. The Badge inside it is a `<span>` (no `asChild`). The button contains no other button, link, input or `tabindex` element (count 0).
- **`aria-expanded`.** It is `"false"` on arrival. After Enter from the keyboard it is `"true"` and the sheet opens. The existing tests cover the close.
- **Keyboard focus is visible.** Tab reaches `#comments-toggle`. The button has `outline-none`. The Badge then gets the ring through `group-focus-visible:`: border `rgb(120,84,174)` and a 3px `ring/50` shadow. A scratch screenshot (`/tmp/spectral-plane/T-0222-review/focus-390.png`) shows the ring drawn around the visible pill.
   - The ring is never on an invisible 40 px box.
   - The ring fades in over the Badge's existing `transition-[color,box-shadow]`.
- **The pressed state is visible.** With the panel open, the tag's background is `rgb(102,74,155)` (primary), against the lilac Public tag (`pressed-390.png`).
- **Nothing else in the bar moved.** The button is 110 px wide, as T-0218's review measured (110×40 at 390). The badge padding and the 1px transparent border are the same as before. Bar heights are as in T-0218 (45 px wide, 53 px on a phone). The other items keep their classes.
- **Hidden at the tiny width.** `bar-tiny:hidden` is now on the button. At 320 it is `display: none`, and the Badge has no box.
- **FDN-027 and tests.** There are no effects, timers or suppressions, and no test was edited. The existing tests that measure the button as 40 px tall on a phone still pass.

## Findings

None blocking.

## Suggestions

1. On hover, the filled (public) tag turns to `accent` (`rgb(205,246,244)`, a teal), while the Public tag beside it does not react. The old outline tag did the same, so this is not a regression. With a filled tag the change of colour is more noticeable on a desktop. A `secondary/80` hover for the filled variant would read more like a lighter press. This is only a matter of taste.
2. The touch area is 40 px tall but only as wide as the tag (110 px), as before. That is fine for this stage.
3. The result's "Not verified" items (focus ring, Private variant) are now covered by this review's probe.
