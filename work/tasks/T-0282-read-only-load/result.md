# T-0282 result

A trial (FDN-125): whether Grok lets the chat view call a tool marked read-only without a press first. It cannot be judged here; only the founder's try in Grok will tell.

## What changed

- `workers/api/src/mcp.ts`: the tool `read_page` (title "Read the shown page", `_meta.ui.visibility: ["app"]`, `annotations: {readOnlyHint: true}`, inputs `artifactId`, `stateOnly`). Its answers are `preview_page`'s two reads, now one shared function. Its schema is loose so that a `write` reaches the refusal instead of being dropped unseen. `preview_page` behaves as before and has no annotation.
- `packages/core/src/capabilities.ts` (exported in `index.ts`): `refuseWrite`, the one new rule (AP-009). Nothing over HTTP `/v1`.
- `workers/api/src/page-preview.html`: `readPage` reads through `read_page` (load and data reads). On a chat app error it asks the other of the two tools once; `reader` holds the one that answered last. When both fail, `preview_page`'s words are shown, so the button and its words are as in T-0281. The button's press sets `reader` back to `read_page`. Writes go to `preview_page`.
- `scripts/smoke` and `workers/api/smoke-test/smoke.test.mjs`: the "every other tool" check now excludes `read_page`; two new checks (app-only and read-only hint; same answer as `preview_page`).
- `workers/api/README.md`: the trial, what to try in Grok, how to remove it.

## Acceptance criteria

1. New tool only, `preview_page` only for a write: `chat-preview.test.mjs`, "fills in the example page" (both host shapes) and "host saw only the interface's own call" (`read_page`, `list_comments`).
2. Old tool list: new browser case "reads through preview_page, with one refused call": load, two data reads and a Reload; `refused` is `["read_page"]`, no status text, no button.
3. Press: the T-0281 case. Both tools refused, button and words, one press, `read_page` answers.
4. `chat-preview.test.ts`, "read_page: the chat view's read-only tool": listing (no other tool has annotations), answers equal to `preview_page`'s, `write` refused and nothing written, refusals equal for unknown, another caller's, taken down, bad id and no key.
5. Below. 6. Below.

## Changed expectations in existing tests

- Tool lists now include `read_page`: `api.test.ts`, `comments.test.ts`, `save-comment.test.ts`, `chat-preview.test.ts` (also its list of the tools named in the view's source). The forbidden-DOM and timer scans are unchanged.
- Browser logs of the view's calls now say `read_page` for a load or data read (`chat-preview.test.mjs`, `comments.test.mjs`); the data-ask counter counts both names, so reads and writes are still counted together.
- T-0278 case: the host refuses both tools.
- `chat-preview-host/host.js`: `hostWantsPress` now refuses every call until the test says the press happened (`hostLog.pressed`), not only the first call ever. With only the first refused, the fallback would load the page without a press, which Grok does not. The hold on a page's load covers both tools.
- Smoke test: two new passing lines.

## Checks

In a scratch clone at commit `965007f` after `npm ci` and `npm run build:app`; later commits change only comments, the README and this record.

| Command | Exit | Count |
| --- | --- | --- |
| `npm run check` | 0 | |
| `npm run lint:react` | 0 | |
| `scripts/deploy-guard` | 0 | |
| `shellcheck scripts/smoke` | 0 | |
| `bash scripts/test-scripts 8d7726a` | 0 | shadowing 50 passed |
| `npx vitest run --project workers` | 0 | 2074 passed |
| `npx vitest run --project view` | 0 | 521 passed |
| `npx vitest run --project smoke` | 0 | 55 passed |
| `npx vitest run --config vitest.browser.config.ts <chat-preview, comments, save-comment, sizing, comment-library, app-comment-write-react>` | 0 | 141 passed, 3 skipped |

Browser time, the first five of those files, same machine: 92.2 s (127 passed, 3 skipped) before at `07b78d1`, 101.6 s (128 passed, 3 skipped) after. About 9 s more.

## To remove the trial

`workers/api/README.md`, "A read-only tool for the chat view's reads".

## Not done, and risks

- Not tried in any real chat app. Grok may need the connector refreshed to see the new tool; until then it behaves as before.
- **If Grok does exempt `read_page`,** the page loads with no press, but `list_comments` is not marked read-only (annotating other tools is out of scope). If Grok refuses it, the comments and **Add comment** are hidden until **⋯** → **Reload**; today they are there after the Load press. A page's write would likewise fail (503) until a press in the view. Both are to be checked in the Grok try; either is a reason to take the trial out or to follow up.
- Claude or ChatGPT might ask the person to allow the new tool once, as for any new tool; not known.
