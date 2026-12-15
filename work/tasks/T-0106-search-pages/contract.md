---
id: T-0106
title: Search your pages by title, for agents (list_artifacts) and over HTTP
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-15: "I think we should also have a way to search for a page and we should expose that through the MCP as well so that agents can search if you're asking for a specific Page or whatever". Today `list_artifacts` only pages through everything, newest first. This task adds the search to the capability and both adapters. The search box in the management app is a separate, later task (the React Pages screen, R-0018 B1) and will call the same capability.

Read `listArtifacts` in `packages/core/src/capabilities.ts`, the store's list method (`packages/core/src/store.ts`, `workers/api/src/store.ts`), the `list_artifacts` tool in `workers/api/src/mcp.ts`, the list route in `workers/api/src/http.ts`, the list step in `scripts/smoke`, and the list section of `workers/api/README.md`.

## Scope
- **One new optional input, `query`, on `listArtifacts`** (not a new capability; AP-003): a string of 1 to 100 characters after trimming; anything else is `invalid_request` with a message that says so. With `query`, the answer holds only pages whose **title** contains the query, ignoring letter case, in the same shape, order (newest first) and paging (`limit`, `before`, `next`) as today. Words: if the query has several words separated by spaces, every word must appear in the title (any order). Left out, behaviour is exactly as today.
- **Whose pages:** exactly the pages the same call without `query` would list for that caller. `query` adds a filter and never widens. It combines with the founder-only `accountId` and `all` the way `limit` does.
- **Store:** the filter runs in D1 in the list query (bound parameters only; `LIKE` with `%`, `_` and the escape character in the query escaped so they match literally; no string-built SQL). No migration unless you show one is needed; no full-text index at this stage (one user).
- **Taken-down pages** are listed as today (`live: false`); search does not change that. The answer never holds a view URL, as today.
- **MCP:** `query` in `list_artifacts`' input schema and one sentence in its description telling an agent to use it when the person names or describes a specific page, instead of paging through everything. Keep the description short. **HTTP:** the same input on the list route, read the way that route reads `limit` and `before`. Both adapters answer the same way.
- `scripts/agent-artifact`: if it has a list command, add a way to pass the query (main path only); if it has none, leave it.
- **Smoke:** one step in `scripts/smoke` that searches for the title of the page the smoke just published and finds it, and searches for a string that cannot match and gets an empty list; with one passing and one failing case in `workers/api/smoke-test/smoke.test.mjs`. The smoke runs in production as the house key `e2e`; check the step against what that caller's list really answers.
- Tests in `workers/api/test/` (workerd): match ignoring case; several words; `%` and `_` are literal; paging with `before` under a query; another account's page with a matching title is never returned; bad `query` values; HTTP and MCP give the same answer. No coverage-only tests.
- Docs: `workers/api/README.md` (HTTP and MCP).
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name.
- Out: searching page content or comments; ranking; the management app's search box; the public viewer; flags; governance files.

## Threat model
- Search must not become a way to learn that another account's page exists or what it is called: the ownership condition is the same SQL condition as the plain list, and a test proves a matching title in another account is not returned and does not change `next`.
- The query is untrusted text: bound as a parameter, wildcards escaped, length bounded. It is never logged, and never echoed in an error beyond the fixed message.
- Publish keys, take-down and the viewer are not touched.

## Acceptance criteria
1. Over MCP and HTTP, a caller finds their own page by part of its title in any letter case, and gets an empty list for a title they do not have; without `query` every existing list test passes unchanged.
2. Another account's pages are never returned by a search; `%` and `_` match literally.
3. The smoke step passes against the harness as `e2e` sees production, and fails in its failing case.
4. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened. After merge: the deploy's smoke passes, and the founder asks an agent for a page by name and it finds it with one call.

## Budget / stopping condition
About 70 tool steps. Stop and report if the filter cannot be expressed in the existing list query without a migration.
Review rounds: 2
