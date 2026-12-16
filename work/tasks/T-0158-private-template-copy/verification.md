---
task: T-0158
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: e0aa85fb7125097d98a3729ddfccf3755bdacc57
verdict: pass
---

# T-0158 verification

Two review rounds, risk `standard`. Each round reviewed one commit on origin/main 4f58441 (branch `t-0158-final`), so `git diff origin/main` was the whole change. I did not rely on `result.md`: I read the code and ran the checks myself. I changed no tracked file; the only change in the worktree is this file. Scratch: `$TMPDIR/spectral-plane/T-0158/review/` (a bundle of the board template and a Playwright probe).

## Round 1 (603ee69): one blocking finding

In `packages/core/src/templates/board.ts` the script treated every address that does not start with `/a/` as a private page. The probe loaded `BOARD_TEMPLATE.html` at `/a/x`, at `/_frame/pages/<uuid>` and as `srcdoc`, and read `#board-prompt`:

- **The app's frame.** Every page opens there through the card's menu → Comments, public pages included. A public board said "a private page in my pages…" and "Only I can see this board, signed in to the app.", which was false. It also dropped the warning about private links.
- **The MCP chat preview** (`srcdoc`, where the path is `srcdoc`). The prompt said "private page … with the page id srcdoc", which was a wrong id and a wrong privacy claim.

Before T-0158 both places showed the true "(paste this page's public link here)" and "Anyone who has the link…". That is existing behaviour broken in normal use, and it fails criterion 3 for a public board. I asked for: no claim about who can see the page, the id form only on exactly `/_frame/pages/<uuid>`, and the old text anywhere else.

## Round 2 (e0aa85f): fixed

The fix is `FRAME_PROMPT` (neutral, "a page in my pages, titled "Board", with the page id …", last line "Keep card details free of secrets, passwords, keys and private links."). The script now has three branches: `/a/` → own link; `/^\/_frame\/pages\/([0-9a-fA-F-]{36})$/` → `FRAME_PROMPT` with that id; anything else → the old paste-link text. Probe results:

- `/a/linkABC`: own link plus "Anyone who has the link can read this board. …", as before. The hash test pins it.
- `/_frame/pages/<uuid>`: the real uuid and no privacy claim. The only use of "private" is "private links".
- `/_frame/pages/x/y` and `srcdoc`: "(paste this page's public link here)" and the original sentence.

The README describes the frame prompt as neutral, and the workers test asserts all three branches.

## Criteria

1. **A private copy from Browse lands on its page with the lanes and cards; it is listed as private; its public addresses are unknown: pass.** `copyTemplate` no longer has the `needsState` gate. `visitorsCanChange: true` with `restricted` is still refused. The starting slots are written. `app-templates.test.ts` checks:
   - 200 with `viewUrl: null`, and `state_slots` = 2;
   - Pages shows the copy as restricted;
   - `/_api/pages/<id>/state` holds `board` and `c1`;
   - `viewState` for its link equals an unknown link's answer, and a guest write is refused.

   `browse-react.test.mjs` covers the Private path. No key, `/v1` or MCP route copies a template (unchanged).
2. **`set_state` with the owner's key shows in the app after the next read: pass,** through T-0157's state view, which is unchanged here and covered by `page-state-react.test.mjs`.
3. **The private prompt names the page, holds no secret, and the public prompt is unchanged: pass after round 2** (see above). The id comes from the frame's own address and is the real page id. The text holds no link, key or token.
4. **No timer, effect, header or policy change; checks pass: pass.** The diff adds no `useEffect`, `setTimeout` or `setInterval`. `app-react.ts`, `state-shim.ts`, `page-preview.html` and `workers/view` are untouched.

`readMyPageState` maps `by` to `"guest"` only when the slot says so and to `"agent"` otherwise. The test asserts that the account id is absent from the answer. The README's "Restricted pages" section and DESIGN.md's Browse entry match the code.

## Commands run (results on e0aa85f; all also passed on 603ee69)

- `npm run check`: exit 0. `npm run lint:react`: exit 0.
- `npx vitest run --project workers workers/api/test/app-templates.test.ts workers/api/test/app-page-state.test.ts`: 2 files, 24 passed.
- `npm run test:browser -- workers/view/browser-test/browse-react.test.mjs workers/view/browser-test/page-state-react.test.mjs`: 2 files, 5 passed.
- `scripts/work-check lint`: 154 tasks ok.
- The probe (`$TMPDIR/spectral-plane/T-0158/review/probe.mjs`), with the results above.

## Blocking findings

None (the round-1 finding is fixed).

## Suggestions (not blocking)

1. The frame prompt always says the page is titled "Board". After the person renames a copy that is stale, but the page id is still right, so an agent still finds the page.
2. The chat preview cannot name the page (its address is `srcdoc`). If the preview later passes the page id to the frame, the frame prompt could be used there too.
