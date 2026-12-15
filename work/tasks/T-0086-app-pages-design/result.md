---
task: T-0086
author: worker
---

## Summary
Every page of `app.speck.page` now has one designed look in the visual language of shadcn/ui's neutral theme, as plain CSS in `workers/api/src/app-style.ts` (served at `/app.css`; no script, inline style, font or outside file; `SECURITY_HEADERS` untouched). Each of the person's pages is a card in a responsive grid: title, a status badge (Shown, Taken down, Taken down by the person who runs the service), Made, Updated and Versions, the "link not kept" note, and the actions in the footer. Keys and agents are row cards with badges (In use, Revoked, Allowed); the make-a-key form has a label and field; the key shown once is a bordered, select-all block under an alert; the header is a top bar with the current link marked and Sign out as a ghost button; `done=` messages are alerts. The guideline is `workers/api/DESIGN.md`, linked from `workers/api/README.md`.

Buttons: Sign in, Make a key, Allow, Continue = default; Open, Put back, Deny, Older, Back to your keys = outline; Take down = destructive-outline (red text, beside Open); Revoke (key, agent) = solid destructive, alone in its row; Sign out = ghost.

Screenshots (light and dark, 390 and 1280 wide, scale 2) are in `work/tasks/T-0086-app-pages-design/screenshots/`: `pages-*`, `keys-*`, `key-shown-*`, `allow-*` (plus `allow-loopback-light-desktop`), `home-*`, `pages-message-*`. They were taken from the local stack with: six pages (one taken down by the person, one by the founder, the link-not-kept note is not shown: see limitations), two keys (one revoked, plus others made while shooting), and one allowed agent.

## Acceptance criteria
1. Cards with title, badge, made, updated, versions, actions; Take down, Put back and Open work from the card: `workers/view/browser-test/app-design.test.mjs` (first test) and the existing `my-pages.test.mjs`.
2. Same tokens and variants on `/keys`, key shown, Allow, home and messages in light and dark (screenshots); making and revoking a key, revoking an agent, Allow and Deny: `keys.test.mjs`, `agents.test.mjs`, `allow.test.mjs` pass.
3. Headers identical, no `style=`, `<style>`, `<script>`, event handler or outside file on any page (home, sign-in note, pages, messages, keys, key shown, bad cursor, 404, refused) and no `url()`/`@import`/`@font-face` in the sheet: `workers/api/test/app-design.test.ts`.
4. At 390 px no sideways scroll on `/pages`, `/keys`, `/`, every button at least 40 px, one column; at 1280 px at least two columns; the longest title with no spaces stays inside its card: `app-design.test.mjs`. The contract says 300 characters, but a title is at most 200 (`MAX_TITLE_CODE_POINTS`), so the test uses 200.
5. Contrast (WCAG ratios, computed from the token values), light then dark:
   - text on page 18.97 / 18.97; text on card 19.80 / 17.18
   - muted text on card 5.74 / 7.11; on page 5.50 / 7.85; on muted surface 5.27 / 6.00
   - default button 17.18 / 14.23; secondary 16.44 / 14.50; outline text on card 19.80 / 17.18
   - solid destructive (white on #dc2626) 4.83 / 4.83; destructive text on card 5.74 / 7.15
   - focus ring vs card 4.74 / 7.11; text-field border vs card 3.36 / 3.5 (`--field`)
   Focus: `:focus-visible` outline on every link, button and field (browser-visible in tests only through the stylesheet; not separately asserted).
6. Suites: see "How to verify" for the lines. `DESIGN.md` and screenshots are in place.

## How to verify
```
npx tsc --noEmit -p .                      # TSC_OK, no output
npx vitest run --project workers           # Test Files 26 passed, Tests 800 passed
npx vitest run --project smoke
npx vitest run --config vitest.browser.config.ts   # what `npm run test:browser` runs after its playwright install step
scripts/work-check lint
```
Results from this worktree: tsc `TSC_OK`; workers `Test Files 26 passed (26) / Tests 800 passed (800)`; smoke `Test Files 1 passed (1) / Tests 107 passed (107)`; view `Test Files 13 passed (13) / Tests 414 passed (414)`; browser `Test Files 15 passed (15) / Tests 131 passed (131)` (no "Address already in use"). `playwright install` was not run (the browsers are pre-installed), so `npm run test:browser` itself was not run; its second half was. `shellcheck` not needed: no script touched.

## Moved assertions (old markup or wording moved to the new markup; none weakened)
- `workers/api/test/my-keys.test.ts`: "In use. Made " and "Revoked. Made " became `>In use</span>` / `>Revoked</span>` plus "Made "; the header links match `<a href="/pages"[^>]*>` (the current page's link carries `aria-current="page"`, now also asserted).
- `workers/api/test/my-pages.test.ts`: the "Shown. Made …, updated …, N versions." sentences became the badge plus the Made / Updated / Versions rows; "Shown." and "Taken down." became the badges; the Older link and Open link regexes carry their button classes; the page slice starts at `<main` (it now has a class); the closed set of tags in the hostile-title test gained `dd`, `dl`, `dt`, `span` and lost `p` (no paragraph is left on that page).
- `workers/api/test/allow.test.ts`: the Deny button carries `class="outline"`.
- `workers/view/browser-test/my-pages.test.mjs`: "Shown." / "Taken down." text checks are "Shown" / "Taken down".
- `workers/view/browser-test/sign-in.test.mjs`: the check that the style sheet loaded read `body`'s `max-width`; it reads `main`'s.
No test was loosened to pass; each still asserts the same behaviour.

## Limitations and follow-ups
- `scripts/smoke` was not changed; its app steps read headers and redirects, not markup.
- The stack cannot make a page with several versions (revise needs a flag the stack does not turn on), so the screenshots show "Versions 1"; the number is checked in the workers test (2 versions).
- A page whose link was not kept shows only its note (no Open); not in the screenshots, covered by the workers test.
- Focus visibility is by stylesheet rule, not asserted in a browser test.
- After merge: the deploy's smoke, and the founder's look at the live pages.

## Proposals
- Add `secondary` and `link` button uses or drop them from `DESIGN.md` once the founder has seen the pages.

## After review
CI on 3afbd49 failed once in `keys.test.mjs`: `startStack` timed out in `ready()` (the viewer's dev server did not answer within 30 s while the runner started more dev servers at once, now fifteen test files). `ready()`'s deadline in `workers/view/browser-test/stack.mjs` is now 55 s (it is used twice per stack, so a stack that never starts still fails with its log inside the 120 s `beforeAll` timeouts of every file that calls `startStack`). Re-ran `npx vitest run --config vitest.browser.config.ts`: 15 files, 131 tests passed. `images.test.mjs` and `state.test.mjs` do not call `startStack`.
