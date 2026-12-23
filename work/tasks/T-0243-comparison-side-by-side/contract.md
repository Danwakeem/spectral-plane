---
id: T-0243
title: "The comparison template shows its options side by side on a phone"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

# T-0243: the comparison template side by side on a phone

## Objective

The founder (2026-12-23), on the T-0240 screenshots: "Make the comparison side by side on a phone too". Today, at phone width, the `comparison` page template (`packages/core/src/page-templates/comparison.ts`) stacks each criterion as its own block with one line per option ("City bike: $450", "E-bike (pick): $1,600", …), so the options cannot be compared across.

## Scope

In scope: the markup and CSS of the `comparison` template only, and its tests.

- At every width, phone included, the options are columns and the criteria are rows: one real `<table>` with the option names as column headers.
- On a phone the columns must stay readable: put each criterion's name on its own full-width line above its row of values (not as a first column that takes a third of the width), so two or three options share the whole width. With more options than fit (four or more at 390 px), the table scrolls sideways inside its own box, with the page itself never scrolling sideways; a long unbroken word wraps.
- The recommended option's column is marked (the template's accent, and the word, not colour alone), in the header and down the column.
- It stays a table for a screen reader: column headers with `scope="col"`, the criterion as a row header. Light and dark both right.

Out of scope: the schema, the validator, the edit function, the other eight templates, the header art.

## Acceptance criteria

1. At 390 px wide, the example comparison (three options, three criteria) shows the three options side by side for every criterion, with nothing cut off and no sideways scroll of the page.
2. With five options the table scrolls sideways inside its box and the page does not; with two options the columns use the width.
3. The recommended option is recognisable without colour.
4. Content is still escaped: the existing injection tests for the template pass unchanged, and no content reaches a `style` attribute.
5. `npm run check`, `scripts/deploy-guard` and `npx vitest run --project workers` pass; a test that asserted the old markup is updated only where the markup deliberately changed.
6. Phone screenshots (390 px wide, light and dark, three options; light with two and with five) are in the scratchpad folder the brief names, and the worker has looked at each.

## Budget / stopping condition

Stop and report if this needs a schema change or touches another template.

Review rounds: 1
