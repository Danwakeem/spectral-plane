---
task: T-0282
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: e40312b2a72ff34b2e1c3ce643e5142aa65616be
verdict: pass-with-notes
---

# Verification of T-0282

All six acceptance criteria hold. Nothing blocks. `read_page` cannot write, and a page still cannot write another page's data. Whether Grok exempts tools marked read-only is still the founder's to find out; nothing here tested a real chat app.

## Commands

In a scratch clone at the reviewed head (hash confirmed), after `npm ci` and `npm run build:app`:

| Command | Exit | Result |
| --- | --- | --- |
| `npm run check` | 0 | |
| `npm run lint:react` | 0 | |
| `scripts/deploy-guard` | 0 | |
| `shellcheck scripts/smoke` | 0 | |
| `npx vitest run --project workers` | 0 | 2074 passed |
| `npx vitest run --project view` | 0 | 521 passed |
| `npx vitest run --project smoke` | 0 | 55 passed |
| browser: `chat-preview`, `save-comment`, `comments`, `page-state-react` | 0 | 4 files, 125 passed, 3 skipped |

Criterion 6: I did not time main for comparison. The worker measured 9 s more, and one browser case is added.

## The tool (scratch workers test, not committed)

- **Listing.** Compared with main's `tools/list`: one tool more, `read_page`; `list_comments` differs only by its annotation; the other 24 tools are byte-identical. Only those two have annotations. `read_page` is app-only. No `/v1` route answers to the name.
- **Access.** `preview_page` and `read_page` gave equal answers for 12 callers (owner, edit and view grants, stranger, space viewer, contributor and admin, founder, two house keys, no key, a bad key), on owned, space, archived and house pages and unknown or malformed ids, with six values of `stateOnly`. A founder take-down was not tried apart from the owner's; both tools call one shared function.
- **No write.** Twelve values of `write` (object, null, strings, numbers, booleans, arrays, nested), each alone, with `stateOnly`, and with loose `key`/`value` beside it: all `invalid_request`. Other extra fields, `Write` and a raw `__proto__` holding a write included, changed nothing in the answer.
- **The hint is honest.** Every database table and the file list were compared before and after about 1,700 calls. Only `abuse_counts` moved, which counts every request, `tools/list` too. No screenshot, last-seen or other write.
- **The loose schema.** It is advertised as `additionalProperties: {}`. A JSON Schema validator accepts the view's two inputs and refuses a missing `artifactId`.

## The view (scratch browser test in the repository's test host, not committed)

- **Old tool list:** one refused call, then load, comments, three data reads, three saves and a Reload, all through `preview_page`. While the fallback was pending the view said "Loading the page…" with no button.
- **Both refused:** button and T-0281's words. A second refusal after the press shows it again; Reload works; the press then loads through `read_page`. With an old tool list as well, the press loads through `preview_page`.
- **Another page mid-fallback:** the newer page stayed when the older load was answered late, refused late, or fell back late. Late repeats of old answers were ignored. Saves went only to the page in the frame.
- **Reads and writes together:** 20 at once with `read_page` refused: all 200, each write stored once.
- **The limit:** with every ask refused once, 122 asks gave 120 answers and two 429, from 240 host calls.
- **A page that is gone:** the usual words, no fallback, no button.
- **Hostile page** (both shapes, with and without the fallback): forged tool calls, answers and show_page results to the view, its parent and the top, and data asks naming another page. Only `read_page`, `preview_page` and `list_comments` were called, all with the shown page's id, never `write` on `read_page`. The other page's data stayed empty.
- **The changed `hostWantsPress`** is fair: refusing only the first call would let the fallback through, which Grok does not. The test still proves T-0281's promise.

## If Grok exempts read-only tools

Modelled with a host that refuses every tool without the hint until a press:

- The page, its data, its comments and the list of threads show with no press and no button.
- **Save on a new comment, or a reply, before any press counts:** the red box says "The comment was not saved. You can try again, or ask the agent in the chat to add it. "add_comment" needs a click in the app." The text is kept. After a press counts, Save works, through `add_comment`.
- **If the press on Add comment counts,** the save goes through `save_comment` as usual.
- **A page's own save before a press counts:** `503`, "the change could not be confirmed", nothing written. After a press it saves.

## Smoke, sandbox, rules

- The changed smoke lines run after the gates that wait for the new deployment, and compare two reads of the same unchanged page. I see no way they fail on the deploy that brings the tool in.
- Sandbox, policy, resource `_meta` and the host messages are unchanged in the diff. No timer or effect is added.
- The changed expectations are the ones the contract calls for. The tool lists stay exact and the forbidden-code scans are unchanged.
- The README matches the code. Its removal note holds: our server answers an unknown tool with a JSON-RPC error (seen), so a kept interface falls back.

## Mutations

Against `chat-preview.test.ts` and `chat-preview.test.mjs`:

| Mutation | Result |
| --- | --- |
| `read_page` accepts a write | caught |
| `read_page` ignores a write | caught |
| Its schema is not loose | caught |
| No fallback | caught |
| Fallback never remembered | caught |
| Writes go to `read_page` | caught |
| Annotation missing on `read_page`, or on `list_comments` | caught (both) |
| Button shown after only one refusal | **survives** |
| The press does not go back to `read_page` | **survives** |
| The words are `read_page`'s refusal, not `preview_page`'s | **survives** |

The code is right in all three surviving cases; only the tests do not hold it.

## Blocking

None.

## Suggestions

- **S1.** The old-tool-list test checks for no button only after a Reload, when `read_page` is no longer tried. Checking once before the Reload would catch the first surviving mutation.
- **S2.** If the trial works, a page's own save may be the one thing worse than today: with the button, the first press had already opened every tool; without it, the first save in a page can be answered `503` if Grok does not count a press inside the page. The README tells the founder to try this. Do so before calling the trial a success.
- **S3.** In the same case, one refused comment makes the view use `add_comment` from then on, so later comments are not labelled as typed by the person. If Grok turns out to do this, the view could keep `save_comment` when the refusal says "needs a click".
- **S4.** The comment above the data asks in `page-preview.html` still says "Nothing is tried twice". That now holds for writes only.
