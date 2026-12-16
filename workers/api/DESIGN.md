# Design guideline of app.speck.page

The server-rendered pages of `app.ts` (home, sign-in, the question "Is this your account?" (T-0094), the key shown once, the Allow page, the hop and message pages; since T-0113 Pages, Access and Account are React, see the last section) share one look: the visual language of shadcn/ui's default neutral theme, written as plain CSS in `src/app-style.ts` and served at `/app.css` (T-0086). This is the app's guideline; the default look for published pages (`@speck/look`, R-0013) is a different, frozen thing and is not used here.

## Rules that do not bend

- **No script, no inline style, no outside file.** The policy is `default-src 'none'; style-src 'self'; …`. A page has no `style=` attribute, no `<style>` and no `<script>`; the sheet has no `url()`, `@import` or font file; fonts are the system stack. `test/app-design.test.ts` checks every page.
- **Colour that means something comes from a closed set of classes chosen in code** (`destructive-outline`, `ok`, `error`, …), never from data. Every value from a person or an agent goes through `esc`, and is text only: never a class name, never CSS.
- Wording, forms, hidden fields and order of checks are not design. Restyling never changes what a form posts.
- Every button, in every size, is at least 40 px tall on a phone (under 40rem); at least 36 px otherwise.

## Tokens

Custom properties on `:root`, light by default and dark through `prefers-color-scheme`. Names are shadcn's: `--background`, `--foreground`, `--card`, `--card-foreground`, `--muted`, `--muted-foreground`, `--border`, `--input`, `--ring`, `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--destructive`, `--destructive-foreground`, plus ours: `--destructive-text` (destructive colour as text, lighter in dark mode) and `--field` (border of a text field, 3:1 against its card). Radius: `--radius-sm` 6px, `--radius-md` 8px (buttons, fields), `--radius-lg` 10px (alerts), `--radius-xl` 14px (cards). Borders are 1px. Type: `system-ui` stack; page title 24px/600, card title 16px/600, body 16px (14px in cards), `.note` 14px muted. Spacing in multiples of 4px (0.25rem): 8, 12, 16, 20, 24. Where shadcn's `muted-foreground` (#737373) fell under 4.5:1 on a tinted surface, ours is #666666.

Focus: every link, button and field shows a 2px `--ring` outline with a 2px offset (`:focus-visible`).

## Layout

- `<main>` alone (home, sign-in, Allow, messages) is one narrow card, 30rem.
- `main.medium` (46rem: the key shown once) has no card around the whole page; it starts with the top bar. `html(…, layout)` chooses between `narrow` and `medium` (T-0113 removed `wide`, with the grid it served).
- `.list` is a stack of row cards.

## Components and class names

| Component | Markup |
| --- | --- |
| Top bar | `.top` with `nav` (brand, three links: Pages, Access, Account, the current one `aria-current="page"`), `.who` (Sign out as `ghost sm`); only the key-shown-once page has it, the React screens have their own |
| Card | `.card`, with `.card-header`, `.card-content`, `.card-footer` |
| Alert | `<p class="ok">` default alert, `<p class="error">` destructive alert |
| Button | `button` or `a.button` (default); add a variant and a size: `secondary`, `outline`, `ghost`, `destructive`, `destructive-outline`, `link`; `sm` |
| Code block | `pre` (selectable in one click); the first `pre` of a page is the key shown once, with a heavier border |

## Which button

- **Default** (solid primary): the one thing the page is for: Continue with GitHub, Allow, Continue.
- **Outline**: a safe action that sits next to another, or a second choice: Deny, Back to Access.
- **Ghost**: chrome, such as Sign out.
- **Destructive-outline** (red text, neutral border) and **Destructive** (solid red): kept in the sheet for the same rule (never the most prominent beside a safe one); no server-rendered page uses them now.
- A destructive action is never the most prominent button beside a safe one. **Secondary** and **link** exist for completeness and are not used yet.
- A link that acts as a button is `a.button` with the same variant classes.

## Icons and logos (T-0090)

Nothing is drawn by hand. Every `<svg>` the app serves comes from `src/icons.ts`, inline (the policy allows no font and no file), and each entry names its source.

- **Interface icons come from Lucide**, version **1.91.0** (npm `lucide-static`, ISC licence; `external-link` and `log-out` derive from Feather, MIT). The module holds the shapes of each icon, copied unchanged from `icons/<name>.svg` of that package; `icon(name)` wraps them with Lucide's own attributes. The licence notices are in the header of `icons.ts`. Lucide is not a dependency and there is no build step: only the icons used are copied. In use (T-0113 removed the rest with the screens that used them): `log-out` (Sign out), `circle-check` and `circle-alert` (alerts), and `plus`, `bot` and `undo-2`, which stay because the comments interface (`page-preview.html`) copies them (`test/comments-look.test.ts` checks it does).
- **Colour and size:** an icon takes `currentColor` and is sized by `.icon` (1rem) in `/app.css`; beside text it is `aria-hidden`. A button keeps its words; there is no icon-only button. The icon never changes which variant a button is: Take down stays `destructive-outline`.
- **Brand marks come from the brand's own files**, on that brand's sign-in button and nowhere else: Google's "G" from the HTML button configurator at developers.google.com/identity/branding-guidelines (standard colours, 20 px, on Google's button colours: white or #131314, stroke #747775 or #8E918F, text #1F1F1F or #E3E3E3, 12 px padding, 10 px after the G); GitHub's Invertocat from brand.github.com/GitHub_Logos.zip (white on the dark button in light mode, black on the light button in dark mode, never stretched or tinted, clear space of at least a sixth of its width).
- **To add an icon:** take `icons/<name>.svg` from the same Lucide version (or name a newer version for the whole module and re-copy every icon), paste its inner elements into `LUCIDE` in `icons.ts`, use `icon("<name>")`, and add it to the list above. **To add a brand mark:** download the brand's own file from the brand's page, keep shape and colour, use it only on that brand's button, and say in `icons.ts` where it came from. Never draw one, never take one from memory, and never build SVG from a value a person, an agent or a provider sent.
- `test/app-design.test.ts` checks every `<svg>` on every page is one of the closed set, is `aria-hidden`, and that no `<use>`, `<image>` or `<foreignObject>` appears.

## Adding a page

Use `html(title, body, status, cookies, head, layout)` (it links the app's icon, below), put the top bar first on signed-in pages, build with the components above, and run `npx vitest run --project workers` (the no-inline-style test covers the new page if you add it to its list) and `npm run test:browser`. Take the screenshots again (light and dark, 390 and 1280 px wide) and look at them.

## The React app (T-0107, R-0018 §11.2; the main addresses since T-0113)

`/pages`, `/access` and `/account` are the app's look, built in `workers/api/app/` (Tailwind and shadcn/ui, the founder-approved prototype). This file's rules above describe the server-rendered pages that remain; for the React screens:

- **The icon (T-0113).** The planet of `docs/brand/prism-orbit.svg`, as `/favicon.svg` and a 16, 32 and 48 px `/favicon.ico`, both bytes in `src/favicon.ts`, linked by `html()` and by the shell (`ICON_LINKS`). They are served from the app's own address under `default-src 'none'`, so no policy directive is looser for them. The viewer's own icon is T-0112's.
- **The style sheet.** `/app.css` stays for the server-rendered pages and was trimmed to what they and the comments interface use (tokens, buttons, alerts, the top bar, `.list`, `pre`, `.note`, the icon and mark classes); the React screens do not load it.

- **Policy.** `style-src 'self' 'nonce-<fresh>'` for the shell: the nonce admits Radix's scroll-lock `<style>` and nothing else. No `style=` attribute, no `unsafe-inline`, no `data:` URL (`assetsInlineLimit: 0`), fonts self-hosted (`font-src 'self'`).
- **Type.** Titles in OpenMono (SIL OFL 1.1, from the `sst/opencode` repository; licence file beside the fonts), the brand in Pixelify Sans, body in Geist Variable.
- **Appearance.** Mode (System, Light, Dark) and Theme (Normal, Arcade) are kept in `localStorage` (`spectral-mode`, `spectral-theme`), read through `useSyncExternalStore`; `<html>` carries `dark` and `data-theme`. System follows the device. Storage that refuses is tolerated.
- **Contrast.** Text is at least 4.5:1 in every mode and theme, measured in Chromium (listed in `work/tasks/T-0107-app-shell-pages/result.md`). Buttons are at least 40 px tall on a phone.
- **Code.** No `useEffect` and no timers (FDN-027); components come from `npx shadcn add`, with only the `cn` import path changed.
- **Lists in a card (T-0111).** Access and Account show keys, agents and ways as a card with a title and a line of what it is for, then rows (`components/list-row.tsx`): a mark in a square, the name as text (never markup), a badge, a muted line of facts, and one outline action. A destructive action (Revoke, Remove) is a destructive-coloured outline button that asks first in an alert dialog (Cancel, then the verb). A change says what happened in one line above the first card (`role="status"`, or `role="alert"` in the destructive colour), in fixed words. A search box sits above the tabs on Pages: a plain GET form, an icon inside the field, Search, and Clear while a search is on; a search with no match says so in the card of an empty list.
- **Folders and drag and drop (T-0118).** On Pages, folders are cards before the pages of a place: no picture, a folder icon in a square, the name as text (cut with an ellipsis, never wider than the screen), a muted line ("2 folders · 3 pages" or "Empty"), a tick box, a grip button and a "..." menu (Rename, Move to..., Delete). A page card gains the same tick box and grip over its picture, and "Move to..." in its menu. The grip is a real button that a keyboard or a screen reader picks up (dnd-kit's keyboard sensor: Space, arrows to the next folder or step of the path, Space to drop, Escape to put back); a mouse or a finger takes the whole card (the mouse after 8 px of movement, a finger after a 250 ms press that stays still, so a swipe still scrolls). A place that takes a drop (a folder card, a step of the path above) shows a ring and a tint while a card is over it. A ticked item has the primary ring; the bar of ticked items is a card stuck to the bottom of the screen ("3 selected", Move to..., Clear). A folder dialog is the alert dialog: a name field with the refusal in destructive words under it, or (Move to...) the folder tree as indented ghost buttons, the current place marked "now here" and a folder being moved, with what is inside it, not offered. dnd-kit moves things by setting `element.style` from script, which `style-src 'self' 'nonce-...'` does not block (only `style=` attributes in markup and `unsafe-inline` are blocked); the policy is unchanged, and a browser test watches for any violation during a drag.

- **The commenting view's caption (T-0119, R-0019 §6.2).** A page drawn in the frame is the page's own markup, which can look like anything, ours included. So the frame always sits in a box of its own, with a 1 px border, and the words "Your page as published. Anything inside this box is the page's own." in muted text **outside** the frame, under it; nothing of ours is ever drawn over or inside it. Every text that comes from the page or a note (titles, snapshots, quotes, notes, names) is drawn as text in our own components, never as markup, and the frame gets no `style` of ours beyond classes.
- **Pinned pages (T-0130, T-0131).** At the top of Pages, above the folders and pages, on the top level and inside every folder (not in a search, not on Archived), a "Pinned" heading (a pin icon in the primary colour, the name, a muted count) and one row of compact tiles that scrolls sideways inside itself (`components/pinned-strip.tsx`). A tile is 11 to 12 rem wide: a 16:9 picture or the card's stand-in, the title on one line in the heading font at 13 px (a small lock before it for a private page), a muted 11 px "In <folder>" line for a page in a folder, and a ghost pin button in the picture's corner, always shown, in the primary colour with a tinted fill, 40 px at phone width. The border is the primary colour at 40%. A tile has no tick box and no drag handle. Each page card keeps a ghost pin button before the "..." menu: hidden until the card is hovered or focused where there is a hover (`.pin-button` in `app.css`), always there on touch, and always there while the page is pinned, when it is drawn in the primary colour with a tinted fill (the pin mark). Its name says what it does ("Pin <title>", "Unpin <title>") and `aria-pressed` says whether the page is pinned. "Pin" / "Unpin" is also the first item after Comments in the menu. At phone width it is 40 px like the other targets.
- **Writing in the commenting view (T-0121, R-0019 §6.2, §6.5).** The compose card sits at the top of the list on a wide screen ("Pinned to, as recorded on this version:" and the snapshot as a quote, Larger part, the note, a tick box "Copy a request for my agent" that is off, Save, Cancel); under 768 px the same card is the body of a bottom sheet (no corner close button: Cancel and Escape). While a note or a reply is being written the frame is replaced by a box of the same size that says the page is put away (a page cannot take typing it is not there to receive); the caption stays under it. The hint while picking sits above the frame with "Whole page" and Cancel. A refusal is a destructive-coloured alert in the core's words, inside the card or reply box it belongs to. What Copy request copied is shown in a bordered status in full, above both phone tabs, with the instruction to paste before clicking in the page. On a phone the tabs are two 40 px buttons in a muted rail (the chosen one raised); the frame is sized to the screen under the bar and tabs (`100dvh - 16rem`, at least 18rem) and scrolls inside its own box.
