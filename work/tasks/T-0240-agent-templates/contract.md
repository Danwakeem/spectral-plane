---
id: T-0240
title: "In-app agent B1: page templates as a schema plus a renderer"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
The founder decided (2026-12-23) to build an agent inside the app that makes pages (R-0028, on branch `clanker/practical-clarke-it48ap` / PR #293 if not yet on main: read its §5). FDN-114: "templates only" at first, and in the founder's words "we should come up with quite a few template scenarios so people don't just hit a wall immediately … a paged RSVP for some kind of party, … a page to plan a trip with somebody, putting like a calendar with some events …. A page to do a silly quiz, a page to explain something. A page to visually show a plan, like a higher plan for something, and how a pull request fits into that context." This is the founder's go-ahead for the templates named below. A weak, free model must be able to succeed: it fills in a template's data as JSON, and our code checks the data and writes the HTML. This build is that machinery and the first set of templates. Nothing calls it yet (the agent comes later), so nothing a person sees changes.

## Scope
1. **The shape** (`packages/core/src/page-templates/`, kept apart from the existing copyable `templates/`, which is unchanged): each template is an id, a title, one sentence saying when to use it (written for a model choosing among them), a JSON Schema for its data that a small model can fill (flat where possible, few required fields, short enums, limits on counts and lengths, an example), a validator that returns plain-worded errors a model can act on in one retry, and a pure renderer `data → HTML`. No dependency added unless it is tiny and needed: say why (AP-003).
2. **The renderer** escapes every string; never writes a value into a script, a style, an attribute that takes a URL or an event handler; allows links only as `https:` or `mailto:` addresses, checked; uses the default look (`packages/core/src/look.ts`: the stylesheet line, `data-look` blocks, semantic HTML) and gives each major part a short meaningful `id` (comments pin to them); works with no script unless the template needs one (the quiz), and then the script is ours, fixed, and reads its data from an escaped JSON block, never from inline interpolation. Output stays inside the size limits of `publishArtifact`.
3. **The templates** (nine): `rsvp` (an event with date, place and details, and a way to answer), `trip` (a trip plan: days with events, places, who, a packing or to-do list), `calendar` (events over dates, shown as a month or agenda), `quiz` (questions with choices, a score and a result at the end), `explainer` (explain something: sections, steps, a key-points box, an optional simple chart from numbers), `plan` (a higher plan as stages and items, with one item marked "you are here", for showing how a pull request or a task fits the whole), `summary` (a short report: headline, numbers as `stats`, sections), `comparison` (options against criteria, with a recommendation), `list` (a checklist or ranked list). Each looks good on a phone and in dark mode with the default look.
4. **Visitors answering** (`rsvp`, and scores in `quiz`): a page made by the agent is private (FDN-113), and a private page has no page state, so say in `result.md` how `rsvp` works when private (shows the event and tells the owner that answers need the page made public with visitors' changes on) and when public with changes on (answers saved in page state through the documented `/s/` script: see `packages/core/src/state-example.ts` and the board template for the pattern, including `visitorsCanChange`). The quiz needs no saved state.
5. **Edits as data:** a function that applies a small change to a template's data (set a field, add, change or remove an item by index) and re-validates, so "change the date" is a data edit, not a rewrite.
6. **Exports** from `packages/core/src/index.ts`; `workers/api/README.md` gets a short section. No HTTP route, MCP tool, migration or app screen in this build.
7. **Tests** (workers project): each template's example validates and renders; hostile strings in every string field come out escaped (a `<script>`, an attribute break-out, a `javascript:` link, a `</script>` inside quiz data); bad data gives an error a model can act on; the edit function; sizes. Appearance gets no automated test: instead write each template's example render to `/tmp/spectral-plane/T-0240/renders/<id>.html` and take a phone-width screenshot of each with the pre-installed Playwright (served from a local static server with the look stylesheet available; do not call production), saved as `/tmp/spectral-plane/T-0240/renders/<id>.png`, for the founder to look at.

## Constraints
No `setTimeout`/`setInterval` in product code (a page's own script included: wait for the event). No new binding, migration or charge. Do not change the existing `templates/` or `copyTemplate`. No governance files.

## Acceptance criteria
- Scope 1 to 5 hold, each shown by a test that fails without the change; nine templates with an example each.
- `npm run check`, `scripts/deploy-guard`, `npx vitest run --project workers` pass.
- Nine screenshots exist and are listed in `result.md`.

## Budget / stopping condition
Large: commit a checkpoint after the shape and three templates. Stop and report if a template cannot be made safe as data plus renderer.

Review rounds: 0
