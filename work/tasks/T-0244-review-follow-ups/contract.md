---
id: T-0244
title: "Follow-ups from the reviews of T-0238, T-0240, T-0242 and T-0243"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

# T-0244: follow-ups from four reviews

## Objective

The independent reviews of T-0238 (rate limits), T-0240 (page templates), T-0242 (templates on Browse) and T-0243 (comparison side by side) each passed with suggestions worth taking. None blocked. This task takes them together, so each is small. Read each task's `verification.md` for the finding in the reviewer's words.

## Scope

Browse (T-0242):

1. The comparison card's preview draws the table as it is since T-0243: option columns, with each criterion's name as a full-width band above its row of values, one column marked. No column of names down the side.
2. Copying the RSVP into a shared space: the note must not mention a box that dialog does not have. Say what is true there: the copy starts private to the space, and answers need the page made public with visitors' changes on afterwards.
3. With a category chosen and a search that matches nothing in it, the empty line says so truthfully (nothing in this category matches) and offers to look in all categories as well as to clear the search.

Page templates (T-0240, T-0243):

4. Two parts of a page can no longer share an `id`: `ids()` in `packages/core/src/page-templates/html.ts` knows each template's fixed ids (`packing`, `todo`, `overview`, `key-points`, `chart`, `links`, `numbers`, `where-we-are` and any other) and gives a colliding section another id.
5. `list` and `quiz` do not scroll sideways on a phone with a 60-letter unbroken word.
6. Comparison: with four or five options at 390 px, a criterion name near the length limit stays readable inside the visible box while the table scrolls; the scrolling box can be reached and scrolled by keyboard (`tabindex="0"`, a role and a label).
7. Tests for the escaping the reviewer found untested: the control-character refusal, and each of the two link checks alone.

Rate limits (T-0238):

8. A test that the viewer's guess limiter applies on a connected domain (removing `guarded()` from the connected-domain route must fail a test).
9. A test for fail-open: a binding that throws or rejects must not refuse requests (API and viewer), and a test that a block ends after its window.
10. The viewer's 429 on `/s/…` carries the same `Access-Control-Allow-Origin` the other answers on that address carry, so a page's script sees a 429 and not a network error. No other header changes.

Out of scope: anything else in those reviews; new features; schema or migration changes; the look of any template beyond items 5 and 6.

## Acceptance criteria

1. Each of the ten items is done and is checked by a test where the item is a rule (4, 5 by a width check in an existing browser or render test if one fits, 7, 8, 9, 10) or by a screenshot the worker has looked at where it is appearance (1, 2, 3, 6).
2. The other eight templates' example pages render byte-identically to main, except where items 4 or 5 deliberately change `list` and `quiz` CSS.
3. Nothing a page or the viewer served before is served differently, except the one header in item 10.
4. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers, view and smoke projects and the `browse-react` browser test pass. No test is skipped or weakened.

## Threat model

- The viewer's 429 header (item 10) changes what the public viewer serves: only the header the other `/s/` answers already carry is added, and only on that address; the fixed security header set is otherwise untouched.
- Items 8 and 9 add tests only. If a test shows the limiter or fail-open does not behave as T-0238 states, stop and report rather than change limiter behaviour here.
- Item 4 changes generated ids only; content still never reaches markup, style or a link unescaped, and the existing injection tests pass unchanged.

## Budget / stopping condition

Stop and report if any item needs a schema change, a migration, a new binding, or a change to limiter behaviour or authorization.

Review rounds: 1
