---
task: T-0214
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 6ef4b9be858c215cdec3f25437c7f64cb8a9f8f9
verdict: pass-with-notes
---

# T-0214 verification

Reviewed `ba70643..5166a2e` in the worktree `.worktrees/T-0214`. I did not change product code or tests. My probes lived under `/tmp/spectral-plane/T-0214-review/` and were not committed.

## What I ran

| Command | Result |
| --- | --- |
| `npm run build:app` | built (only Vite's existing chunk-size warning) |
| `npm run check` | clean |
| `npm run lint:react` | clean (`--no-inline-config --max-warnings 0`) |
| `npx vitest run --project workers` | 63 files, 1605 tests passed |
| `npx vitest run --config vitest.browser.config.ts spaces-react stay-signed-in app-react folders-react pins-react bulk-react browse-react page-view-react page-invites-react app-comments-react` | 10 files, 71 tests passed |
| Reviewer probe (Chromium against the local stack; `startStack` with the GitHub stand-in, not committed) | 1 test, passed, with observations logged below |
| Reviewer screenshot probe (deviceScaleFactor 1; waited for menu close and for animations to finish) | 1 test, passed |

I also grepped the diff for `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval`, `eslint-disable`, `.skip` and `.only` in added lines. None are in code or tests; the only hit is the contract's own text. The diff of `spaces-react.test.mjs` removes 3 lines: the header comment, the `let` line (now also declares `key`), and `const key =` (now `key =`, so the second test can reuse it). No assertion was weakened, skipped or deleted.

## Acceptance criteria

1. **The move's main path works in a browser.** Pass. The extended `spaces-react` second test passes. In my probe, "Move to a space…" in a Personal page's menu, with Admin room picked, moved the page: the D1 `owner` became the space, the card left Personal, and the notice "Moved … to Admin room. Open Admin room" appeared. Moving out of Admin room from its menu offered `Personal` and `Contrib room (Contributor)`, never Admin room itself. The bulk move from the bar of 4 ticked pages showed "Move 4 pages to a space", "Each page… They leave their folder…".
2. **Nothing the server would refuse by role is offered, and the action is offered only where scope 1 allows.** Pass. Probe observations:
   - A person in no space: the page menu is `Comments, Pin, Move to…, Make public…, Sharing…, Copy link, Archive`. No "Move to a space…".
   - In Personal with an Admin, a Contributor and a Viewer space, the dialog's targets are `Admin room · Admin` and `Contrib room · Contributor`. Viewer room is never offered, and neither is Personal.
   - Viewer space screen: the menu is `Comments, Pin, Copy link` and there is no tick box, so the bulk bar has no move either.
   - Contributor space: no menu item and no bulk-bar button. This is checked in the worker's test, which I ran and read.
   - Archived page (archived through the UI): the menu is `Comments, Pin, Move to…, Restore`. With it ticked, the bulk bar has `Move to…, Restore, More, Clear`, with no space move.
   - Shared with me: `SharedCard` renders no actions menu (0 "Actions for" buttons), and selection is empty there (`ticked = []`).
   - Server refusals are shown in the server's words, including the case the worker did not test. I set `spaces.limit_pages = 2` on Admin room and bulk-moved 4 Personal pages. The server moved 2 (Charlie, Delta → space in D1) and refused 2. The dialog stayed open with "2 pages were not moved:", then "“Bravo”: that space has reached its limit of pages, so the page was not moved" and the same for "“Alpha”". The notice behind it said "Moved 2 pages to Admin room. Open Admin room". The list reloaded so that only the refused pages remained, and the selection dropped the moved pages ("2 selected"). Close closes the dialog. With one page refused, the dialog says "Nothing was moved." followed by the server's sentence.
3. **From a page in a shared space, "Pages" returns to that space.** Pass. In the probe, the page view of a page in Admin room has `href=/pages?space=a000…000a`. The worker's test clicks through it.
4. **Personal loads when `GET /_api/spaces` fails.** Pass. The `spaces-react` first test aborts `**/_api/spaces` and reloads Personal; the card shows, and the picker offers Personal and New space… only. In code, the Personal branch of the loader runs `getSpaces().catch(() => [])` in parallel with `ask(null)`, so Personal no longer waits for the list. A named space still validates: a bogus `?space=` gives "That space is not among yours". When the list fails for a named space, the error screen shows, which is the contract's stated design.
5. **The commands pass.** Pass (see the table), and `app-comments-react` too.

## S-2 choice (probing each space from the page view)

- **Someone in no space:** `/_api/spaces` runs in the same `Promise.all` as the page, comments and preview. `Promise.all([])` adds no round trip. Observed requests: session, page, comments, preview, spaces, and nothing else.
- **Someone with N spaces:** the probes run in parallel after the first batch, adding one extra round trip and N small reads (3 in the probe; at most 20 at this stage). This is acceptable now.
- **A probe failing:** each probe has `.catch(() => null)`, and the list has `.catch(() => [])`. With probes aborted, answering 500, or `/_api/spaces` aborted, the page view still loads (preview iframe present) and "Pages" falls back to `/pages`. Nothing breaks.
- **Leaks:** the probes go only to the same origin's session-only `/_api/pages/<id>?space=<id>`, using the person's own space ids, which they already hold. Nothing goes to the viewer, a third party or the iframe. The server answers 404 for a space the page is not in (`inNamedSpace`), the same answer as for an unknown page. No boundary moved.
- **Personal, shared-with-me and public pages:** each still opens with its preview, and "Pages" → `/pages`, as before. The probes run and all answer 404, which is harmless.

## Existing behaviour

- **Folder Move dialog:** Move to… → Box moved the page (a `page_folders` row; notice "Moved the page Bravo to Box."). Making `Frame`/`Said` exported changed nothing else.
- **Bulk bar, page menu and notices:** these are only extended. `bulk-react`, `folders-react`, `pins-react` and `app-react` pass.
- **`stay-signed-in` layout:** passes.
- **S-4 test:** honest. It records the space of every `/_api/pages|folders` request inside the space, from the query or the body, so a request that leaves the space out produces `undefined` ≠ `spaceId` and fails. It also requires at least 4 such requests, so the check is not vacuous.

## Screenshots (deviceScaleFactor 1; not in the repository)

These used a long page title and a long space name:

- `/tmp/spectral-plane/T-0214-review/shot-1280-light.png`: dialog 512×316, centred.
- `/tmp/spectral-plane/T-0214-review/shot-390-light.png`: dialog 358 wide within 16 px margins. The title wraps, the long space name truncates with an ellipsis, and the role stays visible.
- `/tmp/spectral-plane/T-0214-review/shot-1280-dark.png`: readable contrast.
- `/tmp/spectral-plane/T-0214-review/partial-1280-light.png`: the partial-refusal dialog over the notice.

Nothing overlaps or is cut off. A scripted check found no child of the dialog overflowing horizontally at any of the three sizes.

## Blocking findings

None.

## Suggestions

- S-1: With one page, the dialog says "It leaves **their** folder". "its folder" would read correctly (the several-pages wording "They leave their folder" is fine).
- S-2: The page view probes every space even for a page that is plainly the person's own personal page, so every view costs N extra reads for a member of N spaces. This is fine at this stage. If a route ever says a page's space, use that instead.
- S-3: The partial-refusal and single-refusal paths have no automated test. The worker said so, and my probe exercised both. The server side is covered by T-0211. Adding a test is optional.
- S-4: The worker's screenshots were at scale 2, and dark mode was not looked at. Mine cover both.

## Not verified

- The Arcade theme.
- A selection of more than 50 pages (the batching loop): I read it but did not drive it.
- A target becoming unknown mid-request (a whole-request 404). The code shows the server's message against every page; I did not drive it.
- Timing on a real network: latencies here were local (page view ≈ 130–145 ms with 3 probes).

## Note from the executive

The branch was reviewed at `5166a2efcbd3e8f6c241ffc65681ceb69a78a9a1` on base `ba70643`. Before shipping it was replayed onto `main` after #268, #269 and #270 merged; the code commit is now `6ef4b9be858c215cdec3f25437c7f64cb8a9f8f9` and `reviewed_head` points to it. One conflict, in `workers/api/README.md`: both T-0213 and T-0214 added a paragraph before the "Not yet" line. Both paragraphs are kept, and the "Not yet" line no longer lists MCP and `/v1` (shipped by T-0213) or "any screen". No code differs from what was reviewed. Checks were run again on the replayed branch (see the pull request).
