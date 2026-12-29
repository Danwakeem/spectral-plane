---
task: T-0281
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: e658254766f3d95667d843718ed4fc1e9270dea8
verdict: pass-with-notes
---

# Verification of T-0281

All three acceptance criteria hold. Nothing blocks. Not tried in Grok itself: that Grok counts a press on this button as its "click in the app" is still the founder's to confirm after the deploy.

## Commands

In a scratch clone at the reviewed head, after `npm ci` and `npm run build:app` (both exit 0):

| Command | Exit | Tests |
| --- | --- | --- |
| `npm run check` | 0 | |
| `scripts/deploy-guard` | 0 | |
| `npx vitest run --project workers` | 0 | 2070 passed (`chat-preview.test.ts` is unchanged) |
| `npx vitest run --project smoke` | 0 | 55 passed |
| browser: `chat-preview`, `sizing`, `save-comment` | 0 | 85 passed |

Mutations, against `chat-preview.test.mjs`:

| Mutation | Result |
| --- | --- |
| The button is never shown | caught (2 tests fail) |
| The button's click does nothing | caught (1 test fails) |

## Behaviour

A scratch browser test (not committed) drove the view in the repository's test host, with the real API and viewer. Each load could be held, refused with code -32000, or let through. All of this held:

- Criterion 1: Grok's refusal gives "This chat app shows a page after one press." and the button. Pressing it loads the page; the words and the button go.
- Criterion 2: another host error gives T-0278's words and the button. No button for an unknown page, a page taken down (also when the press itself meets that refusal), an error tool result, or one that says the connector is switched off (that tool result was made up by the test, not produced by the server).
- No button while loading. A second refusal after the press shows it again, and the next press loads.
- A real double click loads once. With two clicks dispatched together, the newer load's page stays when the older one is refused afterwards.
- Reload in the menu works with the button up. After a press, Reload is disabled until the load ends, then works.
- After an error tool result the next page's button works. A different page that arrives while the button shows is the one loaded.
- T-0280's `drawnId`: refused and pressed again, the same page keeps its frame window; another page gets a new one.

## Looks

Looked at 24 screenshots: both kinds of words, 320, 390 and 700 wide, inline and full screen, light and dark. The button is 8px under the words. Nothing overflows sideways, even with a 168-character word from the host, and nothing covers the bar. Inline, the ⋯ menu fits in the height the view reports, at 320 with its extra Expand item too.

Keyboard: Tab goes from ⋯ to the button, with a 2px ring; Enter loads. The words are in the existing `role="status"` element, so they are announced; checked by reading, not with a screen reader.

## By reading

- The host's words are set with `textContent` only; markup in them made no element. The regular expression only picks between the fixed sentence and T-0278's words, and has no backtracking to exploit.
- No timer is added, and no tool, annotation or `show_page` answer changes.

## Suggestions

- **S1.** `workers/api/README.md` still says of the Grok error "cause not yet known", and two sentences later gives the cause. Drop those words.
- **S2.** After a keyboard press the button is hidden and focus falls to the body, so the next Tab starts from the top. Moving focus to `#more` would keep the person's place.
- **S3.** In a browser without `:has()`, that one rule is dropped: inline, the button sits 12rem below the words and the view is 184px taller (measured by deleting the rule). It still works. A class set beside `hidden` would avoid it.
