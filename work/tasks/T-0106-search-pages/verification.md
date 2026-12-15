---
task: T-0106
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 48ca8b8c0342ded14ce5232a524b030483006e44
verdict: pass-with-notes
---

# T-0106 verification

Round 1. HEAD 48ca8b8 is one commit on cc0a839. `origin/main` has since gained T-0103 (4037150). That commit touches only `work/tasks/T-0103-view-height/`, `workers/api/src/page-preview.html` and `workers/view/browser-test/`, so there is no overlap with this task, and `git merge-tree` merges cleanly. I read the contract before `result.md`. No blocking finding.

## 0. Proof that the tests ran this worktree's code
- `node_modules/@spectral/core` resolves to `.worktrees/T-0106/packages/core`. `@spectral/api` and `@spectral/view` resolve to this worktree too. `workers/api/node_modules` is a symlink to the main checkout's and holds only third-party packages.
- **Break 1:** I removed `${titleHas}` from the list SQL in `workers/api/src/store.ts`. `list-search.test.ts` then failed 8 of 8.
- **Break 2:** in `packages/core/src/capabilities.ts`, I replaced `words = query.split(/\s+/)` with `words = []`. `list-search.test.ts` then failed 7 of 8. Only the refusal test passed, as expected. So the core that the workerd tests load is this worktree's.
- **Break 3:** I changed `> 0` to `>= 0` in the store filter. The smoke harness then printed `smoke: FAIL: HTTP search for nothing: an empty list` in its passing runs: 146 failed. So the smoke harness also runs this worktree's Worker.
- I restored each break with `git checkout -- <file>`. `git status` shows only the worker's untracked `workers/api/node_modules` symlink.

## 1. Checks on this head (run by me)
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 37 files, 1242 passed.
- `npx vitest run --project smoke`: 1 file, 160 passed. This includes "as e2e sees production" and the two new failing cases.
- `shellcheck scripts/*`: exit 0.
- `scripts/deploy-guard`: ok (2 wrangler configs).
- `scripts/work-check lint`: 101 tasks ok.
- `workers/api/test/list.test.ts` is unchanged from `origin/main` and passes.

## 2. Acceptance criteria in use
I added a scratch workerd test in the worktree's test folder, ran it and deleted it. It confirmed the following:
- **Finding a page by part of its title:**
  - an account key finds its page over HTTP and over MCP, with `query` in another letter case (`KIWI` for "probe kiwi");
  - a title it does not have gives `{"artifacts":[],"next":null}`;
  - several words are all required, in any order (worker's test).
- **A revised page:** after a revision with a new title, the search matches the new title (`COALESCE(v.title, a.title)`, the title the list returns), and the old title no longer matches.
- **Without `query`:** the SQL text and bindings are exactly as before. `words` is `[]`, so nothing is appended or bound.

## 3. Security boundary
- **Ownership.** The filter only adds `AND` clauses after the existing ownership and cursor conditions, so it cannot widen. `next` is computed from the caller's own filtered rows, so another account's matching title cannot change it. The worker's test checks this with `limit=1`.
- **Each kind of caller, probed with the same title ("probe kiwi") in an account, the house key `KEY` and `e2e`:**
  - `e2e` sees only its own page.
  - The account key, over HTTP and MCP, sees only its own page.
  - The founder with `all=true&query=` sees the account's page and the house page, but not e2e's.
  - The founder with `accountId=…&query=` sees only that account's page.
- **Founder-only inputs.** A non-founder naming `accountId` or `all` gets 404 for every combination I tried: `KEY`, `OTHER_KEY`, `e2e` and an account key, each with `accountId`+`query`, with `all=true`+`query`, and with `accountId` alone.
- **Bound parameters.** Each word is bound as `?7`, `?8`, and so on. The statement text is `AND instr(lower(COALESCE(v.title, a.title)), lower(?N)) > 0`, repeated once per word, so it depends only on the word count. No user text reaches the SQL string.
- **Parameter count.** 100 characters allow at most 50 words, so at most 6 + 50 = 56 parameters. I reproduced the limit in workerd's D1: 101 parameters fail with "variable number must be between ?1 and ?100", while 56 parameters work. A query of 50 one-letter words (99 characters) returned 200 and the right page.
- **No echo, no logging.** The error is the fixed text "query must be text of 1 to 100 characters". A 101-character query is not echoed over MCP (my probe) or over HTTP (worker's test). `workers/api/src` has no `console` call and no request-URL logging.
- Publish keys, take-down and the viewer are untouched.

## 4. The `instr` deviation
- **The worker's claim holds.** In workerd's D1, `SELECT 'x' LIKE ?1` with a 62-byte pattern fails: `D1_ERROR: LIKE or GLOB pattern too complex: SQLITE_ERROR`. That is SQLite's `SQLITE_LIMIT_LIKE_PATTERN_LENGTH`, which D1 evidently sets to 50 bytes. The Cloudflare docs search I ran did not return the limits table, so the confirmation is the local D1 build, not the docs. `LIKE` with escaping would therefore return 500 for a long word that the contract allows. `instr` is the better choice, and the deviation is justified.
- **Literal characters.** `instr(lower('A%_\b'), lower('%_\'))` returned 2, so `%`, `_` and `\` are matched as plain text. The worker's tests cover `50%`, `%`, `snake_case`, `_`, `back\slash` and an injection-shaped string.
- **Letter case.** `lower()` folds ASCII only, the same as SQLite's `LIKE`. This is documented in the README and in `result.md`.
- **NULL titles.** `instr(NULL, …)` is NULL, so such a row would be excluded. That cannot happen: `artifacts.title` is `NOT NULL`, so the `COALESCE` is never NULL.

## 5. Paging under a query
`before`/`next` use the same cursor condition and order (`created_at DESC, id DESC`). The worker's test walks three matches mixed with three non-matches at `limit=2`: first [3,2], then [1] with `next` null. There are no duplicates or gaps, and the order is the plain list's.

## 6. The smoke step in production
- **What `e2e` lists.** In production, `e2e` lists `owner IS NULL AND created_by = 'e2e'`.
- **The search request.** The search sends `[E2E] SMOKE http` with `limit=100`. The words are `[e2e]`, `smoke` and `http`, and the page published moments earlier has the title `[e2e] smoke http`. That page is not revised before this step.
- **Why it is on the first page of matches.** The existing "HTTP list" step just before it already requires the page to be among the newest 100 of all e2e pages. The search answer is a subset of that list in the same order, so the page is on the first page of matches whenever the existing step passes.
- **What the check requires.** It allows any number of earlier "[e2e] smoke http" pages. It requires each listed page to be e2e's and to contain "smoke" and "http", which every match does by construction. It requires no `/a/` anywhere, which no match can contain beyond what the existing list check already accepts.
- **The empty search.** The search for `no-such-title-zq9x7` matches no smoke title.
- **The harness.** It has a passing case: every run passes, including "as e2e sees production" with chat preview, comments and profiles on. It has two failing cases, each failing with the expected label. Break 3 above also shows that the step fails against a real broken filter.
- I judge that the step will pass on the first deploy.

## 7. Adapters and docs
- HTTP reads `?query=` the way it reads `before`. MCP adds `query` to the schema and one accurate sentence to the description.
- The worker's test compares the MCP `structuredContent` with the HTTP body for equality.
- The README route table, the MCP tool line and the "Listing pages" paragraph are updated and accurate.
- `scripts/agent-artifact` has no list command, so it is correctly left unchanged.
- Only `work/tasks/T-0106-search-pages/` changed under `work/tasks`.

## Blocking issues
None.

## Suggestions (non-blocking)
1. **Validation order.** The query is validated before the founder-only check. A non-founder who sends a bad `query` together with `accountId` or `all` gets 400 `invalid_request`, not the unknown-route 404. Bad `limit` and `before` already behave this way, and no page data is involved. Checking `accountId`/`all` first would keep the 404 uniform.
2. **Non-ASCII titles.** Letters outside ASCII are matched exactly: "ä" does not find "Ä". This is acceptable at this stage. A JS-side fold into a stored lower-case column would be a later migration.
3. **Rebase.** The branch is one commit behind `origin/main` (T-0103, disjoint files). Rebase before merging, so CI runs on the combined tree.
4. **Do not commit the symlink.** The untracked `workers/api/node_modules` symlink must not be staged.
