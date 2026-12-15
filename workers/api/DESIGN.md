# Design guideline of app.speck.page

The pages of `app.ts` (home, sign-in, the question "Is this your account?" (T-0094), Your pages, Keys and agents, Account, the key shown once, the Allow page, the hop and message pages) share one look: the visual language of shadcn/ui's default neutral theme, written as plain CSS in `src/app-style.ts` and served at `/app.css` (T-0086). This is the app's guideline; the default look for published pages (`@speck/look`, R-0013) is a different, frozen thing and is not used here.

## Rules that do not bend

- **No script, no inline style, no outside file.** The policy is `default-src 'none'; style-src 'self'; …`. A page has no `style=` attribute, no `<style>` and no `<script>`; the sheet has no `url()`, `@import` or font file; fonts are the system stack. `test/app-design.test.ts` checks every page.
- **Colour that means something comes from a closed set of classes chosen in code** (`badge secondary`, `destructive-outline`, …), never from data. Every value from a person or an agent goes through `esc`, and is text only: never a class name, never CSS.
- Wording, forms, hidden fields and order of checks are not design. Restyling never changes what a form posts.
- Every button, in every size, is at least 40 px tall on a phone (under 40rem); at least 36 px otherwise.

## Tokens

Custom properties on `:root`, light by default and dark through `prefers-color-scheme`. Names are shadcn's: `--background`, `--foreground`, `--card`, `--card-foreground`, `--muted`, `--muted-foreground`, `--border`, `--input`, `--ring`, `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--destructive`, `--destructive-foreground`, plus ours: `--destructive-text` (destructive colour as text, lighter in dark mode) and `--field` (border of a text field, 3:1 against its card). Radius: `--radius-sm` 6px, `--radius-md` 8px (buttons, fields), `--radius-lg` 10px (alerts), `--radius-xl` 14px (cards). Borders are 1px. Type: `system-ui` stack; page title 24px/600, card title 16px/600, body 16px (14px in cards), `.note` 14px muted. Spacing in multiples of 4px (0.25rem): 8, 12, 16, 20, 24. Where shadcn's `muted-foreground` (#737373) fell under 4.5:1 on a tinted surface, ours is #666666.

Focus: every link, button and field shows a 2px `--ring` outline with a 2px offset (`:focus-visible`).

## Layout

- `<main>` alone (home, sign-in, Allow, messages) is one narrow card, 30rem.
- `main.medium` (46rem: Keys and agents, the key shown once) and `main.wide` (72rem: Your pages) have no card around the whole page; they start with the top bar. `html(…, layout)` chooses.
- `.grid` is a responsive grid of cards: one column on a phone, two or three on a wide screen. `.list` is a stack of row cards.

## Components and class names

| Component | Markup |
| --- | --- |
| Top bar | `.top` with `nav` (brand, three links: Your pages, Keys, Account, the current one `aria-current="page"`), `.who` (signed in as, Sign out as `ghost sm`) |
| Card | `.card` (also `.page`, `.key`), with `.card-header`, `.card-content`, `.card-footer`; `.facts` is a `dl` of label and value |
| Badge | `<span class="badge">` (default), `secondary`, `outline`, `destructive` |
| Alert | `<p class="ok">` default alert, `<p class="error">` destructive alert |
| Button | `button` or `a.button` (default); add a variant and a size: `secondary`, `outline`, `ghost`, `destructive`, `destructive-outline`, `link`; `sm` |
| Field | `<label>Name <input type="text"></label>`, in `.make` with its button |
| Code block | `pre` (selectable in one click); the first `pre` of a page is the key shown once, with a heavier border |
| Panel | `.panel`, a card around loose content (the make-a-key form, the empty list) |

## Which button

- **Default** (solid primary): the one thing the page is for: Continue with GitHub, Make a key, Allow, Continue.
- **Outline**: a safe action that sits next to another, or a second choice: Open, Put back, Deny, Older, Back to your keys.
- **Ghost**: chrome, such as Sign out.
- **Destructive-outline** (red text, neutral border): a destructive action that sits beside a safe one: Take down (beside Open).
- **Destructive** (solid red): a destructive action alone in its row: Revoke (a key or an agent).
- A destructive action is never the most prominent button beside a safe one. **Secondary** and **link** exist for completeness and are not used yet.
- A link that acts as a button is `a.button` with the same variant classes.

## Icons and logos (T-0090)

Nothing is drawn by hand. Every `<svg>` the app serves comes from `src/icons.ts`, inline (the policy allows no font and no file), and each entry names its source.

- **Interface icons come from Lucide**, version **1.91.0** (npm `lucide-static`, ISC licence; `external-link` and `log-out` derive from Feather, MIT). The module holds the shapes of each icon, copied unchanged from `icons/<name>.svg` of that package; `icon(name)` wraps them with Lucide's own attributes. The licence notices are in the header of `icons.ts`. Lucide is not a dependency and there is no build step: only the icons used are copied. In use: `external-link` (Open), `eye-off` (Take down), `undo-2` (Put back), `key-round` (Make a key, no keys yet), `ban` (Revoke), `log-out` (Sign out), `circle-check` and `circle-alert` (alerts), `bot` (empty states), `plus` (Add a way), `unlink` (Remove a way).
- **Colour and size:** an icon takes `currentColor` and is sized by `.icon` (1rem) in `/app.css`; beside text it is `aria-hidden`. A button keeps its words; there is no icon-only button. The icon never changes which variant a button is: Take down stays `destructive-outline`.
- **Brand marks come from the brand's own files**, on that brand's sign-in button and nowhere else: Google's "G" from the HTML button configurator at developers.google.com/identity/branding-guidelines (standard colours, 20 px, on Google's button colours: white or #131314, stroke #747775 or #8E918F, text #1F1F1F or #E3E3E3, 12 px padding, 10 px after the G); GitHub's Invertocat from brand.github.com/GitHub_Logos.zip (white on the dark button in light mode, black on the light button in dark mode, never stretched or tinted, clear space of at least a sixth of its width).
- **To add an icon:** take `icons/<name>.svg` from the same Lucide version (or name a newer version for the whole module and re-copy every icon), paste its inner elements into `LUCIDE` in `icons.ts`, use `icon("<name>")`, and add it to the list above. **To add a brand mark:** download the brand's own file from the brand's page, keep shape and colour, use it only on that brand's button, and say in `icons.ts` where it came from. Never draw one, never take one from memory, and never build SVG from a value a person, an agent or a provider sent.
- `test/app-design.test.ts` checks every `<svg>` on every page is one of the closed set, is `aria-hidden`, and that no `<use>`, `<image>` or `<foreignObject>` appears.

## Adding a page

Use `html(title, body, status, cookies, head, layout)`, put the top bar first on signed-in pages, build with the components above, and run `npx vitest run --project workers` (the no-inline-style test covers the new page if you add it to its list) and `npm run test:browser`. Take the screenshots again (light and dark, 390 and 1280 px wide) and look at them.

## The React app (T-0107, R-0018 §11.2)

`/next/…` is a second look, built in `workers/api/app/` (Tailwind and shadcn/ui, the founder-approved prototype). This file's rules above still describe the server-rendered pages; for the React screens:

- **Policy.** `style-src 'self' 'nonce-<fresh>'` for the shell: the nonce admits Radix's scroll-lock `<style>` and nothing else. No `style=` attribute, no `unsafe-inline`, no `data:` URL (`assetsInlineLimit: 0`), fonts self-hosted (`font-src 'self'`).
- **Type.** Titles in OpenMono (SIL OFL 1.1, from the `sst/opencode` repository; licence file beside the fonts), the brand in Pixelify Sans, body in Geist Variable.
- **Appearance.** Mode (System, Light, Dark) and Theme (Normal, Arcade) are kept in `localStorage` (`spectral-mode`, `spectral-theme`), read through `useSyncExternalStore`; `<html>` carries `dark` and `data-theme`. System follows the device. Storage that refuses is tolerated.
- **Contrast.** Text is at least 4.5:1 in every mode and theme, measured in Chromium (listed in `work/tasks/T-0107-app-shell-pages/result.md`). Buttons are at least 40 px tall on a phone.
- **Code.** No `useEffect` and no timers (FDN-027); components come from `npx shadcn add`, with only the `cn` import path changed.
- **Lists in a card (T-0111).** Access and Account show keys, agents and ways as a card with a title and a line of what it is for, then rows (`components/list-row.tsx`): a mark in a square, the name as text (never markup), a badge, a muted line of facts, and one outline action. A destructive action (Revoke, Remove) is a destructive-coloured outline button that asks first in an alert dialog (Cancel, then the verb). A change says what happened in one line above the first card (`role="status"`, or `role="alert"` in the destructive colour), in fixed words. A search box sits above the tabs on Pages: a plain GET form, an icon inside the field, Search, and Clear while a search is on; a search with no match says so in the card of an empty list.
