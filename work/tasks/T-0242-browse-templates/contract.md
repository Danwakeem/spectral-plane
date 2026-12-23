---
id: T-0242
title: "The nine page templates on the Browse screen"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0242: the nine page templates on the Browse screen

## Objective

The founder (2026-12-23), after seeing the nine page templates built for the in-app assistant (T-0240): "Could we include those templates on the browse page?" Today the app's Browse screen lists the curated `TEMPLATES` (`packages/core/src/templates/`, one entry: the board), and a signed-in person copies one to get a page of their own (`listTemplates`, `copyTemplate` in `capabilities.ts`, T-0152). Add the nine page templates (`packages/core/src/page-templates/`: rsvp, trip, calendar, quiz, explainer, plan, summary, comparison, list) to that list, each as a ready page with example content, so a person can copy one without any assistant.

## Scope

In scope:

- One `TEMPLATES` entry per page template, built from the page template's own renderer and a piece of example content kept in core (reuse the example content the T-0240 tests or renders use if it is in the repository; otherwise write short, friendly examples like "Mara's 30th birthday", "Weekend in Lisbon"). The html is produced by `renderPageTemplate`, not copied by hand, so a template and its Browse copy cannot drift (AP-003).
- `rsvp` needs its starting state slots: give the entry the slots `renderPageTemplate` says the page needs, through the existing `slotsAt` path of `copyTemplate`. Check what the copy flow already offers for "public" and "visitors can change data" and make sure a person who copies the RSVP is told, in the existing wording or one added line, that answers need a public page with visitors' changes on. Do not change who may turn that setting on.
- The Browse screen (React app, `workers/api/app/`): it must stay usable with ten entries. Keep the existing card design; add only what ten entries need (for example a title and one-line description per card in a grid). No new screen, no preview images unless the screen already has them for the board.
- `workers/api/README.md` and any doc that lists the templates.

Out of scope: the in-app assistant, editing a copied page's content in the app, new routes or MCP tools (an agent still cannot use these capabilities), new capabilities, any change to `checkPageTemplateData` or the nine templates' look.

## Acceptance criteria

1. Signed in, the Browse screen lists the board and the nine page templates, each with a title and a one-line description in plain words.
2. Copying any of the nine makes an ordinary page owned by the person (or the chosen space, as today), with the template's example content, that opens in the app and, when public, on the viewer, looking as the T-0240 renders do.
3. A copied RSVP that is public with visitors' changes on takes an answer and shows it; copied private, or with the setting off, it shows its view-only wording and nothing breaks.
4. Every copied page passes the checks any published page passes (`htmlBytesOf`), and the existing limits on pages, writes and storage apply as for the board.
5. The board template and everything else on Browse work as before.
6. Tests: the rules in the workers project (the list has ten entries; each of the nine copies and its html equals the renderer's output for its example content; the rsvp copy has its slots). One browser test of the main path is enough: Browse shows the new entries and copying one opens the new page. If the existing Browse browser test can be extended instead of adding one, extend it. `npm run lint:react` passes (no `useEffect`, no timers).

## Added by the founder (2026-12-23): categories and search

- Every curated template has one category, kept in core beside its title and description and returned by `listTemplates` (`ListedTemplate` gains `category`). Use a short fixed list, in this order: "Events" (rsvp, calendar), "Planning" (trip, plan, list, the board), "Explain and share" (explainer, summary, comparison), "Fun" (quiz). A category is one of these fixed words, never free text from a template.
- The Browse screen shows the templates grouped under their category headings, with a row of category filters ("All" first) and a search box that narrows the list as the person types, matching title, description and category, case-insensitively. With no match it says so in one line and offers to clear the search. Filtering and search happen in the browser over the list already loaded: no new route, no request per keystroke.
- No `useEffect` and no timers (FDN-027): the filter is derived during render from the search text and the chosen category. The search box has a label a screen reader reads; the filters are buttons that say which one is chosen (`aria-pressed`).
- Acceptance: (7) Browse shows the four category headings with the right templates under each; (8) choosing a category shows only its templates; (9) typing "trip" leaves the trip plan, and typing something that matches nothing shows the empty line; (10) the one browser test covers typing a search and copying the result; the workers test covers `category` in the list.

## Added by the founder (2026-12-23): a small preview on each card

- Each of the nine cards shows a small drawn preview of its page in the card's picture area, in the style of the board's existing one: simple shapes in the app's own colours that show the page's layout at a glance (for example: rsvp, a title, a details box and three choice circles with a button; trip, a day-by-day timeline with dots; calendar, a month grid with a few marked days; quiz, a question with three option rows; explainer, a heading, text lines and a small bar chart; plan, stages with a "you are here" marker and a progress bar; summary, three number tiles and text lines; comparison, a three-column table with one marked column; list, ticked and unticked rows with a progress bar).
- The previews are components in the React app keyed by template id (as the board's is), decorative (`aria-hidden`), with no text from any template in them, working in every app theme (light, dark, arcade) through the app's colour tokens, and readable at the card's size on a phone and on a desktop. A template with no preview of its own falls back to the icon.
- No iframe, no screenshot, no image file, no request: nothing loads. No `useEffect`, no timers.
- Acceptance (11): every one of the ten cards shows a preview that is recognisably its own page's layout, on phone and desktop, in light and dark.

## Budget / stopping condition

Stop and report, without building, if adding the entries needs a new capability, a migration, a change to the copy flow's authorization, or more than about 15 s of extra browser-test time.

Review rounds: 1
