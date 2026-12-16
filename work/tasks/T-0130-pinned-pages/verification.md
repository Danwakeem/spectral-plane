---
task: T-0130
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 18930122731a343ca5bb215d87ee6dc952eca3d6
verdict: pass-with-notes
---

# T-0130 verification

Two rounds. Risk `standard`. I reviewed commit 1893012, which is one commit on `origin/main` 3a880d3 (branch `t-0130-main2`).

How the review went:
- **Round 1** was on b9ad720, the same work on the earlier main 6a907ce. It ended in `fail`, with one blocking finding (below).
- **Round 2** is on 1893012.
  - `git range-diff` against b9ad720 shows only two changes: the fix in `routes/pages.tsx` and `exact: true` on the "Pin <title>" locators in `pins-react.test.mjs`.
  - The new main adds T-0129 (small app fixes) and T-0126 (screenshots and link previews). These touch `lib/api.ts`, `account.tsx`, `visibility.tsx`, `comment-view.ts`, the core and the store. They merge cleanly with the pins code:
    - `PageData.pinnedAt` is still there.
    - The `page_pins` join in `listMine` is still there.
    - The main adds no migration, so `0022_page_pins.sql` is still the next free number.
  - I re-ran the checks below on 1893012, after a fresh `npm run build:app`.

How I tested:
- Mutations ran in this worktree on b9ad720. After each one I restored the tree with `git checkout --` and rebuilt the app.
- I changed no tracked file. The only change left in the worktree is this file. `workers/api/app-dist` is ignored and was rebuilt from the branch source.
- A scratch flicker probe ran as a temporary, untracked browser test file, and I removed it afterwards. It is a MutationObserver on the Pinned cards, run in Chromium with CPU throttling through CDP.

## Finding, round 1 (blocking, fixed in round 2)

**After a pin or unpin succeeded, the screen briefly showed the old state again. This made `pins-react.test.mjs` fail about two runs in three.**

- **Cause:** `pin()` in `routes/pages.tsx` called `put(undefined)` after `await revalidator.revalidate()`.
  - React Router 8.5.4's `RouterProvider` applies new loader data inside `React.startTransition`.
  - So the ordinary `put(undefined)` was rendered first. For one render the override was gone but the list was still the old one.
- **What a person saw:**
  - After a pin, the card left the Pinned section and its button went back to "Pin".
  - After an unpin, the card came back.
- **Evidence on b9ad720:**
  - `pins-react.test.mjs` failed 2 of 3 runs. The first failures were at line 157 (Alpha gone right after it showed) and line 185 (Beta back after unpin).
  - The probe recorded `Page 3 → "" → Page 3` at CPU throttle ×4, ×8 and ×12.
- **Fix (round 2):** `startTransition(() => put(undefined))`. The override now goes in the same render as the new list.
- **Evidence on 1893012:**
  - The probe shows no flicker for three pins and one unpin at ×4, ×8 and ×12. Each step logs only its final state.
  - `pins-react.test.mjs` passed 3 of 3 runs, 8 of 8 tests each time.

## Criteria

1. **Pin and unpin from the card; the Pinned section; reload; per person; wide and phone: met.**
   - **Section placement** (`routes/pages.tsx`):
     - The Pinned section is computed only when not searching and `place === null`.
     - It is rendered inside `TabsContent value="published"`.
     - It holds published pinned pages, ordered by `pinnedAt` with the newest first.
     - Every page also stays in its usual place.
   - **The card** (`page-card.tsx`):
     - "Pin"/"Unpin" is in the menu.
     - The pin button has `aria-pressed` and the accessible name "Pin <title>"/"Unpin <title>".
     - On a device that hovers, the button shows on hover and focus. It is always shown on touch and always shown while the page is pinned (`app.css`).
   - **Ticking and dragging:**
     - Ticking uses the same `page:<id>` key for both cards.
     - A drag from the Pinned copy (`pinned:page:<id>`) is mapped back by `draggedKey`.
   - **The browser test covers:**
     - the menu and the button;
     - the order and a reload;
     - another account seeing no section;
     - no section inside a folder or in a search;
     - tick and drag from the Pinned copy;
     - rollback with words on a 503;
     - archive and restore;
     - phone width, with targets of at least 40 px and no sideways scroll.
   - **The phone check's poll on button heights** is a wait in the test only (`expect.poll`, 8 s). There is no timer or effect in product code. I found no product bug behind it.
2. **The write obeys every `/_api/` rule; one `not_found`; no key, tool or viewer change: met.**
   - **`setMyPin`** (`capabilities.ts`):
     - It needs a session and the form token (`personOf(…, true)`).
     - It checks the id against `ARTIFACT_ID`.
     - It checks ownership with `ownedPages`, which includes archived pages.
     - Every refusal is `noSuchArtifact()`.
   - **The route** (`POST /_api/pages/pin`) is in `KNOWN`. It inherits:
     - the refusal of `Authorization`;
     - the JSON, size, `Origin` and `Sec-Fetch-Site` checks (`jsonBody`);
     - the 401 for no session.
   - **No other surface changed:** `http.ts`, `mcp.ts`, `/v1` and `workers/view` are untouched.
   - **`test/pins.test.ts`** checks:
     - every refusal;
     - the one `not_found` for another account's page, a house page, an e2e page, an unknown id and a malformed id;
     - pins per person;
     - an archived page keeping its pin;
     - an unchanged `/v1` read after a pin.
   - **Smoke:** three steps (no session gives 401 with a fixed body; a stranger's `Origin` gives 403; a key gives 403), each with a failing case in `smoke.test.mjs`.
   - **The three changed existing tests** (`app-react.test.ts`, `my-pages.test.ts`, `rollback.test.ts`) only add `pinnedAt` or `0022_page_pins.sql` to what they expect. None is weakened.
3. **Commands: met.**
   - **On 1893012:**
     - `npm run check`: pass.
     - `npm run lint:react`: pass.
     - `npx vitest run --project workers`: 1279 pass.
     - `scripts/deploy-guard .`: ok.
     - `bash scripts/deploy-guard.test.sh`: 575 passed.
     - `shellcheck scripts/*`: clean.
     - `scripts/work-check lint`: 126 tasks ok.
     - Browser files: `pins-react.test.mjs` 8/8 three times, `folders-react.test.mjs` 12/12, `app-react.test.mjs` 12/12. The last two share `PageCard`.
   - **On b9ad720:**
     - `npx vitest run --project smoke --testTimeout=300000`: 202/202 in 269 s.
     - The new main changes neither `scripts/smoke` nor `smoke.test.mjs`.
   - **I did not run a full `npm run test:browser`,** because the machine was shared and loaded. I ran the pins file and the two files that share the card.
4. **`result.md`: met.** It covers:
   - what was built;
   - migration 0022;
   - the screenshot paths;
   - the tick and drag decision;
   - the founder's steps.

The README section "Pinned pages (T-0130)" and the `/_api/` line match the behaviour.

## Mutations

Each was run on b9ad720 and restored:
- **Ownership check removed from `setMyPin`:** `pins.test.ts` "answers the one not_found…" fails.
- **Form token not required** (`personOf(…, false)`): `pins.test.ts` route test fails.
- **Pinned section shown inside a folder** (`place !== null` dropped, with the round-2 fix applied): `pins-react.test.mjs` fails at the in-folder check.
- **`page_pins` join without `pin.owner = ?1`:** not caught (note 1).

## Screenshots

I looked at all four of the worker's shots in `/tmp/spectral-plane/T-0130/shots/`: wide light, wide dark, phone light and phone dark.
- The order is newest pin first.
- The pin mark is visible in both themes.
- Nothing overflows on the phone.
- The wide light shot has a focus ring on the button that was just clicked. That is expected.

Nothing looks wrong.

## Notes (not blocking)

1. Dropping the owner filter on the `page_pins` join fails no test. Today only the owner can list a page, so pins are still per person. Add a test for this when organizations bring shared pages.
2. The route checks `pinned` before the form token. A request with a bad `pinned` and no token gets 400 rather than 403. A session is still required, so no boundary is open.
3. On touch, an unpinned pin is always shown, in muted grey, and a pinned one differs mainly by colour. A stronger pinned mark would help. This is cosmetic.
