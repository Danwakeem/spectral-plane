---
id: T-0086
title: The pages of app.speck.page look designed, each page of yours is a card
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-012, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-15: the management pages "don't look great and are very plain. I would like it if each site was a card with all the information on it and buttons using the shadcn design guide." Give every page that `workers/api/src/app.ts` serves on `app.speck.page` (home and sign-in, Your pages, Keys and agents, the key shown once, the Allow page, the hop and message pages) one consistent, designed look in the visual language of shadcn/ui, and show each of the person's pages as a card.

There is no written design guideline for the app today (the default look, R-0013, is for published pages and is frozen; do not reuse or change it). This task writes the app's guideline down as it builds it.

Start from `workers/api/src/app.ts` (`STYLE`, `pageRow`, `top`, `keyRow`, `agentRow`, `shownKey`, the Allow page, `SECURITY_HEADERS`), the `MyPage`, `MyKey` and `MyAgent` shapes in `packages/core`, `workers/api/README.md` on the app's pages, and the browser tests `my-pages`, `keys`, `agents`, `allow` and `sign-in` in `workers/view/browser-test/`.

## Scope
- **The visual language of shadcn/ui, in plain CSS** served from `/app.css` as today. Not the library: no React, no Tailwind, no build step, no script, no font, icon or file from another site (AP-012; the runtime framework is still an open question, so this task does not choose one). Take from shadcn's default (neutral) theme: the colour tokens as CSS custom properties (background, foreground, card, muted, muted-foreground, border, input, ring, primary, secondary, destructive), light and dark through `prefers-color-scheme`; the radius scale; 1px borders; the system font stack at shadcn's sizes and weights; visible focus rings; the spacing rhythm.
- **Buttons** in shadcn's variants: default (primary), secondary, outline, ghost, destructive, and a link style; one small size. Take down, Revoke and Deny use destructive or outline as shadcn would (a destructive action is never the most prominent default button next to a safe one); Open, Put back, Make a key, Allow and Sign in use default or outline. A link that acts as a button looks like one.
- **Your pages: one card per page** (card, header, content, footer as shadcn lays them out) holding everything the list knows: the title; a status badge (Shown, Taken down, Taken down by the person who runs the service) in shadcn's badge variants; made, updated, number of versions; the note when the link was not kept; and the actions in the card's footer. If `MyPage` already carries anything else worth showing, show it; do not add fields to the capability or the store. Cards sit in a responsive grid: one column on a phone, two or three on a wide screen; the page's width grows to suit (today's 34rem column is too narrow for cards). The "Older" link becomes an outline button.
- **Keys and agents** in the same language: each key and each allowed agent a row or card with a badge (In use, Revoked) and its button; the make-a-key form with a shadcn-style input and label; the key shown once in a clear, copyable block with its warning as an alert.
- **Header and messages:** the signed-in header as a simple top bar (name of the service, the two links with the current one marked, who is signed in, Sign out as a ghost or outline button); the `done=` messages as shadcn alerts (default and destructive).
- **The Allow page and sign-in** restyled with the same tokens and buttons, with not one word, field, order of checks or behaviour changed: the Allow page's wording and what it leads with are security decisions already reviewed.
- **Write the guideline:** a short `workers/api/DESIGN.md` (tokens, the components and their class names, when to use which button variant, the rule that app pages carry no script and no outside file) and point to it from `workers/api/README.md`. Keep the README accurate.
- **Screenshots:** light and dark, phone (390 wide) and desktop (1280 wide), of Your pages (with a shown page, a taken-down page and a page taken down by the founder), Keys and agents, the key shown once, the Allow page and the signed-out home, saved under `work/tasks/T-0086-app-pages-design/screenshots/` at deviceScaleFactor 2. The founder judges the look from these.
- Out: any change to what a form posts, to routes, cookies, checks, redirects, headers or the content security policy; any new field, capability or query; preview thumbnails of pages; search, sorting or filters; React or any framework; the viewer (`workers/view/src`), the looks under `/_sdk/`, `scripts/smoke` steps (unless a step reads markup this task changes, then keep it passing with the smallest edit), `.github/`, governance files.

## Threat model
- The app's pages are where publish keys are made and shown and where take-down and Allow are pressed. Every form keeps its method, action, hidden fields (`csrf`, ids) and button semantics; every value that is escaped today is escaped in the new markup (`esc`), including inside attributes; untrusted text (page titles, key names, agent names) can never become markup, a class name or CSS.
- `SECURITY_HEADERS` and the policy `default-src 'none'; style-src 'self'; …` do not change: no inline style attribute, no `<style>` element, no script, no image or font from anywhere. Status that needs colour gets a class from a closed set chosen in code, never from data.
- The key is still shown exactly once, on a `no-store` page, never in a URL or an attribute other than where it is today.
- Clickjacking and form protections (frame-ancestors, exact Origin, 2 KB bodies) are untouched; a destructive button cannot be confused with or overlap a safe one at 390 px wide; nothing is hidden with CSS that the person needs to see before pressing Allow or Take down.
- Long or hostile titles and names (very long words, right-to-left marks, emoji) do not break a card or push its buttons out of reach.

## Acceptance criteria
1. Signed in with several pages, `/pages` shows one card per page with title, status badge, made, updated, versions and its actions; Take down, Put back and Open work exactly as before from the card (browser test, Chromium).
2. `/keys` (with the agents section), the key-shown page, the Allow page, the home page and the message pages all use the same tokens and button variants, in light and dark; making a key, revoking a key, revoking an agent, Allow and Deny work exactly as before.
3. The response headers of every app page are byte-identical to before this change, and no page contains a `style=` attribute, a `<style>` or a `<script>` (a test asserts this over every page the app serves).
4. At 390 px wide nothing scrolls sideways and every button is at least 40 px tall; at 1280 px the cards form a grid; a 300-character title without spaces stays inside its card (browser test).
5. Text and buttons meet WCAG AA contrast in both colour schemes (state the pairs and ratios in the result), and focus is visible on every button, link and field.
6. `npx tsc --noEmit -p .`, the workers project, `npm run test:browser`, the smoke project and `scripts/work-check lint` pass with no existing assertion weakened (an assertion on old markup or wording may be moved to the new markup, and the result lists each one); `workers/api/DESIGN.md` exists and the screenshots are in the task folder. After merge: the deploy's smoke passes, and the founder looks at the live pages.

## Budget / stopping condition
About 200 tool steps. Stop and report rather than widen: if the look cannot be reached without a script, an inline style or a change to the content security policy; if a card needs data `MyPage` does not carry; or if an existing security test can only pass by weakening it.
Review rounds: 1
