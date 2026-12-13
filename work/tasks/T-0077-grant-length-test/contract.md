---
id: T-0077
title: Stop the grant-length test failing when a second ticks over
status: in-progress
objective: INIT-003
assignee: executive
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
`workers/api/test/oauth.test.ts` checks that an Allow lasts 30 days with `expect(stored.expiresAt - stored.createdAt).toBe(30 * 24 * 3600)`. The library stamps the two times a moment apart, so when a second ticks over between them the difference is one second more and the test fails. It failed CI on T-0074 once and on pull request #118, which changes only documents. Make the test say what is meant: the Allow lasts 30 days, give or take that one second.

## Scope
- Change that one assertion in `workers/api/test/oauth.test.ts`. No product code changes.
- Out: every other test and file.

## Acceptance criteria
1. The assertion accepts a length of 30 days or 30 days and one second, and nothing else.
2. `npx vitest run --project workers workers/api/test/oauth.test.ts` passes.

## Budget / stopping condition
A few tool steps. If the extra second turns out to come from our code and not the library, stop and report.
Review rounds: 0
