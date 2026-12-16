# T-0152 result: a Browse tab, and the board as the first template

## What was built
- **Screen `/browse`** (`workers/api/app/src/routes/browse.tsx`): a Browse link in the top bar and the phone menu; a grid with one card per template (a drawn stand-in of five lanes for the board, title, description, all as text); a card opens a dialog (shadcn `dialog` and `radio-group`, added with `shadcn add`; the generated files imported a package `cn`, changed to `@/lib/utils`): Public with the T-0148 checkbox unticked, or Private, then **Make my copy**; success goes to `/pages/<id>` through the router (action returns `redirect`). Private is disabled for the board with "Private boards need the app's state view, coming next." Signed out, `/browse` answers as `/pages` (303 to `/`).
- **Capabilities** `listTemplates` and `copyTemplate` in `packages/core/src/capabilities.ts`, exported (also `TEMPLATES`, `TEMPLATE_NEEDS_PUBLIC`). **Routes** `GET /_api/templates`, `POST /_api/templates/copy` in `app-react.ts` (one case each; `/browse` joins `SCREENS`).
- **Template** `packages/core/src/templates/board.ts` (+ `index.ts`): the board page adapted from the source (planet and all project wording removed; fresh generic example cards; a "How it works" dialog telling a person how to use it with an agent; refresh icon; refresh on return to the tab; Done shows the last five and a count). State shape kept from the source: slot `board` (`{rev, at, done, k}`) and chunk slots `c1`.. (`{r, c}`), each under 2,048 bytes.
- Docs: `workers/api/README.md` (Browse and templates), `workers/api/DESIGN.md` (Browse screen).

## Founder decision and later changes
- **Approved 2026-12-16** by the founder after seeing the screenshots. The founder asked that the page's "How it works" dialog be an agent-copyable prompt with a Copy button (built: the prompt names the slots, the card shape, the lanes, the 2,048-byte chunk rule, read_state and set_state, and carries the page's own address filled in by its script; Copy uses `navigator.clipboard.writeText`, which the viewer's headers allow, `clipboard-read` being the only one blocked; with no timer the button reads "Copied" until the dialog closes, and a rejected write selects the text instead).
- **The copy has no 30-second background refresh** (no timer, FDN-027); the board looks again on the refresh icon and when the tab returns.
- Review suggestions taken: `fnv` is a plain function (no `new Function`); the copy's answer says `templateVersion`; every starting slot's size is checked before the page is created. The page's script carries the robustness fixes of our own board: "Loading latest…" until state loads, "Updated" from the state's own `at`, returning to the tab clears a stuck busy flag and ignores an older load still in flight, a failed or mismatched load says "Could not load the latest", and the `:popover-open` query is in try/catch.

## Round 2 fixes
- **Frame:** in the app's page view the board runs in a frame with no network (`/_frame/pages/<id>`). The page now detects it is not on `/a/<link>`: it loads no state, says "Open the public link to see live cards" in the normal style, shows its built-in cards, and the prompt says "(paste this page's public link here)". A known limit until the app's state view exists (Build 3).
- **Copy:** with no permission granted, `navigator.clipboard.writeText` is rejected on the public link (sandboxed, opaque origin; my earlier success was with `clipboard-write` granted in the test context). Copy now tries the API, then selects the block and runs `document.execCommand('copy')` in the same click ("Copied" if true, else the selection stays and the button says "Selected: copy it"). Verified in Chromium against the local viewer with no permission: the API path rejected, the execCommand path succeeded, and a separate non-sandboxed page read the full prompt. No header or CSP change.
- A date-less `at` now shows plain "Updated"; a chunk newer than the index (a reader between an agent's two writes) is "not there yet" and keeps what is shown, while a failed fetch or a broken body still shows the error.

## Decisions
- **No timer in the page.** The source polls every 30 s with `setInterval`; the copy has no poll (FDN-027, and the contract lists only the refresh icon and refresh on return).
- **`setVisitorEdits` after `create`, not `visitor_edits` in `create`.** No store or migration change. A page is born with the setting off, the safe state, and gains it in a second statement only if asked.
- **Order of writes (stated in the code):** 1 the page (`create`, with the limit guard), 2 `setVisitorEdits` if ticked and public, 3 the starting slots, chunk then index. A failure after step 1 leaves an ordinary page in Pages the person can archive (`unavailable` with words saying so); the setting is on only if asked. Tested with a store whose slot writes fail.
- **Screenshot.** The copy takes none in the request (no `waitUntil`, no Browser Run call). The ten-minute and nightly catch-ups take it like any public page without one, each call counted in D1 before it is made (`SCREENSHOT_CAP`). Tests use the stand-in and assert it sees no call.
- The template's html goes through the same `htmlBytesOf` checks as a publish at each copy (size, share metadata, SDK references).
- Private for a template that needs no state is coded (generic) but unreachable until such a template exists; untested for that reason.

## Threat model, with tests (`workers/api/test/app-templates.test.ts`, workerd)
1. Key or agent: "refuses no session, a stranger's Origin, ... a key alone, and a key beside a session" (no session 401; wrong or missing Origin, Sec-Fetch-Site cross-site, missing or wrong token, any `Authorization` 403; no page made); "has no /v1 route and no MCP tool". Smoke: both routes refuse no session, a stranger's Origin and a key.
2. Another account: "is owned by the session's account whatever the body says" (owner, ids in the body ignored; other person sees 404 and cannot change, take down or read state); "the list" shows nothing of any account.
3. Content as attack: "stores the template's html and title unchanged" (nothing from the request; no link, outside resource or project wording in the page); drawn in the app as text (React, no markup); the copy is an ordinary page under the viewer's headers (browser test: no `securitypolicyviolation` at the link). Reason for no further test: the viewer is unchanged.
4. Visitors: "leaves the box off by default and by false" (keyless change refused), "turns it on only when ... true" (accepted; `"true"`, `1`, `"yes"`, `null` refused), "refuses a private copy of the board, and a private copy with the box ticked" (in the capability too).
5. Limits: page limit, writes a day and stored bytes each refuse with `limit_reached` and leave no page, file or slot; no browser call (stand-in sees none); unknown or malformed template id is `not_found`.
6. Archived or private: "answers the same as a link that was never made" after archive, and after the page is made private later.

Browser (`workers/view/browser-test/browse-react.test.mjs`, 1280 wide, light): Browse from the bar, dialog (Private disabled and its line, box unticked), copy as public, lands on the page, listed in Pages; a visitor sees five lanes and six example cards, opens a card, a keyless POST is 403, no policy violation; the owner's key changes a card with `set_state` and the board shows it after the refresh icon, with no new version.

## Results
`npm run check`, `lint:react`, `build:app`: pass. `--project workers`: 1364 tests, 1363 pass on first run; the one failure was my own new test expecting 302 for `/browse` (it is 303, as `/pages`); fixed, file re-run 16/16. `--project view` 15 files, 443 pass. `--project smoke` 210 pass. Browser: new file plus `no-sideways-scroll-react`, 45 tests pass. `shellcheck scripts/*`, `scripts/deploy-guard`, `scripts/work-check lint` pass.

## Preview
- Page as the founder would see it: `/tmp/claude-0/s/723811970401/scratchpad/board-template-preview.html` (the page a copy publishes, with its example state answered inline for `/s/`). To rebuild: `node_modules/.bin/esbuild packages/core/src/templates/index.ts --bundle --format=esm --outfile=$TMPDIR/spectral-plane/T-0152/t.mjs`, then print `TEMPLATES[0].html` from it. Screenshots (390 and 1280 wide, light and dark, 2x): `/tmp/claude-0/s/723811970401/scratchpad/t0152/`.

## Proposed AGENTS.md code-map line
`| packages/core/src/templates/ | The curated templates the app's Browse screen copies (the board). Only the founder adds one, with the founder's go-ahead named in the task contract. \`copyTemplate\` and \`listTemplates\` are in \`capabilities.ts\`. |`

## Not done / notes
- Private boards (Build 3), owner's state in the app, second template: out of scope.
- Pre-existing, not this task: opening any page that has its own `<style>` in the app's page view logs one blocked inline style of the app's own bundle; the browser test therefore watches the Browse screen only up to the click.
- The smoke failing case is in today's `smoke.test.mjs` form; expect a rebase onto T-0151's table.
- Nothing pushed.

## Founder proof (2026-12-16)
- The founder saw the screenshots of the Browse tab and the template before the merge ("Looks good"), asked for the agent-copyable prompt with a Copy button (built), and said the change "should count as the approve the board template ticket". Trying it in production is still open.
