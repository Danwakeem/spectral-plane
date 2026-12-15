---
task: T-0106
author: worker
---

# T-0106 result: search your pages by title, in list_artifacts and over HTTP

## What changed
- **Core** (`packages/core/src/capabilities.ts`, `store.ts`): `listArtifacts` takes one new optional `query`. It must be a string of 1 to 100 characters after trimming, otherwise `invalid_request` with the fixed message "query must be text of 1 to 100 characters" (the text is never echoed). The trimmed query is split on whitespace into `words`, which go to `ArtifactStore.list` as a new field. Left out, `words` is empty and the SQL is the one it was.
- **Store** (`workers/api/src/store.ts`): the filter runs in the list query on D1. After the existing ownership and cursor conditions it adds, for each word, `AND instr(lower(COALESCE(v.title, a.title)), lower(?N)) > 0` with N = 7, 8, ... and the word bound as a parameter. The statement text depends only on the number of words, never on their content. No migration.
- **Adapters:** HTTP reads `?query=` the way it reads `before`; MCP `list_artifacts` has `query` in its schema and one added sentence in its description. Both call the same capability, and a test compares the two answers.
- **Smoke** (`scripts/smoke`, `workers/api/smoke-test/smoke.test.mjs`): a search for `[E2E] SMOKE http` (the title of the page just made, in another letter case) finds it, every listed page is e2e's with a matching title and no `/a/` link; a search for `no-such-title-zq9x7` gives `{"artifacts":[],"next":null}`. Two failing cases added in the harness (a search that loses the page; a search for nothing that returns a page).
- **Docs:** `workers/api/README.md` (route table, MCP tool line, "Listing pages" paragraph).
- `scripts/agent-artifact` has no list command, so it is unchanged.
- New tests: `workers/api/test/list-search.test.ts` (8 tests). `list.test.ts` is untouched.

## Deviation from the contract: `instr`, not `LIKE`
The contract suggests `LIKE` with `%`, `_` and the escape character escaped. I built that first. It failed with a 500 for a 100-character query: D1 refuses a `LIKE` pattern over 50 bytes, so any word longer than about 48 characters, which the 100-character limit allows, would break. `instr(lower(title), lower(?))` takes the word as plain text, so `%`, `_` and `\` match as themselves and nothing needs escaping, and there is no length limit. Case folding is ASCII only, the same as `LIKE` in SQLite. Bound parameters only; no string-built SQL beyond the placeholder numbers.

## Acceptance criteria
1. **Find by part of a title, any case; empty for a missing title; existing list tests unchanged.** `list-search.test.ts` "finds a page by part of its title in any letter case, and an empty list for one that is not there", "needs every word, in any order", and "answers the same over HTTP and MCP" (also checks the tool schema lists `query`). `list.test.ts` passes unchanged.
2. **Other accounts never returned; `%` and `_` literal.** "never returns another account's page, and its title does not change next": two accounts and a house key publish pages with the same title; each sees only its own, and the cursor ends where its own pages end (`next` null after its own two). "matches % _ and the escape character as themselves": `50%`, `%`, `snake_case`, `_`, `back\slash` and an SQL-injection-shaped string behave as plain text. Paging under a query ("pages with before and limit under a query") returns the same order as the plain list. A taken-down page is listed with `live: false`. Bad values ("refuses a query that is not 1 to 100 characters of text"): empty, spaces, 101 characters, and a non-string over MCP are refused, and the 400 body does not hold the query; exactly 100 characters is accepted.
3. **Smoke.** `npx vitest run --project smoke`: 160 passed, which includes "passes with chat preview, comments and profiles all on, as e2e sees production" and the two new failing cases (they fail with the expected labels). In production the e2e key lists only e2e's pages, and earlier runs leave pages with the same title, so the step checks that our page is among the matches and that every match is e2e's with both words in the title, instead of an exact list. It requests `limit=100`, and ours is the newest, so it is on the first page.
4. **Suites** (this worktree): `npx tsc --noEmit -p .` clean; `npx vitest run --project workers` 37 files, 1242 tests passed; `npx vitest run --project smoke` 160 passed; `shellcheck scripts/*` clean; `scripts/deploy-guard` ok; `scripts/work-check lint` ok. No assertion weakened. After merge: the deploy's smoke, and the founder check below.

## Threat model
- The ownership condition is the existing SQL condition, untouched; the search only adds `AND` clauses, so it never widens.
- The query is bound as a parameter, trimmed and length bounded, never logged, never echoed in an error.
- Publish keys, take-down and the viewer are not touched.

## What I could not verify
- The real D1 in production: tests run on workerd's local D1 (the same SQLite). The `LIKE` 50-byte limit showed up there, so `instr` is exercised with a 100-character word.
- The post-merge smoke on speck.page and the founder's agent check.
- Non-ASCII letters are matched exactly, not folded (`lower` is ASCII only); a title with "Ä" is not found by "ä". Suggestion only.

## Founder check
After the deploy, ask an agent, for example: "find my page called <part of one of your page titles>". It should call `list_artifacts` once with that text as `query` and give you the page. Asking for a name you never used should give an empty list.
