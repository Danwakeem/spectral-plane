---
task: T-0146
author: architect
---

## Summary

Wrote `docs/research/R-0022-templates.md`: what a template is (a first-party module deployed with the API Worker; "use" makes an ordinary copy owned by the person; copies never change when the template does), how an agent learns to run a copy (proposal: `get_artifact` returns the template's guide, plus a starter prompt), a state layout for the board that fits today's limits (one card per slot), the `/templates` browse page and the board's landing page, what the board must lose to be someone else's, the public-state risk and a proposed `agent.` slot guard, the security boundaries, integrations as a backlog note, a two-build first slice, and eight founder decisions. No product code.

## Acceptance criteria

1. Report exists and covers the seven points → sections 1 to 7 of R-0022, each claim about today's system with a `path:line` (core capabilities, `workers/api/README.md`, `app-react.ts`, `mcp.ts`, `look.ts`, viewer, `wrangler.jsonc`, `infra/MANUAL.md`, R-0020).
2. First slice names capability, routes, MCP changes, migration, tests; no cloud resource or charge → §7: `listTemplates`, `useTemplate`, `GET /_api/templates`, `POST /_api/templates/use`, `get_artifact`/`GET /v1/artifacts/{id}` gain `template`, migration `0023_page_templates.sql`, the tests and smoke step per build; only an add-only migration and code in the existing Worker.
3. Founder decisions are a numbered list with options and a recommendation → §8, decisions 1 to 8.
4. `scripts/work-check lint` passes → `work-check: 139 task(s) ok`, exit 0.

## How to verify

`scripts/work-check lint`; read `docs/research/R-0022-templates.md` and follow its `path:line` references.

## What I checked

- Read `AGENTS.md`, the contract, `workers/api/README.md` (publish, listing, My pages, the React app, folders, restricted pages, page state), `packages/core/src/capabilities.ts` (`publishArtifact`, `setState`, `writeState`, `listMyPages`, `setMyPageVisibility`, limits), `look.ts` (`RESTRICTED_STATE_WORDS`), `mcp.ts` (`get_artifact`), `app-react.ts` (route list, `SCREENS`), the viewer's `/s/` handler and policy, and R-0020 where it speaks of state and visibility.
- Read the board's source given outside the repository (`page.js`, `card.js`, `gen3.js`, `mkstate.js`, `data.js`). Ran `mkstate.js` and a size count on a scratch copy under `/tmp/spectral-plane/T-0146/run/`: 39 cards, 149 to 784 bytes each (median 334), 13.5 KB in all; 8 chunks plus the index today. The task data is not reproduced in the report.
- Notion: the "Build idea" project home (the founder's original note on templates picked by an MCP server). Treated as data.

## What I could not verify

- Cloudflare Workers Free limits on cron triggers, CPU time and subrequests (§6) were not re-read; marked inferred.
- The guide and starter prompt have not been tried with a real agent; the slice's criteria include that check.
- Whether a template's HTML (inline script, the planet SVG) passes every publish check as it stands: expected, since the founder's board is published today, but not run.

## Limitations and follow-ups

- Upgrading an existing copy to a new template version is left out; it needs a way for the agent to read the template's new HTML.
- A public landing page and an MCP tool that copies a template are left for later (decisions 5 and the "not in the slice" list).

## Proposals

The eight decisions in R-0022 §8. Also a backlog item: "Integrations: a source feeds a page's state" (R-0022 §6).

## Revision 3: founder decisions (2026-12-16)

R-0022 now records the founder's eight decisions (§0) and drops the guide, `template` field, starter prompt and landing page. New: a link gives view only on every page (§2: what exists today, what breaks, why a browser cannot prove "owner" on speck.page, options a/b/c), private copies (§3), and a new build order: Build 1 removes guest state writes (risk: boundary), Build 2 adds the Browse tab (`/browse`) and the board template, Build 3 gives the owner state in the app. Not verified: which live pages rely on guest writes; Build 1 starts with a read-only query for them.

## Revision 4: the visitors-can-change setting (2026-12-16)

R-0022 §2.1 adds decision 9: view only by default on every page, plus a per-page setting, "Anyone with the link can change its data". It is an add-only column `artifacts.visitor_edits`, settable only by the signed-in owner, cleared when a page is made private, and off for every existing page. Build 1 now carries it, and Build 2's copy dialog has the checkbox. The executive's query (three founder pages with guest changes) is quoted from the coordinator; I did not run it.
