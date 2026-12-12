---
id: T-0060
title: Let an agent list the pages its key can reach (R-0010 task 1)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
An agent with a publish key can ask "which pages are there?" and get a list, over HTTP and MCP. This is the first build task of the sign-in design (`docs/research/R-0010-sign-in-and-my-pages.md` §9, "Task 1"), the base of the "my pages" list, and needs no founder decision or set-up.

## Scope
- Build exactly what R-0010 §9 "Task 1: `list_artifacts`" describes: read that section (and only that section, plus §7 if you need the threat reasoning). In short: a capability `listArtifacts` in `packages/core/src/capabilities.ts`, exported from `packages/core/src/index.ts`; a store method (`packages/core/src/store.ts`, `workers/api/src/store.ts`); the route `GET /v1/artifacts` (`limit` 1 to 100, default 50; `before`, a cursor); the MCP tool `list_artifacts`; a step in `scripts/smoke` with one passing and one failing case in `workers/api/smoke-test/smoke.test.mjs`; a section in `workers/api/README.md`. No migration, no feature flag.
- Answer: `{artifacts: [{artifactId, title, createdAt, updatedAt, currentVersion, live, createdBy}], next}`, newest first by `createdAt` then `artifactId`; `next` is a cursor or `null`. Never a link, a key or a fingerprint.
- Who sees what is today's rule (`capabilities.ts:137`) applied to a list: `e2e` gets only pages made by `e2e`; every other key gets every page not made by `e2e`; no key is `unauthorized`. The capability is the only place that validates and authorizes (AP-009); HTTP and MCP answer the same way.
- Follow `AGENTS.md`, "Code map" ("To add a capability") and its test table. Out: accounts, owners, personal keys, storing links, any page for a browser, `infra/`, governance files.

## Threat model
- A leaked key that is not `e2e` can now list every page not made by `e2e`, where it needed an id or a link before. Accepted for this task (R-0010 §7); accounts narrow it in task 2. So the answer must hold nothing that opens a page for someone without a key: no link, no link hash, no key, no fingerprint.
- The `e2e` key must never see another key's page and no other key an `e2e` page, also through the cursor (a made-up or another key's cursor must not widen what is listed).
- A request from a web page (with `Origin` or `Sec-Fetch-Site`) is treated as carrying no key, as on every `/v1` route.
- Out of scope: rate limits, and who may list once accounts exist.

## Acceptance criteria
1. With a key that is not `e2e`, after publishing a page, `list_artifacts` over MCP and `GET /v1/artifacts` over HTTP give the same answer and the new page is first.
2. After a take-down the page shows `live: false`; after the put-back, `true`.
3. The `e2e` key never sees a page made by another key, and another key never sees an `e2e` page (a test in `workers/api/test/`).
4. With 3 pages and `limit` 2, the first answer has 2 pages and a `next`; the second has 1 and `next: null`.
5. The deploy's smoke publishes, lists with the `e2e` key and finds its page; `workers/api/README.md` documents the route and tool.

## Budget / stopping condition
About 60 tool steps. If the list cannot be made without a migration or without changing an existing answer, stop and report.
Review rounds: 1
