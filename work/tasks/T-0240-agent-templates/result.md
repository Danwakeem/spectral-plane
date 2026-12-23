# T-0240 result

In-app agent B1: nine page templates as a schema plus a renderer. Nothing calls them yet; nothing a person sees changes.

## The shape

`packages/core/src/page-templates/` (the copyable `templates/` and `copyTemplate` are unchanged):

- `PageTemplate`: `id`, `title`, `useWhen`, `schema` (a small JSON Schema subset), `example`, `check` (rules a schema can't say), `render`, `slots` (starting saved data).
- `schema.ts`: the one validator, driven by the same schema a model is shown; `""`, `null` and `[]` in an optional field count as left out; up to 8 errors naming the field.
- `html.ts`: escaping, links, dates, the page shell with the share metadata publishing requires and the default look line.
- `edit.ts`: `set`, `add`, `change`, `remove`; the data is checked before and after.
- Exported: `PAGE_TEMPLATES`, `renderPageTemplate`, `checkPageTemplateData`, `editPageTemplateData`.
- No dependency added. No route, MCP tool, migration or screen. `workers/api/README.md` has a short section.

## The templates (required fields in bold)

| id | Fields |
| --- | --- |
| `rsvp` | **title**, **date**, time, endTime, place, host, details, bring[≤12], replyBy, moreLink, askGuests |
| `trip` | **title**, **days**[1–21]{**title**, date, events[≤10]{**what**, time, place, note, link}}, where, summary, who[≤20], packing[≤30], todo[≤30] |
| `calendar` | **title**, **events**[1–60]{**date**, **title**, endDate, time, place, note, link}, intro, view: month\|agenda |
| `quiz` | **title**, **questions**[1–20]{**question**, **choices**[2–5], **answer** (a choice copied exactly), why}, intro, results[≤4]{**atLeast**, **message**} |
| `explainer` | **title**, **sections**[1–10]{**heading**, **text**, steps[≤10]}, intro, keyPoints[≤6], chart{**title**, unit, **bars**[2–10]{**label**, **value**}}, links[≤8] |
| `plan` | **title**, **stages**[1–8]{**title**, **items**[1–10]{**title**, **status**: done\|here\|next\|later, note, link}}, goal. Exactly one `here`. |
| `summary` | **title**, **headline**, **sections**[1–8]{**heading**, text, points[≤10]}, date, numbers[≤6]{**label**, **value**, note}, links[≤8] |
| `comparison` | **title**, **options**[2–5]{**name**, link}, **criteria**[1–8]{**name**, **values** (one per option)}, **pick**, **why**, intro |
| `list` | **title**, **items**[1–60]{**text**, group, note, done, link}, intro, kind: checklist\|ranked |

## Visitors answering

**`rsvp`.** `renderPageTemplate` returns four slots, `rsvp1` to `rsvp4`, each `[]`. Whoever makes the page must write them with `set_state` (`baseSeq` 0): a visitor can change a slot but never create one. A test shows this works while the page is still private, so nothing more is needed when it is later made public.

- Private, public view-only, or a preview that can't read state: the event shows; in place of a form it says answers are not being collected and that answering needs the page public with "Anyone with the link can change its data" on. The words are conditional ("If this is your page") because a visitor to a view-only page sees them too. Saved answers are still listed where state can be read.
- Public with changes on: name, Going / Maybe / Can't go, optional number of others. It reads `/s/`, writes with `baseSeq`, and retries on 409 (no timer). The same name again replaces the earlier answer. Names are drawn with `textContent`.
- Limits to know: anyone with the link can read the answers, and can change or erase them (that is what guest state allows); 200 guest changes a page a day; about 30 or more answers a slot.

**`quiz`.** No saved state. Without script the questions show and there is no score button. Our fixed script reads answers and messages from an escaped JSON block and scores on the visitor's screen.

## Founder's feedback on the screenshots

- `rsvp` showed the date twice: the line under the title is gone, "When" stays.
- Plain pages: `page-templates/art.ts` gives every template an inline SVG header on a tinted band (6rem tall, `aria-hidden`) and its own accent (also progress bars, markers and highlights), picked by template id alone.
- `list`: the tick glyphs are now 23px drawn boxes, filled with the accent when done, level with the first line.

Schemas, validator and edit are unchanged, and no test needed changing. Screenshots were retaken and looked at.

## Escaping rules and their tests

`workers/api/test/page-templates.test.ts` (9 tests):

- Every value is escaped for text and attributes. Hostile strings in every string field of every template give the same elements and attribute names as harmless ones, and each page publishes.
- The quiz's JSON block escapes `<`, `>`, `&` and line separators: a `</script>` stays inside it and parses back.
- Links are only `https:` (no user name or password) or `mailto:`, and show their host. `javascript:`, `data:`, `http:`, relative and spaced addresses are refused.
- No value is written into script code, a style or an event handler. Bars are `<progress>`, so no `style="--value"`.
- A string that names the platform's own files (`/_sdk/…`, `@speck`) is refused at the field, because publishing would refuse the page.
- Also tested: examples render and publish; error words; blank-as-left-out; edits; the largest data each schema allows stays under `MAX_HTML_BYTES` and publishes; the rsvp slots.

Each was checked to fail: with `page-templates/` moved away the file does not load; and breaking escaping, link check, JSON escaping, length limit, list limit, cross-field rules, blank handling, edit re-check or slots each fails a test.

## Commands and results

- `npm run check`: passed.
- `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 69 files, 1749 tests passed.
- `scripts/work-check lint`: run at commit.
- A scratch script (`/tmp/spectral-plane/T-0240/shots.mjs`): local server, the look from `workers/view/assets`, a stand-in `/s/`, the viewer's page policy, Playwright Chromium at 390 wide, scale 2. No page was wider than the screen. The only console messages were Chromium not knowing the policy's `webrtc` directive. The quiz was scored and reset; an rsvp answer with an `<img>` name was saved and shown as text; the closed wording showed with changes off.

## Renders and screenshots

All in `/tmp/spectral-plane/T-0240/renders/`: for each of `rsvp`, `trip`, `calendar`, `quiz`, `explainer`, `plan`, `summary`, `comparison`, `list`: `<id>.html`, `<id>.png` (light) and `<id>-dark.png`. Also `quiz-answered.png`, `rsvp-answered.png`, `rsvp-closed.png`.

## Not done, not verified

- Nothing was run against production; the rsvp and quiz scripts have no automated test (no browser test was added; they were driven once by hand as above).
- Not tried: the app's page frame and chat preview, real phones, Safari or Firefox.
- No small model has been tried against the schemas.
- The pages' own words are English (`lang="en"`), dates are written out in English and times as am/pm.
- Screenshots live in `/tmp` and are not in the repository.
