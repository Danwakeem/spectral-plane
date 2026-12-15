---
task: T-0086
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 9680aaf810f9af6648543b4e8dae647f89beec20
verdict: pass-with-notes
---

## Criteria

1. **Cards on /pages; Take down, Put back, Open work from the card.** Met. `pageRow` (workers/api/src/app.ts) renders one `.page.card` per page with title, badge, `dl.facts` (Made, Updated, Versions), the "not kept" note and the actions in `.card-footer`. `app-design.test.mjs` test 1 and the existing `my-pages.test.mjs` press Take down / Put back / Open in Chromium and pass (run below).
2. **Same tokens and variants on every page, light and dark; make/revoke key, revoke agent, Allow, Deny unchanged.** Met. One sheet (`app-style.ts`) with light/dark tokens; screenshots checked (pages light phone, pages-message dark desktop, keys dark desktop, key-shown light phone, allow dark phone, home light phone): nothing overlaps, is cut off or unreadable. `keys`, `agents`, `allow` browser tests pass.
3. **Headers identical; no `style=`, `<style>`, `<script>`.** Met. `SECURITY_HEADERS` and `respond` untouched in the diff; `/app.css` route unchanged. `grep -nE 'style=|<style|<script|on[a-z]+=' workers/api/src/app.ts` → only `<meta name="referrer">` / `http-equiv` lines, none of the forbidden constructs. Every page goes through `html()`, whose head is fixed. `app-design.test.ts` asserts it over 12 responses plus `/app.css`.
4. **390 px: no sideways scroll, buttons >= 40 px; 1280 px grid; long title inside card.** Met (`app-design.test.mjs`, passing). The test uses 200 characters, the real maximum (`MAX_TITLE_CODE_POINTS`); a 300-character title cannot exist, so this is the criterion as a person can hit it.
5. **WCAG AA contrast; visible focus.** Met. Recomputed from the token values: `#666666` on `#ffffff` 5.74; white on `#dc2626` 4.83; `#c81e1e` on white 5.74; `#ff7b7b` on `#171717` 7.15; `#a3a3a3` on `#262626` 6.00; `#171717` on `#e5e5e5` 14.23; field border `#8c8c8c`/white 3.36 and `#6e6e6e`/`#171717` 3.52; ring `#737373`/white 4.74. All match result.md. Focus: `:focus-visible { outline: 2px solid var(--ring) }` applies to every link, button, field (not asserted by a browser test; suggestion only).
6. **Suites, DESIGN.md, screenshots.** Met. See "What I ran". `workers/api/DESIGN.md` exists and matches the code (class names, variants, layouts); README updated and accurate. 26 screenshots present.

## Boundary checks (risk: boundary)

- **Forms**: compared form by form in `git diff origin/main...HEAD -- workers/api/src/app.ts`. Take down, Put back (incl. `takedownId`), Sign out, Make a key, Revoke key, Revoke agent, Allow/Deny (`csrf`, `handle`, `name="decision" value="approve|deny"`): method, action, hidden fields, button names and values identical. Only changes are `class=` on buttons and links, a `class="make"` on the make-key form, and wrapper divs. Nothing new is posted.
- **Escaping**: every value previously `esc`'d still is (titles, `openUrl`, `rows.next`, key/agent names, `session.name`, `csrf`, ids). `esc` escapes `& < > " '`. All new class values come from literals in code (`variant` arguments, `layout` union, badge class chosen by booleans). No data reaches a class or attribute other than where it was before. The hostile-title test (`my-pages.test.ts`) still asserts an exact closed tag set and passes.
- **Key shown once**: `shownKey` changed only the top bar argument and the back link class; key still only in `<pre>` and the existing command text, `no-store` header unchanged.
- **Allow page**: only change is `class="outline"` on Deny. Wording, order, checks unchanged. Allow (solid) and Deny (outline) are distinct and side by side at 390 px (screenshot `allow-dark-phone.png`), nothing hidden.
- **Destructive prominence**: Take down is destructive-outline beside an outline Open, at the opposite end of the footer; solid red Revoke appears alone in its row. Consistent with the contract.
- **Smoke**: `scripts/smoke` app steps grep only `Sign in with GitHub`, `Refused`, `Sign-in is not set up` and headers; none of that markup or wording changed.
- **Out of scope paths**: `git diff --name-only origin/main...HEAD` touches nothing in `.github/`, `infra/`, `*.tf`, `workers/view/src`, `/_sdk/`, `scripts/`, governance files. No timers in the changed source.

## Moved assertions

- `my-pages.test.ts` tag set: still an exact `toEqual` on a closed set; gained `dd dl dt span`, lost `p` because the new markup has them. Equally strict.
- `my-pages.test.ts` sentence regexes → badge + `dt/dd` regexes including the exact date format and version count. Equally strict.
- `sign-in.test.mjs` probe: `body` no longer has `max-width`; `main` does (30rem) and has none by default, so the probe still fails if the sheet does not load. Equally strict.
- `allow.test.ts`, Open/Older regexes: now include the class, so stricter.
- `my-keys.test.ts`: "In use. Made " became `>In use</span>` plus a separate `"Made "`; the two are no longer tied in one string. Marginally looser, does not weaken anything a person relies on (suggestion).
- `my-pages.test.mjs` (browser): "Shown." / "Taken down." → "Shown" / "Taken down" on the row. Still discriminates (the row's button reads "Take down", not "Taken down"); and `app-design.test.mjs` asserts the badge text exactly.

## Blocking issues

None.

## Suggestions

1. `app-design.test.ts` does not include the Allow page, the "One moment" hop page, "This cannot be allowed", 503 and 500 pages, though DESIGN.md and README say it "checks every page". They go through the same `html()` with literal markup and contain no inline style (source grep), and `allow.test.ts` asserts no `<script`. Add them to the list, or soften the doc's wording.
2. `my-keys.test.ts`: tie the badge to "Made" in one regex as before.
3. Focus visibility is a stylesheet rule only; a browser check of one `:focus-visible` outline would make criterion 5 observed rather than inferred.
4. `main pre:first-of-type` styles "the key" by position; if another page ever gets a `pre` first, it gets the heavy border. A class would be clearer.

## What I ran (worktree at 164c88b)

- `npx tsc --noEmit -p .` → TSC_OK
- `npx vitest run --project workers` → Test Files 26 passed (26), Tests 800 passed (800)
- `npx vitest run --project smoke` → Test Files 1 passed (1), Tests 107 passed (107)
- `npx vitest run --config vitest.browser.config.ts` → Test Files 15 passed (15), Tests 131 passed (131)
- `scripts/work-check lint` → work-check: 83 task(s) ok

`npm run test:browser` = `playwright install chromium --only-shell && vitest run --config vitest.browser.config.ts`; I ran only the second half, as the worker did. CI's `work-check.yml` runs `npm run test:browser` itself, so CI covers the install step.

## Not verified

- Production: the post-deploy smoke and the founder's look at live pages (after merge).
- The "link not kept" note and multi-version cards in a browser (covered by workers tests only).
- Real mobile Safari/Firefox rendering; only Chromium.

## Re-check at 9680aaf

`git diff 164c88b..9680aaf` changes only: `ready()`'s deadline in `workers/view/browser-test/stack.mjs` (30 s to 55 s), an "After review" note in result.md, this file, and `status: done` in the contract. No product code, test assertion or other file changed. The longer wait hides no failure: `ready()` still throws `not ready` with the stack's log at its deadline, and every file that calls `startStack` keeps its 120 s `beforeAll` timeout, so a stack that never starts still fails (in the worst case, both waits at about 55 to 65 s each, by the hook timeout instead of the `not ready` message, so the log may not be printed). Verdict unchanged: pass-with-notes.
