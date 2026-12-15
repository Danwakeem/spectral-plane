# Design guideline of app.speck.page

The pages of `app.ts` (home, sign-in, Your pages, Keys and agents, Account, the key shown once, the Allow page, the hop and message pages) share one look: the visual language of shadcn/ui's default neutral theme, written as plain CSS in `src/app-style.ts` and served at `/app.css` (T-0086). This is the app's guideline; the default look for published pages (`@speck/look`, R-0013) is a different, frozen thing and is not used here.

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

- **Default** (solid primary): the one thing the page is for: Sign in with GitHub, Make a key, Allow, Continue.
- **Outline**: a safe action that sits next to another, or a second choice: Open, Put back, Deny, Older, Back to your keys.
- **Ghost**: chrome, such as Sign out.
- **Destructive-outline** (red text, neutral border): a destructive action that sits beside a safe one: Take down (beside Open).
- **Destructive** (solid red): a destructive action alone in its row: Revoke (a key or an agent).
- A destructive action is never the most prominent button beside a safe one. **Secondary** and **link** exist for completeness and are not used yet.
- A link that acts as a button is `a.button` with the same variant classes.

## Adding a page

Use `html(title, body, status, cookies, head, layout)`, put the top bar first on signed-in pages, build with the components above, and run `npx vitest run --project workers` (the no-inline-style test covers the new page if you add it to its list) and `npm run test:browser`. Take the screenshots again (light and dark, 390 and 1280 px wide) and look at them.
