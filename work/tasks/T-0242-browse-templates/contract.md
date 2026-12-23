---
id: T-0242
title: "The nine page templates on the Browse screen"
status: ready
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

## Budget / stopping condition

Stop and report, without building, if adding the entries needs a new capability, a migration, a change to the copy flow's authorization, or more than about 15 s of extra browser-test time.

Review rounds: 1
