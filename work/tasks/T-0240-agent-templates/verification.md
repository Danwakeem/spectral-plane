---
task: T-0240
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: c271de875d2d8cc95f991488622ab569af017b7f
verdict: pass
---

# T-0240 verification

## Blocking findings

None.

## Suggestions

1. **Two parts of a page can get the same `id`.** `ids()` in `html.ts` avoids repeats only among the ids it makes itself; it does not know the fixed ones (`packing`, `todo`, `overview`, `key-points`, `chart`, `links`, `numbers`, `where-we-are`). To see it: an `explainer` with key points, a chart and links whose sections are headed "Key points", "Chart" and "Links"; a `summary` with a section "Numbers" or "Links"; a `trip` with an undated day "Packing" and a packing list; a `plan` with a stage "Where we are". Not blocking: such a page still publishes, and the comment library ignores an id that is not unique and falls back to other anchors, so a comment is not put on the wrong part by it. The contract wants ids for comments, though, so this is worth fixing: reserve each template's fixed ids.
2. **Very long unbroken words make `list` and `quiz` scroll sideways on a phone.** A 60-letter word in an item's text and note (`list`), or in a question and a choice (`quiz`), made the page about 680 px wider than a 390 px screen. The other seven held. `overflow-wrap:anywhere` on the item text and on the fieldset would do it.
3. **A `mailto:` link shows only the address**, not what follows `?`, so `mailto:a@b?cc=x@y` hides the copy recipient. Either show it or refuse a query on `mailto:`.
4. **Three changes to the safety code are not caught by the tests**: dropping the `'` escape (harmless today, since every attribute uses double quotes), dropping the control-character refusal, and loosening either one of the two link checks alone (the other still holds; loosening both is caught).
5. `result.md` gives 69 files and 1749 tests; after the rebase it is 70 and 1792.

## What was checked

**Criteria.** Scope 1 to 6 hold. Nine templates, each with an example that validates, renders and publishes. Edits work and are checked again. The change outside `page-templates/` is one export line, the README section and the new test file: no route, tool, binding or migration, and `templates/` is untouched. All nine screenshots exist and are listed in `result.md` (18 with dark, plus three of the scripts in use).

**Injection.** A scratch script put 27 hostile strings into every string field of every template at once, with 4 hostile links (tags, quote break-outs, `</title>`, `</style>`, `</script>`, comments, CSS, encoded markup, `${}`, direction marks), and loaded each accepted page in Chromium: 679 pages. In every one the elements, attribute names, classes, inline styles and style sheets were the same as with harmless text, no script ran, and no link was anything but `https:`, `mailto:` or an in-page `#`. The publish check on platform file names (`sdkRefusal`) refused none of them. The remaining combinations were refused by the validator, mostly for a link with spaces in it. Wrong types, unknown fields, `__proto__`, a million-character string and 100,000-item lists gave errors, not crashes (only a BigInt throws, which JSON cannot carry). The art and accent are looked up by a constant in each template, never by data.

**Page scripts**, run in Chromium against both real Workers in local workerd, with the viewer's real headers:

- `rsvp`: with no slots, and with slots but view-only, there is no form and the reason is shown. With visitors' changes on: an empty answer is refused, an `<img onerror>` name is saved and shown as text, two people answering at once are both kept (or retried), the same name in another case replaces the earlier answer, and 40 more answers spread over the slots. So it works on a published page with the real `/s/`.
- `quiz`: unanswered questions are counted, 2 of 3 is scored with the right message and explanations, and "Try again" clears it.
- No `setTimeout`, `setInterval`, `innerHTML` or `eval` in the new code. No request left the viewer's origin. The only console message was Chromium not knowing the policy's `webrtc` directive.

**Look.** Own screenshots of all nine from the real viewer, phone width, light and dark: nothing broken or unreadable, and no sideways scroll with the examples.

## Commands and counts

- `npm run check`: passed.
- `scripts/deploy-guard`: `ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 70 files, 1792 tests passed.
- Scratch browser test (not in the branch): 4 passed.
- Mutations in a scratch copy: 14 tried, 10 caught, 4 not (suggestion 4; two of the four are the link checks loosened one at a time).

## Not verified

Production, the app's page frame and the chat preview, Safari, Firefox and real phones, and whether a small model can fill in the schemas.
