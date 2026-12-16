---
task: T-0152
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 21776d7b10328f7bdd6e2a29c2f46e7a3e9a58dd
verdict: pass-with-notes
---

# T-0152 verification

Risk `boundary`. I reviewed it in three passes:
- **Round 1:** 104739b, on ff0ec00. This was the full review.
- **Round 2:** 3b9b59d. It added the prompt and Copy button, my three suggestions and the board's loading fixes, and merged main.
- **Final:** 21776d7, one commit on origin/main ac8944f. Since 3b9b59d it adds only four fixes in the template script (`packages/core/src/templates/board.ts`) and notes in `result.md`.

`git diff origin/main...HEAD --stat` lists only this task's 19 files. `workers/view/src/index.ts` is unchanged, so the viewer's headers and policy are unchanged. I changed no tracked file other than this one. My scratch files are under `$TMPDIR/spectral-plane/T-0152-review/`.

## Criteria

1. **Browse, copy as public, land on it, listed in Pages; five lanes and the example cards at the link; a keyless change refused unless the box is ticked: met.**
   - `browse-react.test.mjs` covers the path: Browse from the bar, the dialog, Make my copy, a redirect to `/pages/<id>`, the card in Pages, and five lanes with six cards for a visitor. A keyless POST to `/s/` gets 403.
   - `app-templates.test.ts` group 4 checks the ticked case: a keyless change is accepted and `visitor_edits` is `on`.
2. **Private is disabled for the board with one line of why, and the capability refuses it: met.**
   - In the UI, `browse.tsx` disables the Private radio when `template.needsState`; the browser test checks the radio and its line.
   - Server side, `copyTemplate` refuses `restricted` for a template that needs state, and refuses `visitorsCanChange: true` with `restricted`. Both refusals come before any write. They are tested on the capability directly and through the route, and leave 0 artifacts.
3. **The owner's key changes a card with `set_state`, and the open board shows it after a refresh, with no new version: met.** The browser test's third case checks this, and `app-templates.test.ts` "the copy works end to end" checks the same at the link.
4. **Signed out, `/browse` goes where `/pages` goes: met.** Both answer 303 to `/` (`app-templates.test.ts`, "the Browse screen's address").
5. **Every threat-model point has a test or a stated reason: met.** See Adversarial checks below.
6. **Commands: met.** I ran the set the coordinator named (table below). The coordinator ran browse plus no-sideways-scroll-react on the final head: 26 passed. I did not re-run `--project view`, shellcheck, deploy-guard or work-check other than `lint`.
7. **The template's page is in the repository as text and a preview was shown to the founder: met.**
   - The page is in `packages/core/src/templates/board.ts`.
   - The founder approved the template in the coordinator session and asked for the agent prompt with a Copy button, which round 2 added.

## Commands

| Command | Round 1 (104739b) | Round 2 (3b9b59d) | Final (21776d7) |
| --- | --- | --- | --- |
| `npm run build:app` | exit 0 | exit 0 | exit 0 |
| `npx vitest run --project workers` | 51 files, 1364/1364 passed | `app-templates.test.ts` only: 16/16 passed | 51 files, 1364/1364 passed |
| `npx vitest run --project smoke` | 210/210 passed | 53/53 passed (T-0151's table form) | 53/53 passed |
| `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/browse-react.test.mjs` | 3/3 passed | 3/3 passed | 3/3 passed |
| `npm run check` | exit 0 | exit 0 | exit 0 |
| `npm run lint:react` | exit 0 | exit 0 | exit 0 |

No run timed out. The machine was shared.

## Adversarial checks

Each threat-model point, with what I tried beyond the author's tests.

1. **A key or agent makes a public page.**
   - `copyTemplate` and `listTemplates` are called only from `workers/api/src/app-react.ts`, the session `/_api/` routes. Neither `http.ts` nor `mcp.ts` reaches them.
   - `personOf(input, ctx, true)` needs the session plus the form token. The `/_api/` gate refuses any `Authorization` header, a wrong or missing Origin and a cross-site `Sec-Fetch-Site`.
   - The tests cover a key alone, a key beside a valid session, no session, and a wrong or truncated token. `tools/list` has no template tool.
   - In the smoke, the fault-table row "a template copy that is accepted with only a key" fails with "app react: a key is no template session: status 200, want 403", which is the right reason.
2. **The copy lands in or exposes another account.**
   - The owner is always `principal.account`. A body naming `owner`, `accountId`, `createdBy` or `artifactId` is ignored (tested).
   - Another person's session gets 404 on the copy for reading it, changing who can see it, turning on visitors' changes and taking it down. Another person's key gets 404 on its state.
   - `GET /_api/templates` returns the same fixed list to everyone, with no account id in it.
3. **Template content as an attack.**
   - The page is our own static text. It goes through `htmlBytesOf`, the same check as a publish.
   - In the app, the title and description are drawn as React text.
   - The page's script builds cards only with `textContent`, and only for state that passes `valid()` (id pattern and field types). That still holds at the final head.
   - The prompt's address is put in with `textContent`. I loaded the link with `?x=<b>q</b>#<img src=x onerror=alert(1)>` and the prompt block had 0 child elements. The address is `location.origin + location.pathname` only, so the query and hash are dropped.
   - The bundled template has no `setTimeout` or `setInterval`, and the React code has no `useEffect`.
   - No `securitypolicyviolation` fired at the public link in the browser test.
4. **Visitors' changes turned on without being asked.**
   - The setting is on only for a boolean `true` on a public copy. `"true"`, `1`, `"yes"` and `null` are refused, and leaving it out or sending `false` leaves it off.
   - The checkbox starts unticked. The client sends `visitorsCanChange` only with Public.
   - A failure after the page is created never turns the setting on unasked: tested with a store whose slot writes fail.
5. **Limits and charges.**
   - The page limit, writes a day and stored bytes each refuse with `limit_reached` and leave no page, file or slot behind.
   - Every starting slot's size is checked before the limit guard and before `create`, so an oversized slot writes nothing.
   - No Browser Run call is made: the stand-in sees none and `screenshot_calls` stays 0. The browser test's API has no BROWSER binding, and the copy makes no Images call.
6. **An archived or private copy answers as an unknown link.** After a take-down, and after the copy is made private, `viewState` equals the answer for a link that never existed (tested).

Order of writes: the page, then `setVisitorEdits` only if asked, then the slots with the index last. A failure partway leaves an ordinary page in Pages that the person can archive, and the person is told so. This matches the code comment and `result.md`.

**The inline-style console message is pre-existing (round 1).**
- I published two ordinary pages with a key, not from a template, and opened each in the app's page view.
- The page without `<style>` logged nothing.
- The page with `<style>` logged one "Applying inline style violates … style-src 'self' 'nonce-…'" against the app shell's policy.
- This change does not touch the page view, the frame route, the shell policy or the comment library. The browser test stops watching the console after Make my copy, but the viewer-side watch at the public link stays on for the whole test.

**The board's loading messages**, in Playwright against the local stack:

| Case | Round | What the note shows |
| --- | --- | --- |
| First `/s/` load aborted | 2 | "Could not load the latest" (error style) |
| Manual refresh, still blocked | 2 | "Could not load the latest" |
| Unblocked, then refresh | 2 | "Updated <time>" |
| Loaded, then a 500 on refresh | 2 | "Could not refresh" |
| Fresh load, 200 with a broken body | 2 | "Could not load the latest" |
| A non-date `at` | 2 | Stayed "Loading latest…"; the final head shows plain "Updated" |
| Public link, normal load | final | "Updated <time>" |
| App's page view (no network) | final | "Open the public link to see live cards", normal style; the prompt says "(paste this page's public link here)" |

**Copy on the public link with no clipboard permission granted (final head).**
- The button showed "Copied".
- A separate context then read the full prompt from the clipboard: 2,011 characters, with the page's `/a/<link>` address.
- In round 2 the button had only fallen back to "Selected: copy it".
- The Copy path changed no header and no policy.

## Alignment

- AP-009: all validation and authorization are in `capabilities.ts`, and the route is one case each.
- AP-017: the main path has one browser test at one width, the rules are tested in workerd, and the smoke has one step with its fault row. There are no appearance tests.
- AP-025: no new binding, no migration, and no charge.
- The founder decisions of 2026-12-16 are followed: templates in the repository, a curated list, a public or private choice, the board's data as state, and Private disabled for the board.

## Blocking issues

None.

## Suggestions

Taken:
- `fnv` is a plain function instead of `new Function`.
- The answer field is now `templateVersion`.
- Slot sizes are checked before `create`.
- In the app's page view, the board says to open the public link instead of showing an error and the frame address.
- Copy falls back to `execCommand`.
- A non-date `at` shows plain "Updated".
- A chunk newer than the index is treated as not there yet, not as an error.

Not taken:
- **Separate follow-up:** the app shell logs a blocked inline style whenever it shows a page that has its own `<style>`. CSP blocks it, so nothing breaks, but it adds a console message to every such page view and made this task's browser test narrow its console watch. The cause is likely around `workers/api/app/src/lib/comment-view.ts`.
- On first load, a chunk that does not match the index leaves "Loading latest…" until the next refresh or return to the tab. It is rare and clears itself.
- In the board's script, a visitor allowed to change data can write a card with lane `__proto__`. That makes `draw` throw, so the board shows its last good view. It affects only that board's own display.
