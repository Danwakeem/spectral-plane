---
task: T-0227
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 4dda1950de4fbb4feddb8b820868cb0322ac8e39
verdict: pass
---

# T-0227 verification

I reviewed only T-0227's own change (`git diff t-0225-reviewed...HEAD`, 7 files). I worked in the worktree `.worktrees/T-0227` at `7d5d30f`. Every temporary mutation was restored from a copy, and `git status` was clean before this commit.

## What I checked

### 1. `moveMyPagesToSpace` (`packages/core/src/capabilities.ts` l. 3747–3807)
- I read the loop. `if (person.value.session.held) return fail("held", …)` (l. 3792) comes after these checks: the target (`spaceAccess`, before the loop), the page being known and movable by this caller (own / Admin), already in the target (`moved: false`, a no-op), and archived or taken down. It comes directly before `ctx.store.movePage`, the only write. Pages handled earlier in the loop only add entries to `results` and write nothing, so the first page that would move ends the whole call before any write. A bulk call therefore never moves part of its list. The `return` sits inside a `try`, but a `return` is not caught there.
- `movePage` (`workers/api/src/store.ts` l. 603/620) is the only `UPDATE artifacts SET owner`. `moveMyPagesToSpace` is its only caller.
- `held` is read from the session at each call: `personOf` → `readSession`, l. 2393.
- **Temporary probe** (appended to `workers/api/test/app-spaces-move.test.ts`, then restored from a copy), which replays T-0225's S-1:
  - Ada makes a space and a Contributor invite. Sam's session is put inside the hold (the test's `hold` helper).
  - Sam's held session accepts the invite through `POST /invite/<secret>` and gets `303 /pages?space=<id>`, as before.
  - The held session posts `move-space [samPage] → Ada's space` and gets `403 {"error":{"code":"held"}}`. The page's owner is still Sam.
  - Sam, a held Admin of his own space, moves a page of that space into Ada's space and then to Personal. Both answer 403 and the owner is unchanged.
  - A bulk call `["junk", unknown id, Ada's personal page, a page already in the target, Sam's movable personal page, Sam's movable space page]` answers 403. No page moved: every owner is unchanged.
  - Result: passed. Moving a page between folders inside Sam's own space while held still answers 200, so it is untouched.
- The worker's own test covers Personal→shared, a bulk Personal→shared, shared→Personal and shared→shared. Each is refused while held and succeeds from the older way.

### 2. Oracle
- In the probe, I compared held and unheld answers for the same lists: `[Ada's page]`, `[unknown id, Ada's page, page already there]` and `[page already there]` into Ada's space, plus an archived page of Sam's. The status and the response body were byte-identical in every case.
- The worker's test compares held and unheld answers for a Viewer, a Contributor moving out, a grantee, a non-member into the space, a non-member into an unknown space and an unknown page. They are equal, and the non-member's answer equals the unknown-space answer.
- One whole-call `held` answer: it fires only when at least one listed page is one the caller may move and is not already there. An unheld caller learns the same from `ok:true, moved:true`. A foreign or unknown id mixed into the list changes nothing about whether `held` fires, and the `held` answer carries no per-page data. So it reveals less than the unheld answer, not more.

### 3. Other ways a held session could move a page into or out of a space
- `moveMyItems` (folder moves, `/_api/folders/move`): it stays inside one owner. `foldersOf` fixes the owner, and `ownedPages` and `stateOf` require `state.owner === owner`. **Fine**: it never crosses spaces.
- `copyTemplate` with `space` (`/_api/templates/copy`): it makes a new page from a fixed built-in template and carries none of the account's content. **Fine.**
- `/_api/pages/bulk`: the actions are archive, restore, pin, unpin, public and private, and none of them changes the owner. Take-down and put-back keep the owner. Space delete is already refused while held (T-0225). **Fine** for moves. Anything else a held Admin can still do there is T-0225's scope, not a move.
- `/v1` and MCP: `grep moveMyPagesToSpace|move-space` in `http.ts`, `mcp.ts`, `app.ts` and `index.ts` finds nothing, so no key route moves a page. `publish` with a `space` creates a new page and moves nothing. A held session cannot make a key (`makeMyKey` l. 4083). An existing key belongs to the account owner. **Fine.**
- `app.ts` (server-rendered): only the invite accept page, which the contract keeps allowed. With the move closed, the S-1 hand-over is shut.

### 4. Route and app
- `app-react.ts` l. 574–577: the route now uses `spaceError`, which maps `held` to `403 {"error":{"code":"held"}}`. Every other code still goes to `errorAnswer(error, true)`, as before. `spaceError` also maps `refused`, but this capability never returns `refused` (its `unauthorized` still goes through `errorAnswer`), so other answers are unchanged.
- `lib/api.ts` `movePagesToSpace`: on `held`, the message becomes `heldWords("Nothing was moved", "move pages between spaces")`. Both callers use `answer.message` for each not-moved page when `!answer.ok`: `pages.tsx` `moveToSpace` (the bulk bar) at l. 503 and `page-comments.tsx` (one page) at l. 426. So the Move dialog shows the held sentence in both.
- FDN-027: I grepped the added lines for `useEffect|useLayoutEffect|useInsertionEffect|setTimeout|setInterval|eslint-disable|ts-ignore|ts-expect-error` and found no hits.

### 5. Mutation
- Deleted the hold line in `moveMyPagesToSpace`, then ran `npx vitest run --project workers app-spaces-move`: **2 failed / 14 passed**. The failures were the worker's held test and my probe. Restored.
- Changed the route back to `errorAnswer(done.error, true)`, then ran the same command without the probe: **1 failed / 14 passed** (held now answers 400 `invalid_request`). Restored.

### 6. Runs (at 7d5d30f, product files as committed)
- `npm run check`: exit 0.
- `npm run lint:react`: exit 0.
- `npm run build:app`: exit 0.
- `scripts/deploy-guard`: "ok (2 wrangler config(s))".
- `npx vitest run --project workers`: **66 files, 1681 passed**, 0 failed.
- `npx vitest run --project smoke` (alone): **55 passed**.
- `npx vitest run --config vitest.browser.config.ts spaces-react bulk-react`: **2 files, 9 passed**.

## Blocking findings
None. Every acceptance criterion holds. In every direction I tried, a held session moves no page between spaces, and a mixed bulk call writes nothing. Callers who would be refused anyway get the same bytes as before. No existing test was changed, and the three boundaries (publish keys, take-down, what the viewer serves) are untouched.

## Suggestions
- S-1: in the bulk bar, a `held` answer is repeated as one entry per ticked page, each with the full held sentence. It is correct but wordy for 50 pages. The dialog could show the held sentence once when every entry carries the same whole-call message. This is cosmetic.
- S-2: the worker's byte-equality test passes with or without the check, by design: it guards the order of the checks. Adding a case with a movable page mixed in with unknown or foreign ids, held vs. unheld, would pin down that `held` carries no per-page data. My probe did this, and it passed.
- S-3 (carried from T-0225's S-3): a held Admin can still rename a space. This is cosmetic and can be undone, and it is outside this contract.

## Note from the executive

This task was built and reviewed on top of T-0225's reviewed branch. After T-0225 merged (#283) the branch was replayed onto `origin/main`; no conflict and no file of this task changed. `reviewed_head` now names the replayed commit (4dda1950de4fbb4feddb8b820868cb0322ac8e39; it was 7d5d30f). The checks were run again on the replayed branch.
